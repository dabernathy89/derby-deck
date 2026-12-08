import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium, expect } from '@playwright/test'

const run = promisify(execFile)
const workspace = fileURLToPath(new URL('../../', import.meta.url))
const revision = 'a1fee0a'
const name = 'MVP upgrade rehearsal'
const button = (page, label) => page.getByRole('button', { name: label, exact: true })
const history = page => page.getByTestId('heat-history')
const readings = page => history(page).locator('tbody tr')

async function buildMvp(directory) {
  const source = join(directory, 'mvp')
  const archive = join(directory, 'mvp.tar')
  await mkdir(source)
  await run('git', ['archive', '-o', archive, revision], { cwd: workspace })
  await run('tar', ['-xf', archive, '-C', source])
  await run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: source })
  await run('pnpm', ['build'], { cwd: source })
  return source
}

async function localPort() {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()))
  return port
}

async function startMeet(cwd, directory, origin) {
  const server = spawn(process.execPath, ['apps/worker/dev.mjs'], {
    cwd, env: { ...process.env, PORT: origin.port, DERBY_STATE_DIR: join(directory, 'meet') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  const capture = chunk => { log = (log + chunk.toString()).slice(-4000) }
  server.stdout.on('data', capture)
  server.stderr.on('data', capture)
  async function stop() {
    if (server.exitCode !== null || server.signalCode !== null) return
    const exit = once(server, 'exit')
    server.kill('SIGTERM')
    await exit
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    if (server.exitCode !== null || server.signalCode !== null) break
    try {
      if ((await fetch(new URL('/api/session', origin), { signal: AbortSignal.timeout(1000) })).ok) return stop
    } catch { /* The emulator opens the socket after bundling its Worker. */ }
    await delay(100)
  }
  await stop()
  throw new Error('The local meet did not start. ' + log)
}

async function saveOriginalResults(source, directory, profile, origin) {
  const stop = await startMeet(source, directory, origin)
  let station
  try {
    station = await chromium.launchPersistentContext(profile)
    const page = station.pages()[0]
    await page.goto(origin.href)
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    await page.getByLabel('Event name').fill(name)
    await button(page, 'Create event').click()
    await button(page, 'Simulate finish').click()
    await expect(history(page)).toContainText('Timer result')
    await expect(page.getByTestId('sync-status')).toContainText('Synced', { timeout: 30_000 })
    const url = page.url()
    const main = await readings(page).allTextContents()
    expect(main).toHaveLength(2)

    await stop()
    await station.setOffline(true)
    await button(page, 'Outlaw').click()
    await button(page, 'Enter results').click()
    await page.getByLabel('Lane 1 place').fill('2')
    await page.getByLabel('Lane 2 place').fill('1')
    await button(page, 'Save results').click()
    await expect(history(page)).toContainText('Manual result')
    await expect(page.getByTestId('sync-status')).toContainText('Saved on this device')
    const outlaw = await readings(page).allTextContents()
    expect(outlaw).toHaveLength(2)
    // Close the previous event while disconnected, even if Chromium restores this tab.
    await page.goto(origin.href)
    await expect(button(page, 'Create event')).toBeVisible()
    console.log('MVP saved Main at the backend and Outlaw on the offline laptop.')
    return { url, main, outlaw }
  } finally {
    await station?.close()
    await stop()
  }
}

async function loadUpdatedHome(station, origin) {
  let page = station.pages()[0]
  await page.goto(origin.href)
  await expect(button(page, 'Create event')).toBeVisible()
  if (!await page.getByLabel('Event type', { exact: true }).count()) {
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update())
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.ready).waiting))
    // Release every old app client so Workbox can activate its waiting worker.
    const idle = await station.newPage()
    for (const tab of station.pages()) if (tab !== idle) await tab.close()
    // Chromium may still have an in-flight navigation on the old worker. Close
    // a stale home page between attempts to leave the waiting worker unblocked.
    await expect(async () => {
      const home = await station.newPage()
      try {
        await home.goto(origin.href)
        await expect(home.getByLabel('Event type', { exact: true })).toBeVisible({ timeout: 1500 })
        page = home
      } catch (error) {
        await home.close()
        throw error
      }
    }).toPass({ timeout: 30_000, intervals: [100, 300, 1000] })
    await idle.close()
  }
  await expect(page.getByLabel('Event type', { exact: true })).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  return page
}

async function verifyUpgrade(directory, profile, origin, saved) {
  let stop = await startMeet(workspace, directory, origin)
  let spare, station
  try {
    spare = await chromium.launch()
    const other = await spare.newPage()
    await other.goto(saved.url)
    await expect(readings(other)).toHaveText(saved.main)
    await button(other, 'Outlaw').click()
    await expect(other.getByTestId('active-heat')).toContainText('Active heat 1')
    await expect(history(other)).toContainText('No heats recorded')

    station = await chromium.launchPersistentContext(profile)
    const page = await loadUpdatedHome(station, origin)
    await station.setOffline(true)
    await stop()
    await page.goto(saved.url)
    await expect(page.getByRole('link', { name: 'Event setup' })).toBeVisible()
    await expect(page.getByTestId('event-title')).toHaveText(name)
    await expect(readings(page)).toHaveText(saved.main)
    await button(page, 'Outlaw').click()
    await expect(readings(page)).toHaveText(saved.outlaw)
    await expect(page.getByTestId('sync-status')).toContainText('Saved on this device')
    console.log('Updated shell reopened the original profile offline with every recorded lane intact.')

    stop = await startMeet(workspace, directory, origin)
    await expect(history(other)).toContainText('No heats recorded')
    await station.setOffline(false)
    await expect(readings(other)).toHaveText(saved.outlaw, { timeout: 45_000 })
    console.log('Independent profile received the previously unshared Outlaw finish after reconnection.')
  } finally {
    await station?.close()
    await spare?.close()
    await stop()
  }
}

await access(join(workspace, 'apps/web/dist/sw.js')).catch(() => {
  throw new Error('Build the current production PWA with pnpm build before running this rehearsal.')
})
const directory = await mkdtemp(join(tmpdir(), 'derby-deck-upgrade-'))
try {
  const source = await buildMvp(directory)
  const origin = new URL('http://127.0.0.1:' + await localPort())
  const profile = join(directory, 'station')
  const saved = await saveOriginalResults(source, directory, profile, origin)
  await verifyUpgrade(directory, profile, origin, saved)
} finally {
  await rm(directory, { recursive: true, force: true })
}

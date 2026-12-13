import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { expect, test as base, type Page } from '@playwright/test'

export class LocalMeet {
  private process: ChildProcess | undefined
  private output = ''

  constructor(readonly url: string, readonly directory: string) {}

  async start(state = 'server', grants = '{}') {
    if (this.process) throw new Error('Local meet is already running')
    const child = spawn(process.execPath, ['apps/worker/dev.mjs'], {
      env: {
        ...process.env,
        PORT: new URL(this.url).port,
        DERBY_STATE_DIR: join(this.directory, state),
        DERBY_EVENT_GRANTS: grants,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.process = child
    this.output = ''
    const capture = (chunk: Buffer) => { this.output = (this.output + chunk.toString()).slice(-6000) }
    child.stdout?.on('data', capture)
    child.stderr?.on('data', capture)
    for (let attempt = 0; attempt < 200; attempt++) {
      if (child.exitCode !== null || child.signalCode !== null) break
      try {
        const response = await fetch(this.url + '/api/session', { signal: AbortSignal.timeout(1000) })
        if (response.ok) return
      } catch { /* The emulator opens its socket after bundling the Worker. */ }
      await delay(100)
    }
    throw new Error('Local meet did not start. ' + this.output)
  }

  async stop() {
    const child = this.process
    this.process = undefined
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill('SIGTERM')
    await exited
  }
}

export const test = base.extend<{ meet: LocalMeet }>({
  meet: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'derby-deck-e2e-'))
    const probe = createServer()
    probe.listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const address = probe.address()
    if (!address || typeof address === 'string') throw new Error('Expected a local port')
    await new Promise<void>((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
    const meet = new LocalMeet('http://127.0.0.1:' + address.port, directory)
    try {
      await meet.start()
      await use(meet)
    } finally {
      await meet.stop()
      await rm(directory, { recursive: true, force: true })
    }
  },
})

export async function openHome(page: Page, meet: LocalMeet) {
  await page.goto(meet.url)
  await expect.poll(
    () => page.evaluate(() => navigator.serviceWorker.controller?.state),
    { message: 'The built offline shell should be installed and controlling this page' },
  ).toBe('activated')
}

export async function createEvent(page: Page, name: string) {
  await page.getByLabel('Event type', { exact: true }).selectOption('rehearsal')
  await page.getByLabel('Event name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Create event', exact: true }).click()
  await expect(page.getByTestId('event-title')).toHaveText(name)
  await expect(page.getByRole('button', { name: 'Simulate finish', exact: true })).toBeEnabled()
  return page.url()
}

export { expect }

import { join } from 'node:path'
import { chromium, type BrowserContext, type Page } from '@playwright/test'
import { createEvent, expect, openHome, test } from './fixture'

const finish = (page: Page) => page.getByRole('button', { name: 'Simulate finish', exact: true })
const history = (page: Page) => page.getByTestId('heat-history')
const race = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('two race stations can record independent heats, lose cloud access, and synchronize again', async ({ browser, page, meet }) => {
  await openHome(page, meet)
  const url = await createEvent(page, 'Pack rehearsal')
  const second = await browser.newContext()
  const remote = await second.newPage()
  try {
    await remote.goto(url)
    await expect(remote.getByTestId('event-title')).toHaveText('Pack rehearsal')
    await race(remote, 'Outlaw').click()
    await expect(finish(remote)).toBeEnabled()

    await meet.stop()
    await finish(page).click()
    await expect(history(page)).toContainText('Heat 1')
    await expect(finish(remote)).toBeEnabled()
    await finish(remote).click()
    await expect(history(remote)).toContainText('Heat 1')

    await meet.start()
    await race(page, 'Outlaw').click()
    await race(remote, 'Main').click()
    await expect(history(page)).toContainText('Heat 1', { timeout: 40_000 })
    await expect(history(remote)).toContainText('Heat 1', { timeout: 40_000 })

    const fresh = await browser.newContext()
    try {
      const observer = await fresh.newPage()
      await observer.goto(url)
      await expect(history(observer)).toContainText('Heat 1')
      await race(observer, 'Outlaw').click()
      await expect(history(observer)).toContainText('Heat 1')
    } finally { await fresh.close() }
  } finally { await second.close() }
})

test('a prepared laptop can create an event offline and recover a recorded heat after its browser is killed', async ({ browser, meet }) => {
  const profile = join(meet.directory, 'race-laptop')
  let primary: BrowserContext | undefined = await chromium.launchPersistentContext(profile)
  try {
    let screen = primary.pages()[0]!
    await openHome(screen, meet)
    await expect(screen.getByRole('button', { name: 'Create event' })).toBeEnabled()
    await meet.stop()
    await primary.setOffline(true)
    const url = await createEvent(screen, 'Offline event')
    await finish(screen).click()
    await expect(history(screen)).toContainText('Heat 1')
    await expect(screen.getByTestId('sync-status')).toContainText(/saved on this device|saved locally/i)

    // Kill this test's browser parent after its local-persistence indication.
    const cdp = await primary.browser()!.newBrowserCDPSession()
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
    const parent = processInfo.find(info => info.type === 'browser')
    if (!parent) throw new Error('Missing test browser process')
    const instance = primary.browser()!
    const disconnected = new Promise<void>(resolve => instance.once('disconnected', () => resolve()))
    process.kill(parent.id, 'SIGKILL')
    await disconnected
    primary = await chromium.launchPersistentContext(profile, { offline: true })
    screen = primary.pages()[0]!
    await screen.goto(url)
    await expect(screen.getByTestId('event-title')).toHaveText('Offline event')
    await expect(history(screen)).toContainText('Heat 1')
    await race(screen, 'Outlaw').click()
    await expect(finish(screen)).toBeEnabled()

    await meet.start()
    await primary.setOffline(false)
    const remote = await browser.newPage()
    try {
      await remote.goto(url)
      await expect(history(remote)).toContainText('Heat 1', { timeout: 40_000 })
    } finally { await remote.close() }
  } finally { await primary?.close().catch(() => {}) }
})

test('manual results and corrections survive expired sign-in and appear in another tab', async ({ page, context, meet, browser }) => {
  await openHome(page, meet)
  const url = await createEvent(page, 'Manual scoring')
  const otherTab = await context.newPage()
  await otherTab.goto(url)
  await expect(otherTab.getByTestId('event-title')).toHaveText('Manual scoring')

  await meet.stop()
  await context.addCookies([{ name: 'derby-test-user', value: 'expired', url: meet.url }])
  await meet.start()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  await race(page, 'Outlaw').click()
  await page.getByRole('button', { name: 'Enter results' }).click()
  await page.getByLabel('Lane 1 place').fill('2')
  await page.getByLabel('Lane 2 place').fill('1')
  await page.getByRole('button', { name: 'Save results' }).click()
  await expect(history(page)).toContainText('Manual result')
  await race(otherTab, 'Outlaw').click()
  await expect(history(otherTab)).toContainText('Heat 1')

  await race(page, 'Main').click()
  await page.getByRole('button', { name: 'Enter results' }).click()
  await page.getByLabel('Lane 1 time (seconds)').fill('3.123')
  await page.getByLabel('Lane 2 time (seconds)').fill('3.154')
  await page.getByRole('button', { name: 'Save results' }).click()
  await page.getByRole('button', { name: 'Correct result' }).click()
  await page.getByLabel('Lane 1 time (seconds)').fill('3.132')
  await page.getByRole('button', { name: 'Save results' }).click()
  await expect(history(page)).toContainText('3.132')

  await context.clearCookies()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0)
  const replacement = await browser.newPage()
  try {
    await replacement.goto(url)
    await expect(history(replacement)).toContainText('3.132', { timeout: 40_000 })
    await race(replacement, 'Outlaw').click()
    await expect(history(replacement)).toContainText('Manual result')
  } finally { await replacement.close() }
})

test('event links enforce per-event access and a viewer can observe only the granted event', async ({ browser, page, meet }) => {
  await openHome(page, meet)
  const first = await createEvent(page, 'Pack event')
  const firstId = new URL(first).pathname.split('/').pop()!
  await page.goto(meet.url)
  const second = await createEvent(page, 'District event')
  await expect(page.getByTestId('sync-status')).toContainText('Synced')
  await meet.stop()
  await meet.start('server', JSON.stringify({ [firstId]: { 'viewer@derby.test': 'viewer' } }))
  const viewer = await browser.newContext()
  try {
    await viewer.addCookies([{ name: 'derby-test-user', value: 'viewer', url: meet.url }])
    const observer = await viewer.newPage()
    await observer.goto(first)
    await expect(observer.getByTestId('event-title')).toHaveText('Pack event')
    await expect(finish(observer)).toHaveCount(0)
    await expect(observer.getByRole('button', { name: 'Enter results' })).toHaveCount(0)
    await observer.goto(second)
    await expect(observer.getByText('Your account does not have access to this event.')).toBeVisible()
    await expect(observer.getByTestId('event-title')).toHaveCount(0)
  } finally { await viewer.close() }
})

test('race setup, car assignment and result format travel with an offline-created race', async ({ page, meet, browser }) => {
  await openHome(page, meet)
  const url = await createEvent(page, 'District rehearsal')
  await meet.stop()
  await page.getByText('Add race', { exact: true }).click()
  await page.getByLabel('Race name').fill('Open class')
  await page.getByLabel('Result format').selectOption({ label: 'Finish order' })
  await page.getByRole('button', { name: 'Create race' }).click()
  await race(page, 'Open class').click()
  await page.locator('summary').filter({ hasText: 'Race entries' }).click()
  for (const number of [12, 34]) {
    const car = page.getByLabel('Event car', { exact: true })
    const option = car.getByRole('option', { name: new RegExp('^#' + number + ' ') })
    await car.selectOption({ label: await option.innerText() })
    await page.getByRole('button', { name: 'Enter car in race' }).click()
  }
  await page.getByRole('button', { name: 'Start next heat' }).click()
  await expect(page.getByTestId('active-heat')).toContainText('#34')
  await page.getByRole('button', { name: 'Enter results' }).click()
  await page.getByLabel('Lane 1 place').fill('1')
  await page.getByLabel('Lane 2 place').fill('2')
  await page.getByRole('button', { name: 'Save results' }).click()
  await expect(history(page)).toContainText('Heat 1')

  await meet.start()
  const spare = await browser.newPage()
  try {
    await spare.goto(url)
    await race(spare, 'Open class').click({ timeout: 40_000 })
    await expect(history(spare)).toContainText('#34')
    await expect(history(spare)).toContainText('Manual result')
    await race(spare, 'Main').click()
    await expect(spare.getByTestId('active-heat')).toContainText('#12')
    await expect(finish(spare)).toBeEnabled()
  } finally { await spare.close() }
})

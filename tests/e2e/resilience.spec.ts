import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { createEvent, expect, openHome, test } from './fixture'

test('unavailable persistent storage blocks creation and operation through a direct event link', async ({ page, meet }) => {
  await openHome(page, meet)
  await expect(page.getByTestId('readiness')).toHaveText('Ready to race offline')
  const url = await createEvent(page, 'Storage rehearsal')
  const blocked = await chromium.launch({ args: ['--disable-blink-features=FileSystemAccessOriginPrivate'] })
  try {
    const screen = await blocked.newPage()
    await openHome(screen, meet)
    expect(await screen.evaluate(() => typeof navigator.storage.getDirectory)).toBe('undefined')
    await expect(screen.getByRole('alert')).toContainText('This device can’t save race results.')
    await screen.getByLabel('Event name').fill('Unavailable storage')
    await expect(screen.getByRole('button', { name: 'Create event' })).toBeDisabled()

    await screen.goto(url)
    await expect(screen.getByRole('alert')).toContainText('This device can’t save race results.')
    await expect(screen.getByRole('button', { name: 'Simulate finish' })).toHaveCount(0)
  } finally { await blocked.close() }
})

test('a replacement cloud event log leaves the unsynced local result available for recovery', async ({ browser, meet }) => {
  const profile = join(meet.directory, 'operator')
  let operator = await chromium.launchPersistentContext(profile)
  try {
    let page = operator.pages()[0]!
    await openHome(page, meet)
    const url = await createEvent(page, 'Recovery rehearsal')
    await expect(page.getByTestId('sync-status').getByText('Synced', { exact: true })).toBeVisible()

    await meet.stop()
    await page.getByRole('button', { name: 'Enter results', exact: true }).click()
    await page.getByLabel('Lane 1 time (seconds)').fill('3.201')
    await page.getByLabel('Lane 2 time (seconds)').fill('3.102')
    await page.getByRole('button', { name: 'Save results' }).click()
    await expect(page.getByTestId('heat-history')).toContainText('3.201')
    await expect(page.getByTestId('sync-status')).toContainText('Saved on this device')

    // Same origin and store ID, different Durable Object SQLite directory and backend identity.
    await meet.start('replacement')
    await expect(page.getByText(/Cloud history changed/i)).toBeVisible({ timeout: 40_000 })
    await expect(page.getByTestId('heat-history')).toContainText('3.102')
    await operator.close()

    // An operator restores the original backend. Reopening starts a new provider session.
    await meet.stop()
    await meet.start()
    operator = await chromium.launchPersistentContext(profile)
    page = operator.pages()[0]!
    await page.goto(url)
    await expect(page.getByTestId('heat-history')).toContainText('3.201')
    const observer = await browser.newPage()
    try {
      await observer.goto(url)
      await expect(observer.getByTestId('heat-history')).toContainText('3.201', { timeout: 40_000 })
      await expect(observer.getByTestId('heat-history')).toContainText('3.102')
    } finally { await observer.close() }
  } finally { await operator.close() }
})

test('a newly installed service worker waits while the active heat continues', async ({ page, meet }) => {
  await openHome(page, meet)
  await createEvent(page, 'Update rehearsal')
  const original = await page.evaluate(() => navigator.serviceWorker.controller!.scriptURL)
  await page.evaluate(async () => {
    // A distinct script URL makes Chromium install another copy of the real, built Workbox worker.
    await navigator.serviceWorker.register('/sw.js?revision=rehearsal', { scope: '/' })
  })
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.waiting?.scriptURL,
  )).toContain('revision=rehearsal')
  await expect(page.getByTestId('active-heat')).toContainText('Active heat 1')
  await page.getByRole('button', { name: 'Simulate finish' }).click()
  await expect(page.getByTestId('heat-history')).toContainText('Heat 1')
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(original)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed')
})

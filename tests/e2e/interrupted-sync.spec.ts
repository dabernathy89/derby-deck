import { once } from 'node:events'
import { connect, createServer, type Socket } from 'node:net'
import { createEvent, expect, test } from './fixture'

test('a lost sync acknowledgment leaves exactly one accepted heat after reconnection', async ({ page, browser, meet }) => {
  // Open the recording station through a transparent relay. Suppressing return traffic lets
  // the server accept a result while its acknowledgment cannot reach the recording station.
  const sockets = new Set<Socket>()
  let holdReplies = false
  const proxy = createServer(client => {
    const upstream = connect(Number(new URL(meet.url).port), '127.0.0.1')
    sockets.add(client)
    sockets.add(upstream)
    client.pipe(upstream)
    upstream.on('data', chunk => { if (!holdReplies) client.write(chunk) })
    client.on('error', () => upstream.destroy())
    upstream.on('error', () => client.destroy())
    client.on('close', () => { sockets.delete(client); upstream.destroy() })
    upstream.on('close', () => { sockets.delete(upstream); client.destroy() })
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const address = proxy.address()
  if (!address || typeof address === 'string') throw new Error('Expected local relay port')
  const observer = await browser.newPage()
  try {
    await page.goto('http://127.0.0.1:' + address.port)
    const url = await createEvent(page, 'Interrupted sync')
    const online = meet.url + new URL(url).pathname
    await observer.goto(online)
    await expect(observer.getByTestId('event-title')).toHaveText('Interrupted sync')
    await expect(page.getByTestId('sync-status')).toContainText('Synced')

    holdReplies = true
    await page.getByRole('button', { name: 'Simulate finish' }).click()
    const history = observer.getByTestId('heat-history')
    await expect(history).toContainText('Heat 1')
    await expect(page.getByTestId('sync-status')).toContainText('Waiting to sync')

    for (const socket of sockets) socket.destroy()
    holdReplies = false
    await expect(page.getByTestId('sync-status')).toContainText('Synced', { timeout: 40_000 })
    await observer.reload()
    await expect(history.getByRole('heading', { name: 'Heat 1' })).toHaveCount(1)
    await expect(history.locator('tbody tr')).toHaveCount(2)
    await expect(page.getByTestId('heat-history')).toHaveText(await history.innerText(), { useInnerText: true })
  } finally {
    for (const socket of sockets) socket.destroy()
    await new Promise<void>(resolve => proxy.close(() => resolve()))
    await observer.close()
  }
})

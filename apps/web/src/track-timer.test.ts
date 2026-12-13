import { afterEach, expect, it, vi } from 'vitest'
import { createApp, effectScope } from 'vue'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { createStorePromise } from '@livestore/livestore'
import { initializeRehearsal, recordRun, schema, tables } from '@derby-deck/domain'
import type { TrackCommand, TrackReceipt } from '@derby-deck/timing'
import { trackTimerKey, useEventTimer, useTrackTimer } from './track-timer'

function serialPort() {
  let input!: ReadableStreamDefaultController<Uint8Array>
  const sent: TrackCommand[] = []
  return {
    open: vi.fn(async (_options: { baudRate: number }) => {}),
    close: vi.fn(async () => {}),
    readable: new ReadableStream<Uint8Array>({ start(controller) { input = controller } }),
    writable: new WritableStream<Uint8Array>({ write(chunk) { sent.push(JSON.parse(new TextDecoder().decode(chunk))) } }),
    receive: (chunk: string) => input.enqueue(new TextEncoder().encode(chunk)),
    unplug: () => input.close(),
    sent,
  }
}
afterEach(() => vi.unstubAllGlobals())

it('receives split frames, routes test results separately and reports unplugging the timer', async () => {
  const port = serialPort()
  vi.stubGlobal('navigator', { serial: { requestPort: async () => port } })
  const scope = effectScope()
  const finishes: TrackReceipt[] = []
  const timer = scope.run(useTrackTimer)!
  const accept = (result: TrackReceipt) => { finishes.push(result); return true }
  try {
    await timer.connectSerial()
    expect(port.open).toHaveBeenCalledWith({ baudRate: 115200 })
    await timer.test([1, 3])
    const lines = [{ lane:1,elapsedTicks:33331 },{ lane:3,elapsedTicks:99990,dnf:true }]
    const testReading = JSON.stringify({id:'test/12',heatId:port.sent[0]!.heatId,lanes:lines})
    port.receive(testReading.slice(0,17))
    port.receive(testReading.slice(17) + '\r\n')
    await vi.waitFor(() => expect(timer.report.value).toHaveLength(2))
    expect(finishes).toHaveLength(0)
    await timer.run('heat-3','time',[1,3],accept)
    port.receive(JSON.stringify({id:'gym/5',heatId:'heat-3',lanes:lines.slice(0,1)}) + '\n')
    await vi.waitFor(() => expect(timer.error.value).toContain('every occupied lane'))
    expect(finishes).toHaveLength(0)
    const reading = JSON.stringify({id:'gym/5',heatId:'heat-3',lanes:lines}) + '\n'
    port.receive(reading + reading)
    await vi.waitFor(() => expect(finishes).toHaveLength(1))
    expect(finishes[0]?.lanes[1]).toMatchObject({elapsedTicks:99990, dnf:true})
    port.unplug()
    await vi.waitFor(() => expect(timer.status.value).toBe('disconnected'))
    await timer.run('heat-4','time',[1],accept)
    expect(finishes).toHaveLength(1)
    await timer.selectSimulator()
    await timer.run('heat-4','time',[1],accept)
    expect(finishes[1]?.id).toMatch(/^sim:/)
  } finally { scope.stop() }
})

it('keeps the chosen simulator when an older serial device chooser completes later', async () => {
  const port = serialPort()
  let grant!: (value: typeof port) => void
  vi.stubGlobal('navigator', { serial: { requestPort: () => new Promise(resolve => { grant = resolve }) } })
  const scope = effectScope()
  const timer = scope.run(useTrackTimer)!
  try {
    const connecting = timer.connectSerial()
    await timer.selectSimulator()
    grant(port)
    await connecting
    expect(port.open).not.toHaveBeenCalled()
    expect(timer.kind.value).toBe('simulator')
    expect(timer.status.value).toBe('connected')
  } finally { scope.stop() }
})

it('records one attempt per arm and keeps a rerun armed after an old receipt is delivered again', async () => {
  const port = serialPort()
  vi.stubGlobal('navigator', { serial: { requestPort: async () => port } })
  const store = await createStorePromise({storeId:crypto.randomUUID(),schema,adapter:makeInMemoryAdapter(),disableDevtools:true})
  const scope = effectScope()
  const timer = scope.run(useTrackTimer)!
  const heatId = 'main-1'
  const frame = (id: string, ticks: number) => JSON.stringify({
    id, heatId, lanes: [{ lane:1,elapsedTicks:ticks }, { lane:2,elapsedTicks:31002 }],
  }) + '\n'
  function arm(previousId: string | null) {
    return timer.run(heatId,'time',[1,2], receipt => recordRun(store, {
      ...receipt, source:'timer', kind:previousId ? 'rerun' : 'initial', previousId,
      actor:'Timer operator', recordedAt:new Date().toISOString(),
    }))
  }
  try {
    initializeRehearsal(store, 'Meet')
    await timer.connectSerial()
    await arm(null)
    const original = frame('attempt-1',31001)
    port.receive(original + original + frame('unarmed-2',31003))
    await vi.waitFor(() => expect(store.query(tables.runs.count())).toBe(1))
    expect(store.query(tables.heats.where({id:heatId}).first())).toMatchObject({resultId:'serial:attempt-1',conflicted:false})

    await arm('serial:attempt-1')
    port.receive(original + frame('attempt-3',30001) + frame('unarmed-4',30002))
    await vi.waitFor(() => expect(store.query(tables.runs.count())).toBe(2))
    expect(store.query(tables.runs.where({id:'serial:attempt-3'}).first())).toMatchObject({kind:'rerun',previousId:'serial:attempt-1'})
    expect(store.query(tables.heats.where({id:heatId}).first())).toMatchObject({resultId:'serial:attempt-3',conflicted:false})
    expect(port.sent.map(command => command.action)).toEqual(['arm','arm'])
  } finally {
    scope.stop()
    await store.shutdownPromise()
  }
})

it('starts with no timer chosen and records nothing until one is chosen', async () => {
  const scope = effectScope()
  const timer = scope.run(useTrackTimer)!
  const finishes: TrackReceipt[] = []
  try {
    expect(timer.kind.value).toBe('none')
    expect(timer.status.value).toBe('disconnected')
    await timer.run('heat-1','time',[1,2], receipt => { finishes.push(receipt); return true })
    expect(finishes).toHaveLength(0)
    expect(timer.error.value).toBe('Connect the timer or enter results by hand.')
    await timer.selectSimulator()
    await timer.run('heat-1','time',[1,2], receipt => { finishes.push(receipt); return true })
    expect(finishes[0]?.id).toMatch(/^sim:/)
  } finally { scope.stop() }
})

it('keeps the event timer connected when a race page closes and another opens', async () => {
  const port = serialPort()
  vi.stubGlobal('navigator', { serial: { requestPort: async () => port } })
  const event = effectScope()
  const app = createApp({})
  const timer = event.run(useTrackTimer)!
  app.provide(trackTimerKey, timer)
  const openPage = () => { const page = effectScope(); return { page, timer: page.run(() => app.runWithContext(useEventTimer))! } }
  try {
    const first = openPage()
    expect(first.timer).toBe(timer)
    await first.timer.connectSerial()
    first.page.stop()
    const second = openPage()
    expect(second.timer.kind.value).toBe('serial')
    expect(second.timer.status.value).toBe('connected')
    expect(port.close).not.toHaveBeenCalled()
    second.page.stop()
  } finally { event.stop() }
  await vi.waitFor(() => expect(port.close).toHaveBeenCalled())
})

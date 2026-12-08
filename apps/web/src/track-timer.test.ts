import { afterEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { TrackCommand, TrackReceipt } from '@derby-deck/timing'
import { useTrackTimer } from './track-timer'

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
  const timer = scope.run(() => useTrackTimer(result => finishes.push(result)))!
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
    await timer.run('heat-3','time',[1,3])
    port.receive(JSON.stringify({id:'gym/5',heatId:'heat-3',lanes:lines.slice(0,1)}) + '\n')
    await vi.waitFor(() => expect(timer.error.value).toContain('every occupied lane'))
    expect(finishes).toHaveLength(0)
    const reading = JSON.stringify({id:'gym/5',heatId:'heat-3',lanes:lines}) + '\n'
    port.receive(reading + reading)
    await vi.waitFor(() => expect(finishes).toHaveLength(2))
    expect(finishes[0]).toEqual(finishes[1])
    expect(finishes[0]?.lanes[1]).toMatchObject({elapsedTicks:99990, dnf:true})
    port.unplug()
    await vi.waitFor(() => expect(timer.status.value).toBe('disconnected'))
    await timer.run('heat-4','time',[1])
    expect(finishes).toHaveLength(2)
    await timer.selectSimulator()
    await timer.run('heat-4','time',[1])
    expect(finishes[2]?.id).toMatch(/^sim:/)
  } finally { scope.stop() }
})

it('keeps the chosen simulator when an older serial device chooser completes later', async () => {
  const port = serialPort()
  let grant!: (value: typeof port) => void
  vi.stubGlobal('navigator', { serial: { requestPort: () => new Promise(resolve => { grant = resolve }) } })
  const scope = effectScope()
  const timer = scope.run(() => useTrackTimer(() => {}))!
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

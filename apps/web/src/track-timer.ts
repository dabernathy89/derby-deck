import { inject, onScopeDispose, provide, ref, type InjectionKey } from 'vue'
import { decodeTrackReceipt, simulateTrack, type ResultMode, type TrackCommand, type TrackLane, type TrackReceipt } from '@derby-deck/timing'

interface SerialPort {
  open(options: { baudRate: number }): Promise<void>
  close(): Promise<void>
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
}

type AcceptReading = (receipt: TrackReceipt) => boolean
interface Request { command: TrackCommand; accept?: AcceptReading }

/**
 * The track timer for one event. It starts with no timer chosen, so a real race never
 * records simulated times unless an operator picks the simulator on purpose.
 */
export function useTrackTimer() {
  const kind = ref<'none' | 'simulator' | 'serial'>('none')
  const status = ref<'connected' | 'disconnected'>('disconnected')
  const report = ref<TrackLane[]>([])
  const error = ref('')
  let port: SerialPort | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let readTask: Promise<void> | undefined
  let writeTask: Promise<void> | undefined
  let pending: Request | undefined
  let attempt = 0
  let disposed = false
  let connecting = false
  let generation = 0

  async function releasePort() {
    const old = port
    const reading = readTask
    const writing = writeTask
    pending = undefined
    status.value = 'disconnected'
    port = undefined
    await reader?.cancel().catch(() => {})
    await reading
    await writing?.catch(() => {})
    await old?.close().catch(() => {})
  }

  function disconnect() {
    generation++
    return releasePort()
  }

  async function selectSimulator() {
    const selected = ++generation
    await releasePort()
    if (disposed || selected !== generation) return
    kind.value = 'simulator'
    status.value = 'connected'
    error.value = ''
    report.value = []
  }

  function deliver(result: TrackReceipt, request: Request) {
    if (request.command.action === 'test') report.value = result.lanes
    // A bridge may replay the initial receipt before delivering the requested rerun.
    else if (request.accept?.(result) && pending === request) pending = undefined
  }

  async function receive(opened: SerialPort, input: ReadableStreamDefaultReader<Uint8Array>) {
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (opened === port && !disposed) {
        const { done, value } = await input.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        if (buffer.length > 64_000) throw new Error('Timer message too long.')
        for (const line of lines) {
          if (!pending || !line.trim() || opened !== port) continue
          try {
            if (line.length > 64_000) throw new Error('The timer reading is too long. Enter results by hand.')
            deliver(decodeTrackReceipt(line, pending.command), pending)
            error.value = ''
          } catch (cause) {
            error.value = cause instanceof SyntaxError ? 'The timer reading could not be read. Enter results by hand.' :
              cause instanceof Error ? cause.message : 'Check the timer reading.'
          }
        }
      }
    } catch {
      // Both an interrupted read and an unexpected end of stream disconnect this port.
    } finally {
      input.releaseLock()
      if (reader === input) reader = undefined
      if (opened === port) {
        port = undefined
        status.value = 'disconnected'
        pending = undefined
        error.value = 'Timer disconnected. Reconnect it or enter results by hand.'
        await writeTask?.catch(() => {})
        await opened.close().catch(() => {})
      }
    }
  }

  async function connectSerial() {
    if (connecting || disposed) return
    const selected = ++generation
    connecting = true
    try {
      const serial = (navigator as Navigator & { serial?: { requestPort(): Promise<SerialPort> } }).serial
      if (!serial) throw new Error('USB serial is unavailable in this browser. Use the simulator or enter results by hand.')
      const chosen = await serial.requestPort()
      if (disposed || selected !== generation) return
      await releasePort()
      if (disposed || selected !== generation) return
      kind.value = 'serial'
      await chosen.open({ baudRate: 115200 })
      if (disposed || selected !== generation) { await chosen.close(); return }
      if (!chosen.readable || !chosen.writable) {
        await chosen.close()
        throw new Error('The timer port cannot send and receive readings. Choose another port.')
      }
      port = chosen
      reader = chosen.readable.getReader()
      status.value = 'connected'
      report.value = []
      error.value = ''
      readTask = receive(chosen, reader)
    } catch (cause) {
      if (selected === generation) error.value = cause instanceof Error ? cause.message : 'Unable to open the timer. Choose the port again.'
    } finally { connecting = false }
  }

  async function send(next: TrackCommand, accept?: AcceptReading) {
    if (kind.value === 'none') { error.value = 'Connect the timer or enter results by hand.'; return }
    if (status.value !== 'connected') { error.value = 'Reconnect the timer or enter results by hand.'; return }
    error.value = ''
    const request = { command:next, accept }
    if (kind.value === 'simulator') { deliver(simulateTrack(next, ++attempt), request); return }
    if (writeTask) { error.value = 'Wait for the current timer command to finish.'; return }
    const target = port
    if (!target?.writable) { status.value = 'disconnected'; error.value = 'Reconnect the timer or enter results by hand.'; return }
    pending = request
    const writer = target.writable.getWriter()
    writeTask = writer.write(new TextEncoder().encode(JSON.stringify(next) + '\n'))
    try { await writeTask }
    catch {
      if (target === port) {
        status.value = 'disconnected'
        pending = undefined
        error.value = 'The timer did not receive the command. Reconnect it or enter results by hand.'
      }
    } finally {
      writer.releaseLock()
      writeTask = undefined
    }
  }

  onScopeDispose(() => { disposed = true; void disconnect() })
  return {
    kind, status, report, error, selectSimulator, connectSerial, disconnect,
    test: (lanes: readonly number[]) => { report.value = []; return send({ action:'test', heatId:'test-' + crypto.randomUUID(), mode:'time', lanes }) },
    run: (heatId: string, mode: ResultMode, lanes: readonly number[], accept: AcceptReading) => send({ action:'arm', heatId, mode, lanes }, accept),
  }
}

export type TrackTimer = ReturnType<typeof useTrackTimer>
export const trackTimerKey: InjectionKey<TrackTimer> = Symbol('track timer')

/** Keep one timer connection for the whole event, so it survives moving between pages and races. */
export function provideTrackTimer() {
  const timer = useTrackTimer()
  provide(trackTimerKey, timer)
  return timer
}

export function useEventTimer() {
  return inject(trackTimerKey, null) ?? useTrackTimer()
}

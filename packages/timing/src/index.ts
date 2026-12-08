export type ResultMode = 'time' | 'place'

export interface LaneResult {
  readonly lane: number
  readonly elapsedMs: number | null
  readonly place: number | null
}

export interface TimingResult {
  /** A stable, service-qualified ID. Every delivery of the same finish retains it. */
  readonly id: string
  readonly heatId: string
  readonly lanes: readonly LaneResult[]
}

export interface HeatCommand {
  readonly heatId: string
  readonly lanes: readonly number[]
  readonly mode: ResultMode
}

export type TimerStatus = 'connected' | 'disconnected'

/** A local timer integration. Implementations may complete commands asynchronously. */
export interface TimingClient {
  readonly status: TimerStatus
  onStatus(listener: (status: TimerStatus) => void): () => void
  onResult(listener: (result: TimingResult) => void): () => void
  connect(): void | Promise<void>
  disconnect(): void | Promise<void>
  run(heat: HeatCommand): void | Promise<void>
}

export function createSimulatedTimer(): TimingClient {
  let status: TimerStatus = 'connected'
  const resultListeners = new Set<(result: TimingResult) => void>()
  const statusListeners = new Set<(status: TimerStatus) => void>()

  function setStatus(next: TimerStatus) {
    if (status === next) return
    status = next
    for (const notify of statusListeners) notify(status)
  }

  return {
    get status() { return status },
    connect: () => setStatus('connected'),
    disconnect: () => setStatus('disconnected'),
    onStatus(listener) {
      statusListeners.add(listener)
      return () => { statusListeners.delete(listener) }
    },
    onResult(listener) {
      resultListeners.add(listener)
      return () => { resultListeners.delete(listener) }
    },
    run({ heatId, lanes, mode }) {
      if (status !== 'connected') throw new Error('Connect the timer before running the heat.')
      if (lanes.length === 0 || new Set(lanes).size !== lanes.length ||
          lanes.some(lane => !Number.isSafeInteger(lane) || lane < 1)) {
        throw new Error('Each occupied lane must have a different positive number.')
      }
      const times = lanes.map(lane => ({ lane, time: 2700 + Math.floor(Math.random() * 900) }))
      const ordered = [...times].sort((a, b) => a.time - b.time || a.lane - b.lane)
      const result: TimingResult = {
        id: 'sim-' + crypto.randomUUID(),
        heatId,
        lanes: times.map(({ lane, time }) => ({
          lane,
          elapsedMs: mode === 'time' ? time : null,
          place: ordered.findIndex(candidate => mode === 'time' ? candidate.time === time : candidate.lane === lane) + 1,
        })),
      }
      for (const notify of resultListeners) notify(result)
    },
  }
}

export * from './track'

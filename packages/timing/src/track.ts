import type { ResultMode } from './index'

/** Elapsed ticks are ten-thousandths of a second. Receipt IDs stay stable on redelivery. */
export interface TrackLane { lane: number; elapsedTicks: number | null; place: number | null; dnf?: boolean }
export interface TrackReceipt { id: string; heatId: string; lanes: TrackLane[] }
export interface TrackCommand { action: 'test' | 'arm'; heatId: string; mode: ResultMode; lanes: readonly number[] }

const positive = (n: unknown): n is number => typeof n==='number' && Number.isSafeInteger(n) && n>0
export function decodeTrackReceipt(line: string, command: TrackCommand): TrackReceipt {
  const value = JSON.parse(line) as Partial<TrackReceipt> | null
  if (!value || typeof value.id !== 'string' || !value.id.trim() || value.id.length>240 || value.heatId !== command.heatId || !Array.isArray(value.lanes)) {
    throw new Error('The timer reading does not identify this heat. Check the timer or enter results by hand.')
  }
  const lanes = value.lanes
  if (lanes.length !== command.lanes.length || lanes.some(row => !row || !command.lanes.includes(row.lane)) || new Set(lanes.map(row=>row.lane)).size !== lanes.length) {
    throw new Error('The timer did not report every occupied lane. Check the lanes or enter results by hand.')
  }
  const finishers = lanes.filter(row => !row.dnf)
  if (lanes.some(row => row.dnf !== undefined && typeof row.dnf !== 'boolean') ||
      (command.mode === 'time' && lanes.some(row => !positive(row.elapsedTicks))) ||
      (command.mode === 'place' && (finishers.some(row => !positive(row.place) || row.place > finishers.length) ||
        new Set(finishers.map(row => row.place)).size !== finishers.length))) {
    throw new Error('The timer returned an invalid reading. Review the lanes or enter results by hand.')
  }
  return { id:'serial:'+value.id, heatId:command.heatId, lanes:lanes.map(row => ({
    lane:row.lane, elapsedTicks:command.mode === 'time' ? row.elapsedTicks : null,
    place:command.mode === 'place' ? row.dnf ? finishers.length + 1 : row.place : null,
    ...(row.dnf ? {dnf:true} : {}),
  })) }
}

export function simulateTrack(command: TrackCommand, attempt: number): TrackReceipt {
  // A reproducible set of readings for each heat and run, including the fourth decimal.
  let seed = attempt
  for (const ch of command.heatId) seed = (Math.imul(seed,31) + ch.charCodeAt(0)) >>> 0
  const times = command.lanes.map(lane=>({ lane, ticks: 28001 + (seed + lane*1543) % 6500 }))
  const order = [...times].sort((a,b)=>a.ticks-b.ticks || a.lane-b.lane)
  return { id:'sim:'+crypto.randomUUID(), heatId:command.heatId, lanes:times.map(({lane,ticks})=>({
    lane, elapsedTicks:command.mode==='time'?ticks:null, place:command.mode==='place'?order.findIndex(row=>row.lane===lane)+1:null,
  })) }
}

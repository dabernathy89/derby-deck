import { State, type MaterializerContextQuery } from '@livestore/livestore'
import { tables } from './schema'
import { retainPendingEntry } from './preparation-schema'
import { scheduleEvents } from './schedule-schema'
import { planRemaining, type ScheduleHeat } from './schedule-plan'

function trackLanes(query: MaterializerContextQuery, raceId: string) {
  const race = query(tables.races.where({ id: raceId }).first())
  if (!race?.trackId) return []
  return query(tables.tracks.where({ id: race.trackId }).first())?.activeLanes ?? []
}
function entryIds(query: MaterializerContextQuery, raceId: string, change?: { carId: string; withdrawn: boolean; number?: number }) {
  const entries = new Set(query(tables.entries.select('carId').where({ raceId, withdrawn: false })))
  if (change?.withdrawn) entries.delete(change.carId)
  else if (change) entries.add(change.carId)
  const numbers = query(tables.cars.select('id', 'number')).filter(car => entries.has(car.id)).map(car => ({
    id: car.id, number: car.id === change?.carId ? (change.number ?? car.number) : car.number,
  }))
  return numbers.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || (a.id < b.id ? -1 : 1)).map(car => car.id)
}
function scheduleRows(query: MaterializerContextQuery, raceId: string) {
  const heats = query(tables.heats.where({ raceId }).orderBy('number', 'asc'))
  const byId = new Map(heats.map(heat => [heat.id, { id: heat.id, number: heat.number, status: heat.status, lanes: [] as ScheduleHeat['lanes'] }]))
  if (heats.length) {
    for (const { heatId, lane, carId } of query(tables.lanes.select('heatId', 'lane', 'carId'))) {
      byId.get(heatId)?.lanes.push({ lane, carId })
    }
  }
  return [...byId.values()].map(heat => ({ ...heat, lanes: heat.lanes.sort((a, b) => a.lane - b.lane) }))
}
export interface EntryChangePreview {
  raceId: string; carId: string; withdrawn: boolean; revision: string | null; frozenThrough: number
  before: ScheduleHeat[]; after: ScheduleHeat[]; changed: boolean
}
function sameHeat(a: ScheduleHeat, b: ScheduleHeat) {
  return a.number === b.number && a.lanes.length === b.lanes.length && a.lanes.every((v, i) => v.lane === b.lanes[i]!.lane && v.carId === b.lanes[i]!.carId)
}
export function entryPreview(query: MaterializerContextQuery, raceId: string, carId: string, withdrawn: boolean, number?: number): EntryChangePreview {
  const schedule = query(tables.raceSchedules.where({ raceId }).first())
  if (!schedule) return { raceId, carId, withdrawn, revision: null, before: [], after: [], frozenThrough: 0, changed: false }
  const rows = scheduleRows(query, raceId)
  const frozen = rows.filter(row => row.status !== 'scheduled')
  const before = rows.filter(row => row.status === 'scheduled').map(({ number, lanes }) => ({ number, lanes }))
  const entered = query(tables.entries.where({ raceId, carId, withdrawn: false }).first()) !== undefined
  const after = entered === !withdrawn ? before : planRemaining(entryIds(query, raceId, { carId, withdrawn, number }), trackLanes(query, raceId), frozen)
  const changed = before.length !== after.length || before.some((heat, i) => !sameHeat(heat, after[i]!))
  return { raceId, carId, withdrawn, revision: schedule.revision, frozenThrough: frozen.at(-1)?.number ?? 0, before, after, changed }
}
function installUpcoming(query: MaterializerContextQuery, raceId: string, revision: string, upcoming: readonly ScheduleHeat[], active: boolean) {
  const old = scheduleRows(query, raceId).filter(heat => heat.status === 'scheduled')
  const previous = new Map(old.map(heat => [heat.number, heat]))
  const next = new Map(upcoming.map(heat => [heat.number, heat]))
  const removed = old.filter(heat => !next.has(heat.number) || !sameHeat(heat, next.get(heat.number)!))
  const added = upcoming.filter(heat => !previous.has(heat.number) || !sameHeat(heat, previous.get(heat.number)!))
  return [
    ...removed.flatMap(heat => [tables.lanes.delete().where({ heatId: heat.id }), tables.heats.delete().where({ id: heat.id })]),
    ...added.flatMap((heat, i) => {
      const id = `${revision}/${heat.number}`
      return [tables.heats.insert({ id, raceId, number: heat.number, status: active && i === 0 ? 'active' : 'scheduled', resultId: null }),
        ...heat.lanes.map(lane => tables.lanes.insert({ heatId: id, ...lane }))]
    }),
  ]
}
export function generationProblem(query: MaterializerContextQuery, raceId: string) {
  if (!trackLanes(query, raceId).length) return 'Choose a track and lanes in event setup before generating the schedule.'
  if (query(tables.raceSchedules.where({ raceId }).first())?.started || query(tables.heats.where({ raceId, status: 'active' }).first())) {
    return 'Racing has started. Change race entries to review the remaining schedule.'
  }
  if (query(tables.heats.where({ raceId, status: 'finished' }).first())) return 'This race already has recorded heats.'
  if (!query(tables.entries.where({ raceId, withdrawn: false }).first())) return 'Enter a checked-in car before generating the schedule.'
}
export function advanceAfterFinish(query: MaterializerContextQuery, heatId: string) {
  const heat = query(tables.heats.where({ id: heatId }).first())
  if (heat?.status !== 'active') return []
  const next = query(tables.heats.where({ raceId: heat.raceId, status: 'scheduled' }).orderBy('number', 'asc').first())
  return next ? [tables.heats.update({ status: 'active' }).where({ id: next.id })] : []
}
export const scheduleMaterializers = State.SQLite.materializers(scheduleEvents, {
  'v1.ScheduleGenerated': ({ raceId, revision }, { query }) => {
    if (generationProblem(query, raceId)) return []
    const upcoming = planRemaining(entryIds(query, raceId), trackLanes(query, raceId), [])
    return [tables.raceSchedules.insert({ raceId, revision }).onConflict('raceId', 'update', { revision }),
      ...installUpcoming(query, raceId, revision, upcoming, false)]
  },
  // The operator asked to start racing. A late entry synced from another laptop may have changed the
  // upcoming heats since; start the current schedule rather than silently ignoring the request.
  'v1.RaceStarted': ({ raceId }, { query }) => {
    const schedule = query(tables.raceSchedules.where({ raceId }).first())
    const first = query(tables.heats.where({ raceId, status: 'scheduled' }).orderBy('number', 'asc').first())
    if (!first || !schedule || schedule.started) return []
    return [tables.raceSchedules.update({ started: true }).where({ raceId }), tables.heats.update({ status: 'active' }).where({ id: first.id })]
  },
  // A check-in table and the track can act at the same moment: a heat finishes, or another late entry
  // lands, before this change syncs. Keep the entry change and replan the heats that are still to run,
  // instead of dropping it because the schedule it was previewed against has moved on.
  'v1.ScheduleEntryChanged': ({ raceId, carId, withdrawn, revision }, { query }) => {
    const car = query(tables.cars.where({ id: carId }).first())
    const schedule = query(tables.raceSchedules.where({ raceId }).first())
    if (!car?.number) return retainPendingEntry(query, carId, raceId, withdrawn)
    if (!schedule) return []
    const plan = entryPreview(query, raceId, carId, withdrawn)
    const entry = query(tables.entries.where({ raceId, carId }).first())
    if (withdrawn ? !entry || entry.withdrawn : entry && !entry.withdrawn) return []
    const needsActive = schedule.started && !query(tables.heats.where({ raceId, status: 'active' }).first())
    return [tables.entries.insert({ raceId, carId, withdrawn }).onConflict(['raceId', 'carId'], 'update', { withdrawn }),
      tables.raceSchedules.update({ revision }).where({ raceId }), ...installUpcoming(query, raceId, revision, plan.after, needsActive)]
  },
})

import type { DerbyStore } from './index'
import { events, tables } from './schema'
import { entryPreview, generationProblem, type EntryChangePreview } from './schedule-projection'
import { enterCar, withdrawCar } from './preparation'

export type { EntryChangePreview } from './schedule-projection'
export type { ScheduleHeat, LaneAssignment } from './schedule-plan'

export function generateSchedule(store: DerbyStore, raceId: string) {
  const problem = generationProblem(store.query, raceId)
  if (problem) throw new Error(problem)
  store.commit(events.scheduleGenerated({ raceId, revision: crypto.randomUUID() }))
}
export function startRace(store: DerbyStore, raceId: string) {
  const schedule = store.query(tables.raceSchedules.where({ raceId }).first())
  if (!schedule || !store.query(tables.heats.where({ raceId, status: 'scheduled' }).first())) throw new Error('Generate a schedule with entered cars first.')
  if (schedule.started) return
  store.commit(events.raceStarted({ raceId, revision: schedule.revision }))
}
export function previewEntryChange(store: DerbyStore, raceId: string, carId: string, withdrawn: boolean, number?: number) {
  return entryPreview(store.query, raceId, carId, withdrawn, number)
}
export function applyEntryChange(store: DerbyStore, preview: EntryChangePreview) {
  const { raceId, carId, withdrawn } = preview
  const current = entryPreview(store.query, raceId, carId, withdrawn)
  if (current.revision !== preview.revision || current.frozenThrough !== preview.frozenThrough ||
      JSON.stringify(current.after) !== JSON.stringify(preview.after)) throw new Error('The schedule changed. Review the upcoming heats again.')
  if (!current.revision) {
    if (withdrawn) withdrawCar(store, raceId, carId)
    else enterCar(store, raceId, carId)
    return
  }
  if (!store.query(tables.cars.where({ id: carId }).first())?.number) throw new Error('Check in the car before entering it.')
  store.commit(events.scheduleEntryChanged({ raceId, carId, withdrawn, previousRevision: current.revision, revision: crypto.randomUUID(), frozenThrough: current.frozenThrough }))
}

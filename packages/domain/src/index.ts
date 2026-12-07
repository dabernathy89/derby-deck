import type { Store } from '@livestore/livestore'
import type { ResultMode } from '@derby-deck/timing'
import { events, tables, schema, heatProblem, resultProblem, isDerbyEvent, type Finish } from './schema'

export { events, tables, schema, isDerbyEvent }
export type { Finish, ResultMode }
export type DerbyStore = Store<typeof schema>

function trimName(value: string) {
  const name = value.trim()
  if (name.length === 0 || name.length > 120) throw new Error('Enter a name between 1 and 120 characters.')
  return name
}

/** All identifiers belong to this event store. Stable sample IDs also make retries harmless. */
export function initializeRehearsal(store: DerbyStore, name: string) {
  if (store.query(tables.events.first())) return
  store.commit(
    events.eventCreated({ id: store.storeId, name: trimName(name) }),
    events.racerAdded({ id: 'sam', name: 'Sam' }),
    events.racerAdded({ id: 'lee', name: 'Lee' }),
    events.racerAdded({ id: 'robin', name: 'Robin' }),
    events.carAdded({ id: 'car-12', name: 'Blue wedge', racerId: 'sam', number: 12 }),
    events.carAdded({ id: 'car-27', name: 'Red coupe', racerId: 'lee', number: 27 }),
    events.carAdded({ id: 'car-28', name: 'Silver truck', racerId: 'lee', number: 28 }),
    events.carAdded({ id: 'car-34', name: 'Green wagon', racerId: 'robin', number: 34 }),
    events.raceCreated({ id: 'main', name: 'Main', mode: 'time' }),
    events.raceCreated({ id: 'outlaw', name: 'Outlaw', mode: 'place' }),
    events.carEntered({ raceId: 'main', carId: 'car-12' }),
    events.carEntered({ raceId: 'main', carId: 'car-27' }),
    events.carEntered({ raceId: 'outlaw', carId: 'car-12' }),
    events.carEntered({ raceId: 'outlaw', carId: 'car-28' }),
    events.heatStarted({ id: 'main-1', raceId: 'main', carIds: ['car-12', 'car-27'] }),
    events.heatStarted({ id: 'outlaw-1', raceId: 'outlaw', carIds: ['car-12', 'car-28'] }),
  )
}

export function addRacer(store: DerbyStore, name: string) {
  const id = crypto.randomUUID()
  store.commit(events.racerAdded({ id, name: trimName(name) }))
  return id
}

export function addCar(store: DerbyStore, racerId: string, number: number, name: string) {
  if (!store.query(tables.racers.where({ id: racerId }).first())) throw new Error('Choose a racer.')
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Enter a positive car number.')
  if (store.query(tables.cars.where({ number }).first())) throw new Error('That car number is already in use.')
  const id = crypto.randomUUID()
  store.commit(events.carAdded({ id, racerId, number, name: trimName(name) }))
  return id
}

export function createRace(store: DerbyStore, name: string, mode: ResultMode) {
  const id = crypto.randomUUID()
  store.commit(events.raceCreated({ id, name: trimName(name), mode }))
  return id
}

export function enterCar(store: DerbyStore, raceId: string, carId: string) {
  if (!store.query(tables.races.where({ id: raceId }).first())) throw new Error('Choose a race.')
  if (!store.query(tables.cars.where({ id: carId }).first())) throw new Error('Choose a car.')
  if (store.query(tables.entries.where({ raceId, carId }).first())) return
  store.commit(events.carEntered({ raceId, carId }))
}

export function startHeat(store: DerbyStore, raceId: string, carIds: readonly string[]) {
  const problem = heatProblem(store.query, raceId, carIds)
  if (problem) throw new Error(problem)
  const id = crypto.randomUUID()
  store.commit(events.heatStarted({ id, raceId, carIds }))
  return id
}

function saveFinish(store: DerbyStore, finish: Finish, correction: boolean) {
  if (!isDerbyEvent(events.finishRecorded.name, finish)) throw new Error('Check the lane numbers and result values.')
  const previous = store.query(tables.finishes.where({ id: finish.id }).first())
  if (previous) {
    if (previous.heatId !== finish.heatId) throw new Error('This result was already recorded for a different heat.')
    return
  }
  const heat = store.query(tables.heats.where({ id: finish.heatId }).first())
  if (!heat) throw new Error('Choose a heat.')
  if (correction && heat.resultId === null) throw new Error('This heat has no result to correct.')
  if (!correction && heat.resultId !== null) throw new Error('This heat already has a result.')
  const race = store.query(tables.races.where({ id: heat.raceId }).first({ behaviour: 'error' }))
  const lanes = store.query(tables.lanes.where({ heatId: heat.id }))
  const problem = resultProblem(race.mode, lanes.map(row => row.lane), finish.lanes)
  if (problem) throw new Error(problem)
  if (heat.resultId === null) store.commit(events.finishRecorded(finish))
  else store.commit(events.finishCorrected({ ...finish, supersedesId: heat.resultId }))
}

export function recordFinish(store: DerbyStore, finish: Finish) {
  saveFinish(store, finish, false)
}

export function correctFinish(store: DerbyStore, finish: Finish) {
  saveFinish(store, finish, true)
}

import { createStorePromise } from '@livestore/livestore'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { expect, it } from 'vitest'
import { addDen, addTrack, applyEntryChange, checkInCar, createRace, enterCar, events, generateSchedule, initializeEvent,
  previewEntryChange, recordRun, registerCar, registerRacer, schema, startRace, tables } from './index'
import { planRemaining, type ScheduleHeat } from './schedule-plan'

function checkAssignments(heats: readonly ScheduleHeat[], cars: readonly string[], lanes: readonly number[]) {
  const all = new Set<string>()
  for (const heat of heats) {
    expect(new Set(heat.lanes.map(row => row.carId)).size).toBe(heat.lanes.length)
    expect(new Set(heat.lanes.map(row => row.lane)).size).toBe(heat.lanes.length)
    for (const { lane, carId } of heat.lanes) {
      const key = carId + '/' + lane
      expect(all.has(key)).toBe(false)
      all.add(key)
    }
  }
  for (const car of cars) for (const lane of lanes) expect(all.has(car + '/' + lane)).toBe(true)
}
it('fits the 25th entry into sixteen upcoming heats after heat nine, preserving the nine protected heats', () => {
  const cars = Array.from({ length: 24 }, (_, i) => `car-${i}`)
  const lanes = [1, 2, 3, 4]
  const schedule = planRemaining(cars, lanes, [])
  const frozen = schedule.slice(0, 9)
  const updated = planRemaining([...cars, 'late'], lanes, frozen)
  expect(updated).toHaveLength(16)
  expect(updated[0]?.number).toBe(10)
  checkAssignments([...frozen, ...updated], [...cars, 'late'], lanes)
})

it('covers sparse active lanes even with fewer cars than lanes and after withdrawals', () => {
  for (const count of [1, 2, 3, 5, 15]) {
    const cars = Array.from({ length: count }, (_, i) => `car-${i}`)
    for (const lanes of [[3], [1, 2, 5], [2, 3, 4, 5, 6]]) {
      const original = planRemaining(cars, lanes, [])
      checkAssignments(original, cars, lanes)
      for (const freezeAt of [1, Math.ceil(original.length / 2), original.length]) {
        const frozen = original.slice(0, freezeAt)
        const entered = [...cars.slice(1), 'late']
        const remaining = planRemaining(entered, lanes, frozen)
        expect(remaining.every(heat => !heat.lanes.some(row => row.carId === cars[0]))).toBe(true)
        checkAssignments([...frozen, ...remaining], entered, lanes)
      }
    }
  }
})

it('starts on operator action, advances each race independently, and requires a current late-entry preview', async () => {
  const store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools: true })
  try {
    initializeEvent(store, 'Pack meet')
    const trackId = addTrack(store, 'Gym', 4, [1, 3, 4])
    const racer = registerRacer(store, 'Rae', addDen(store, 'Bears'))
    const cars = ['Coupe', 'Truck', 'Wedge'].map(name => registerCar(store, racer, { name }))
    const races = ['Main', 'Open'].map(name => createRace(store, name, 'time', { trackId }))
    for (const car of cars.slice(0, 2)) { checkInCar(store, car); for (const race of races) enterCar(store, race, car) }
    for (const race of races) generateSchedule(store, race)
    expect(store.query(tables.heats.count().where({ status: 'scheduled' }))).toBe(6)
    expect(store.query(tables.heats.count().where({ status: 'active' }))).toBe(0)
    for (const race of races) startRace(store, race)
    const [main, open] = races as [string, string]
    const late = cars[2]!
    const preview = previewEntryChange(store, main, late, false, 42)
    expect(preview).toMatchObject({ frozenThrough: 1, changed: true })
    checkInCar(store, late, { number: 42 })
    const first = store.query(tables.heats.where({ raceId: main, status: 'active' }).first())!
    const finishId = crypto.randomUUID()
    const lanes = store.query(tables.lanes.where({ heatId: first.id })).map(({ lane }) => ({ lane, elapsedTicks: 30134 + lane, place: null }))
    recordRun(store, { id: finishId, heatId: first.id, actor: 'Judge', recordedAt: new Date().toISOString(), source: 'manual', kind: 'initial', previousId: null, lanes })
    expect(() => applyEntryChange(store, preview)).toThrow('Review the upcoming heats')
    expect(store.query(tables.entries.where({ raceId: main, carId: late }).first())).toBeUndefined()
    applyEntryChange(store, previewEntryChange(store, main, late, false))
    expect(store.query(tables.heats.where({ raceId: main, status: 'active' }).first())?.number).toBe(2)
    expect(store.query(tables.heats.where({ raceId: open, status: 'active' }).first())?.number).toBe(1)
    expect(store.query(tables.heats.where({ id: first.id }).first())?.resultId).toBe(finishId)
    expect(store.query(tables.lanes.where({ carId: late }))).toHaveLength(3)
    applyEntryChange(store, previewEntryChange(store, main, late, true))
    expect(store.query(tables.lanes.where({ carId: late }))).toHaveLength(0)
  } finally { await store.shutdownPromise() }
})

it('keeps two late entries that sync after a heat finished on the track laptop', async () => {
  const store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools: true })
  try {
    initializeEvent(store, 'Pack meet')
    const trackId = addTrack(store, 'Gym', 2, [1, 2])
    const racer = registerRacer(store, 'Rae', addDen(store, 'Bears'))
    const [a, b, late, later] = ['Coupe', 'Truck', 'Wedge', 'Rocket'].map(name => registerCar(store, racer, { name })) as [string, string, string, string]
    const race = createRace(store, 'Main', 'time', { trackId })
    for (const car of [a, b]) { checkInCar(store, car); enterCar(store, race, car) }
    checkInCar(store, late); checkInCar(store, later)
    generateSchedule(store, race)
    const generated = store.query(tables.raceSchedules.where({ raceId: race }).first())!.revision

    // The check-in table adds two cars against the generated schedule while the track laptop starts racing
    // and finishes heat 1. Sync then delivers the track's events first.
    store.commit(events.raceStarted({ raceId: race, revision: generated }))
    const first = store.query(tables.heats.where({ raceId: race, status: 'active' }).first())!
    const lanes = store.query(tables.lanes.where({ heatId: first.id })).map(({ lane }) => ({ lane, elapsedTicks: 30000 + lane, place: null }))
    recordRun(store, { id: crypto.randomUUID(), heatId: first.id, actor: 'Judge', recordedAt: new Date().toISOString(), source: 'manual', kind: 'initial', previousId: null, lanes })
    for (const carId of [late, later]) {
      store.commit(events.scheduleEntryChanged({ raceId: race, carId, withdrawn: false, previousRevision: generated, revision: crypto.randomUUID(), frozenThrough: 0 }))
    }
    expect(store.query(tables.entries.where({ raceId: race, withdrawn: false })).map(row => row.carId).sort()).toEqual([a, b, late, later].sort())
    expect(store.query(tables.heats.where({ id: first.id }).first())?.status).toBe('finished')
    for (const carId of [late, later]) expect(store.query(tables.lanes.where({ carId }))).toHaveLength(2)
    checkAssignments(
      store.query(tables.heats.where({ raceId: race }).orderBy('number', 'asc')).map(heat => ({
        number: heat.number, lanes: store.query(tables.lanes.where({ heatId: heat.id }).orderBy('lane', 'asc')).map(({ lane, carId }) => ({ lane, carId })),
      })), [a, b, late, later], [1, 2])
  } finally { await store.shutdownPromise() }
})

it('starts racing when the start request was made against an older schedule', async () => {
  const store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools: true })
  try {
    initializeEvent(store, 'Pack meet')
    const trackId = addTrack(store, 'Gym', 2, [1, 2])
    const racer = registerRacer(store, 'Rae', addDen(store, 'Bears'))
    const [a, b, late] = ['Coupe', 'Truck', 'Wedge'].map(name => registerCar(store, racer, { name })) as [string, string, string]
    const race = createRace(store, 'Main', 'time', { trackId })
    for (const car of [a, b]) { checkInCar(store, car); enterCar(store, race, car) }
    checkInCar(store, late)
    generateSchedule(store, race)
    const generated = store.query(tables.raceSchedules.where({ raceId: race }).first())!.revision
    applyEntryChange(store, previewEntryChange(store, race, late, false))
    store.commit(events.raceStarted({ raceId: race, revision: generated }))
    expect(store.query(tables.raceSchedules.where({ raceId: race }).first())?.started).toBe(true)
    expect(store.query(tables.heats.where({ raceId: race, status: 'active' }).first())?.number).toBe(1)
  } finally { await store.shutdownPromise() }
})

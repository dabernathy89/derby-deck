import { createStorePromise } from '@livestore/livestore'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { expect, it } from 'vitest'
import { addDen, addTrack, checkInCar, createRace, enterCar, generateSchedule, initializeEvent, raceStandings,
  recordRun, registerCar, registerRacer, schema, scoreResults, setRaceSettings, standingsData$, startRace, tables } from './index'

it('ranks by the lower scoring place and shows total points for the heats included by the method', () => {
  expect(scoreResults([1,1,1,1], 'place', 'average', 3, 4)).toMatchObject({ score: 1, points: 16 })
  expect(scoreResults([1,2,1,3], 'place', 'average', 3, 4)).toMatchObject({ score: 1.75, points: 13 })
  expect(scoreResults([1,2,1,3], 'place', 'drop-slowest', 3, 4)).toMatchObject({ score: 1.333, points: 11 })
  expect(scoreResults([1,2,1,3], 'place', 'fastest', 3, 4)).toMatchObject({ score: 1, points: 4 })
  expect(scoreResults([1], 'place', 'drop-slowest', 3, 4)).toMatchObject({ score: 1, points: 0 })
  expect(scoreResults([1], 'place', 'average', 3, 4)).toMatchObject({ score: 1, points: 4 })
  expect(scoreResults([2,2], 'place', 'average', 3, 4)).toMatchObject({ score: 2, points: 6 })
})

it('counts the timer DNF time and rounds the resulting score only at the configured precision', () => {
  const heats = [99990,32260,32190,32130]
  expect(scoreResults(heats, 'time', 'average', 3, 4).displayScore).toBe('4.914')
  expect(scoreResults(heats, 'time', 'average', 4, 4).displayScore).toBe('4.9143')
  expect(scoreResults(heats, 'time', 'fastest', 4, 4).displayScore).toBe('3.2130')
  expect(scoreResults(heats, 'time', 'drop-slowest', 4, 4).displayScore).toBe('3.2193')
  expect(scoreResults([], 'time', 'average', 3, 2).score).toBeNull()
})

it('updates provisional overall and den standings, compares shared places at display precision, and recalculates settings', async () => {
  const store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools:true })
  try {
    initializeEvent(store, 'Pack meet')
    const trackId = addTrack(store, 'Track', 2, [1,2])
    const race = createRace(store, 'Main', 'time', { trackId })
    const bears = addDen(store, 'Bears'), wolves = addDen(store, 'Wolves')
    const entrants = [['Finn Zane', wolves], ['Ava Bell', bears], ['Kit King', bears]] as const
    const cars: string[] = entrants.map(([name, den]) => {
      const id = registerCar(store, registerRacer(store, name, den), { name: name + ' car' })
      checkInCar(store, id)
      enterCar(store, race, id)
      return id
    })
    generateSchedule(store, race)
    startRace(store, race)
    const read = (denId?: string) => raceStandings(store.query(standingsData$), race, denId)
    expect(read()).toMatchObject({ totalHeats: 3, finishedHeats: 0, provisional: true })
    for (let i = 0; i < 3; i++) {
      const heat = store.query(tables.heats.where({ raceId: race, status: 'active' }).first())!
      const elapsed = [30251,30254,31000]
      const lanes = store.query(tables.lanes.where({ heatId: heat.id })).map(row => ({ lane: row.lane, elapsedTicks: elapsed[cars.indexOf(row.carId)]!, place: null }))
      recordRun(store, { id: crypto.randomUUID(), heatId: heat.id, actor: 'Operator', recordedAt: new Date().toISOString(), source: 'timer', kind: 'initial', previousId: null, lanes })
      if (!i) expect(read().rows.filter(row => row.place !== null)).toHaveLength(2)
    }
    expect(read()).toMatchObject({ provisional: false, rows: [
      { racerName: 'Ava Bell', place: 1, tied: true }, { racerName: 'Finn Zane', place: 1, tied: true }, { place: 3, tied: false },
    ] })
    expect(read(bears).rows).toMatchObject([{ place: 1, overallPlace: 1, tied: false }, { place: 2, overallPlace: 3 }])
    setRaceSettings(store, race, { precision: 4 })
    expect(read().rows).toMatchObject([{ racerName: 'Finn Zane', place: 1 }, { racerName: 'Ava Bell', place: 2 }, { place: 3 }])
  } finally { await store.shutdownPromise() }
})

import { createStorePromise } from '@livestore/livestore'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  addDen, addPack, addTrack, createRace, checkInCar, enterCar, events, importRoster, initializeEvent,
  isDerbyEvent, nextCarNumber, previewRoster, registerCar, registerRacer, schema, setRaceSettings, startHeat, tables, updateCar, updateTrack,
  withdrawCar, type DerbyStore,
} from './index'

let store: DerbyStore
beforeEach(async () => {
  store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools: true })
  initializeEvent(store, 'District meet', 'district')
})
afterEach(async () => { await store.shutdownPromise() })

it('registers two cars before numbering either, then enters one physical car in two races', () => {
  expect(store.query(tables.events.first())?.kind).toBe('district')
  expect(store.query(tables.racers.count())).toBe(0)
  const pack = addPack(store, 'Pack 20')
  expect(() => addDen(store, 'Wolves')).toThrow('pack')
  const den = addDen(store, 'Wolves', pack)
  const racer = registerRacer(store, 'River', den)
  const blue = registerCar(store, racer, { name: 'Blue' })
  const red = registerCar(store, racer, { name: 'Red' })
  const trackId = addTrack(store, 'Gym', 4, [1, 2, 3, 4])
  updateTrack(store, trackId, 'Gym', 4, [4, 1, 3])
  expect(store.query(tables.tracks.first())?.activeLanes).toEqual([1, 3, 4])
  const main = createRace(store, 'Main', 'time', { trackId, precision: 4, denOverrides: { [den]: 2 } })
  const open = createRace(store, 'Open', 'place', { scoring: 'drop-slowest' })
  setRaceSettings(store, open, { overallAwards: 4, multipleAwards: false })
  expect(store.query(tables.races.where({ id: open }).first())).toMatchObject({ scoring: 'drop-slowest', overallAwards: 4, multipleAwards: false })
  expect(store.query(tables.cars.select('number'))).toEqual([null, null])
  expect(() => enterCar(store, main, blue)).toThrow('Check in')
  expect(checkInCar(store, blue, { weightOz: 5.01 })).toBe(1)
  expect(() => checkInCar(store, red, { number: 1 })).toThrow('Blue (River)')
  expect(checkInCar(store, red, { number: 9 })).toBe(9)
  expect(nextCarNumber(store)).toBe(2)
  updateCar(store, blue, { name: 'Blue coupe', description: 'Yellow wheels' })
  enterCar(store, main, blue)
  enterCar(store, open, blue)
  enterCar(store, open, red)
  enterCar(store, main, blue)
  expect(store.query(tables.entries.count())).toBe(3)
  withdrawCar(store, main, blue)
  expect(store.query(tables.entries.where({ carId: blue, withdrawn: false }))).toMatchObject([{ raceId: open }])
  enterCar(store, main, blue)
  expect(store.query(tables.entries.count().where({ withdrawn: false }))).toBe(3)
  setRaceSettings(store, main, { name: 'Finals', mode: 'place' })
  startHeat(store, main, [blue])
  expect(() => setRaceSettings(store, main, { mode: 'time' })).toThrow('result format')
  expect(() => updateTrack(store, trackId, 'Gym', 4, [2, 3])).toThrow('scheduled heats')
  expect(store.query(tables.races.where({ id: main }).first())).toMatchObject({ name: 'Finals', mode: 'place' })
})

it('previews and merges corrected district lists, preserves station check-in details and distinguishes source identities by pack', () => {
  const first = { pack: 'Pack A', den: 'Wolves', racer: 'Taylor Reed', car: 'Star', racerKey: '12', carKey: '1' }
  const other = { ...first, pack: 'Pack B' }
  expect(previewRoster(store, [first, first, other]).map(r => r.status)).toEqual(['added', 'unchanged', 'added'])
  expect(store.query(tables.packs.count())).toBe(0)
  importRoster(store, [first, first, other])
  const carId = store.query(tables.cars.first())!.id
  const photo = 'data:image/jpeg;base64,Y2Fy'
  checkInCar(store, carId, { photo, weightOz: 4.98 })
  const edit = { ...first, racer: 'Taylor Reid', car: 'Star car', den: 'Bears', description: 'White stripe' }
  expect(previewRoster(store, [edit, other])).toMatchObject([{ status: 'changed', changes: ['Racer', 'Den', 'Car', 'Description'] }, { status: 'unchanged' }])
  importRoster(store, [edit, other])
  expect(store.query(tables.cars.where({ id: carId }).first())).toMatchObject({ name: 'Star car', photo, number: 1, weightOz: 4.98 })
  expect(store.query(tables.racers.count())).toBe(2)
  expect(store.query(tables.cars.count())).toBe(2)
  expect(previewRoster(store, [edit])[0]?.status).toBe('unchanged')
  expect(() => importRoster(store, [first, { ...other, den: '' }])).toThrow('row 2')
  expect(store.query(tables.racers.where({ name: 'Taylor Reid' }).count())).toBe(1)
})

it('rejects invalid payloads and leaves a competing check-in expected on rebase', () => {
  const pack = addPack(store, 'Pack 4')
  const racer = registerRacer(store, 'Rae', addDen(store, 'Bears', pack))
  const first = registerCar(store, racer, { name: 'First' })
  const second = registerCar(store, racer, { name: 'Second' })
  checkInCar(store, first)
  const race = createRace(store, 'Main', 'time')
  const photo = 'data:image/jpeg;base64,Y2Fy'
  store.commit(events.carCheckedIn({ id: second, number: 1, weightOz: 4.97, photo }),
    events.entryChanged({ raceId: race, carId: second, withdrawn: false }))
  expect(store.query(tables.cars.where({ id: second }).first())).toMatchObject({ number:null, weightOz:4.97, photo })
  expect(store.query(tables.checkInConflicts.where({ carId:second }).first())).toMatchObject({ requestedNumber:1, holderCarId:first, pendingRaceIds:[race] })
  expect(store.query(tables.entries.where({ raceId:race, carId:second }).first())).toBeUndefined()
  checkInCar(store, second, { number:2 })
  enterCar(store, race, second)
  expect(store.query(tables.checkInConflicts.count())).toBe(0)
  expect(store.query(tables.cars.where({ id:first }).first())?.number).toBe(1)
  expect(store.query(tables.cars.where({ id:second }).first())).toMatchObject({ number:2, weightOz:4.97, photo })
  expect(isDerbyEvent('v1.TrackConfigured', { id: 't', name: 'Track', laneCount: 3, activeLanes: [1, 4] })).toBe(false)
  expect(isDerbyEvent('v1.CarCheckedIn', { id: second, number: 1, photo: 'https://unrelated.example/test.png' })).toBe(false)
})

it('merges a pack and den two laptops added under the same names and keeps both racers', () => {
  // Each laptop added "Pack 20" and "Wolves" offline; the sync service then delivers both sets of events.
  store.commit(
    events.packAdded({ id: 'pack-a', name: 'Pack 20' }), events.denAdded({ id: 'den-a', name: 'Wolves', packId: 'pack-a' }),
    events.racerRegistered({ id: 'racer-a', name: 'River', denId: 'den-a' }),
    events.packAdded({ id: 'pack-b', name: 'pack 20 ' }), events.denAdded({ id: 'den-b', name: 'wolves', packId: 'pack-b' }),
    events.racerRegistered({ id: 'racer-b', name: 'Sky', denId: 'den-b' }),
  )
  expect(store.query(tables.packs).map(row => row.id)).toEqual(['pack-a'])
  expect(store.query(tables.dens).map(row => row.id)).toEqual(['den-a'])
  expect(store.query(tables.racers).map(row => [row.name, row.denId])).toEqual([['River', 'den-a'], ['Sky', 'den-a']])
  const red = registerCar(store, 'racer-b', { name: 'Red' })
  expect(store.query(tables.cars.where({ id: red }).first())?.racerId).toBe('racer-b')
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { createStorePromise } from '@livestore/livestore'
import {
  addCar, correctFinish, events, initializeRehearsal, isDerbyEvent, recordFinish, schema, startHeat, tables,
  type DerbyStore, type Finish,
} from './index'

describe('race event projections', () => {
  let store: DerbyStore
  beforeEach(async () => {
    store = await createStorePromise({ storeId: crypto.randomUUID(), schema, adapter: makeInMemoryAdapter(), disableDevtools: true })
    initializeRehearsal(store, 'Pack rehearsal')
  })
  afterEach(async () => { if (store) await store.shutdownPromise() })
  const finish: Finish = {
    id: 'timer-abc-15', heatId: 'main-1', source: 'timer',
    lanes: [{ lane: 1, elapsedMs: 3120, place: null }, { lane: 2, elapsedMs: 3051, place: null }],
  }

  it('keeps one event roster, one number per car and independent active heats', () => {
    expect(store.query(tables.entries.where({ carId: 'car-12' }))).toHaveLength(2)
    expect(store.query(tables.cars.where({ racerId: 'lee' }))).toHaveLength(2)
    expect(store.query(tables.heats.where({ status: 'active' }))).toHaveLength(2)
    expect(() => addCar(store, 'robin', 12, 'Another car')).toThrow('already in use')
    store.commit(events.carAdded({ id: 'collision', name: 'Another car', racerId: 'robin', number: 12 }))
    expect(store.query(tables.cars.where({ number: 12 }))).toHaveLength(1)
    expect(() => startHeat(store, 'main', ['car-12'])).toThrow('active heat')
    recordFinish(store, finish)
    expect(store.query(tables.heats.where({ status: 'active' }))).toMatchObject([{ raceId: 'outlaw' }])
    expect(() => startHeat(store, 'main', ['car-28'])).toThrow('entered in this race')
    startHeat(store, 'main', ['car-12'])
    expect(store.query(tables.heats.where({ raceId: 'main', status: 'active' }))).toMatchObject([{ number: 2 }])
  })

  it('deduplicates repeated service receipts and later replayed events', () => {
    recordFinish(store, finish)
    recordFinish(store, finish)
    store.commit(events.finishRecorded(finish))
    expect(store.query(tables.finishes.count())).toBe(1)
    expect(store.query(tables.lanes.where({ heatId: 'main-1' }).orderBy('lane', 'asc'))).toMatchObject([
      { lane: 1, elapsedMs: 3120, place: 2 }, { lane: 2, elapsedMs: 3051, place: 1 },
    ])
  })

  it('rejects incomplete and wrong-mode results and accepts manual finish order', () => {
    expect(() => recordFinish(store, { ...finish, lanes: finish.lanes.slice(0, 1) })).toThrow('each occupied lane')
    expect(() => recordFinish(store, { ...finish, heatId: 'outlaw-1' })).toThrow('finish place')
    const places = {
      ...finish, heatId: 'outlaw-1', source: 'manual' as const,
      lanes: [{ lane: 1, elapsedMs: null, place: 2 }, { lane: 2, elapsedMs: null, place: 1 }],
    }
    expect(() => recordFinish(store, { ...places, heatId: 'main-1' })).toThrow('elapsed time')
    recordFinish(store, places)
    expect(store.query(tables.finishes.where({ id: places.id }).first())?.lanes).toEqual(places.lanes)
  })

  it('retains the first result and ignores a stale correction after replay', () => {
    recordFinish(store, finish)
    const corrected = {
      ...finish, id: 'correction-1', source: 'manual' as const,
      lanes: [{ lane: 1, elapsedMs: 3051, place: null }, finish.lanes[1]!],
    }
    correctFinish(store, corrected)
    store.commit(events.finishCorrected({ ...finish, id: 'stale', supersedesId: finish.id }))
    expect(store.query(tables.finishes.count())).toBe(2)
    expect(store.query(tables.finishes.where({ id: finish.id }).first())?.lanes[0]?.elapsedMs).toBe(3120)
    expect(store.query(tables.finishes.where({ id: corrected.id }).first())?.supersedesId).toBe(finish.id)
    expect(store.query(tables.lanes.where({ heatId: 'main-1' })).map(lane => lane.place)).toEqual([1, 1])
  })
})

it('accepts only known, schema-valid synchronized events', () => {
  expect(isDerbyEvent('v1.EventCreated', { id: 'one', name: 'Pack' })).toBe(true)
  expect(isDerbyEvent('v1.EventCreated', { id: '', name: 'Pack' })).toBe(false)
  expect(isDerbyEvent('v1.EventCreated', { id: 'one', name: '  ' })).toBe(false)
  expect(isDerbyEvent('v1.RaceCreated', { id: 'main', name: 'Main', mode: 'bad' })).toBe(false)
  expect(isDerbyEvent('v1.Unknown', {})).toBe(false)
})

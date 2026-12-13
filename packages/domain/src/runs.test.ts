import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeInMemoryAdapter } from '@livestore/adapter-web'
import { createStorePromise } from '@livestore/livestore'
import {
  chooseRun, events, initializeRehearsal, isDerbyEvent, recordRun, schema, tables, type DerbyStore, type Run,
} from './index'
import { runLanesProblem } from './run-projection'

let store: DerbyStore
const initial: Run = {
  id: 'track-1/attempt-5', heatId: 'main-1', source: 'timer', actor: 'Chris', kind: 'initial', previousId: null,
  recordedAt: '2026-12-08T18:40:00.000Z',
  lanes: [{ lane: 1, elapsedTicks: 31021, place: null }, { lane: 2, elapsedTicks: 31020, place: null }],
}

beforeEach(async () => {
  store = await createStorePromise({storeId:crypto.randomUUID(), schema, adapter:makeInMemoryAdapter(), disableDevtools:true})
  initializeRehearsal(store, 'Meet')
})
afterEach(async () => { await store.shutdownPromise() })

it('records a complete four-decimal result and counts one delivery per physical receipt', () => {
  expect(() => recordRun(store, {...initial, lanes:initial.lanes.slice(0,1)})).toThrow('each occupied lane')
  recordRun(store, initial)
  recordRun(store, initial)
  expect(store.query(tables.runs.count())).toBe(1)
  expect(store.query(tables.lanes.where({heatId:initial.heatId}).orderBy('lane','asc'))).toMatchObject([
    {elapsedTicks:31021, elapsedMs:3102, place:2}, {elapsedTicks:31020, elapsedMs:3102, place:1},
  ])
  expect(() => recordRun(store, {...initial, heatId:'outlaw-1'})).toThrow('another heat')
  expect(isDerbyEvent('v2.RunRecorded',{...initial, recordedAt:'2026-02-29T19:00:00.000Z'})).toBe(false)
})

it('retains different offline finishes, allows an operator to choose, and reopens a conflict for an unseen finish', () => {
  recordRun(store, initial)
  const manual: Run = {...initial, id:'offline-1', source:'manual', actor:'Lee',
    lanes:[{lane:1,elapsedTicks:31050,place:null},{lane:2,elapsedTicks:31111,place:null}]}
  store.commit(events.runRecorded(manual)) // LiveStore rebases Lee's independently saved initial result.
  expect(store.query(tables.heats.where({id:initial.heatId}).first())).toMatchObject({conflicted:true,resultId:initial.id})
  expect(store.query(tables.runs.count())).toBe(2)
  chooseRun(store, initial.heatId, manual.id, 'Coordinator', initial.id)
  expect(store.query(tables.heats.where({id:initial.heatId}).first())).toMatchObject({conflicted:false,resultId:manual.id})
  expect(store.query(tables.runChoices.first())).toMatchObject({actor:'Coordinator',resultId:manual.id})
  store.commit(events.runRecorded({...initial,id:'late-receipt'}))
  expect(store.query(tables.heats.where({id:initial.heatId}).first())?.conflicted).toBe(true)
  expect(store.query(tables.lanes.where({heatId:initial.heatId,lane:1}).first())?.elapsedTicks).toBe(31050)
})

it('keeps equivalent independent readings, corrections and reruns with their recording metadata', () => {
  recordRun(store, initial)
  store.commit(events.runRecorded({...initial,id:'same-values',source:'manual',lanes:[...initial.lanes].reverse()}))
  expect(store.query(tables.heats.where({id:initial.heatId}).first())?.conflicted).toBe(false)
  const correction: Run = {...initial,id:'edit-1',kind:'correction',source:'manual',actor:'Morgan',previousId:initial.id,
    lanes:[{lane:1,elapsedTicks:30999,place:null},{lane:2,elapsedTicks:31010,place:null}]}
  recordRun(store, correction)
  expect(() => recordRun(store,{...correction,id:'stale-edit'})).toThrow('changed')
  const second: Run = {...initial,id:'new-attempt',kind:'rerun',previousId:correction.id}
  recordRun(store, second)
  chooseRun(store, initial.heatId, correction.id, 'Morgan', second.id)
  expect(store.query(tables.runs.count())).toBe(4)
  expect(store.query(tables.runs.where({id:correction.id}).first())).toMatchObject({
    kind:'correction', previousId:initial.id, actor:'Morgan', recordedAt:correction.recordedAt,
  })
  expect(store.query(tables.heats.where({id:'outlaw-1'}).first())?.status).toBe('active')
})

it('preserves the supplied did-not-finish time and migrates a historical millisecond result into ticks', () => {
  store.commit(events.finishRecorded({id:'old',heatId:initial.heatId,source:'timer',
    lanes:[{lane:1,elapsedMs:3120,place:null},{lane:2,elapsedMs:3100,place:null}]}))
  expect(store.query(tables.runs.where({id:'old'}).first())).toMatchObject({actor:null,recordedAt:null,
    lanes:[{elapsedTicks:31200},{elapsedTicks:31000}]})
  recordRun(store,{...initial,id:'dnf',kind:'correction',source:'manual',previousId:'old',
    lanes:[{lane:1,elapsedTicks:99990,place:null,dnf:true},initial.lanes[1]!]})
  expect(store.query(tables.lanes.where({heatId:'main-1',lane:1}).first())).toMatchObject({elapsedTicks:99990,place:2,dnf:true})
})

it('accepts dead heats in place races, with the next car skipping ahead', () => {
  const places = (...values: (number | 'dnf')[]) => values.map((value, index) =>
    value === 'dnf' ? { lane: index + 1, elapsedTicks: null, place: null, dnf: true } : { lane: index + 1, elapsedTicks: null, place: value })
  const lanes = [1, 2, 3, 4]
  for (const ok of [places(1, 2, 3, 4), places(1, 1, 3, 4), places(2, 1, 2, 4), places(1, 1, 1, 1), places(1, 1, 'dnf', 'dnf')]) {
    expect(runLanesProblem('place', lanes, ok)).toBeUndefined()
  }
  for (const bad of [places(1, 1, 2, 3), places(2, 2, 3, 4), places(1, 2, 3, 5), places(1, 2, 'dnf', 4), places(0, 1, 2, 3)]) {
    expect(runLanesProblem('place', lanes, bad)).toContain('Cars that tie share a place')
  }
})

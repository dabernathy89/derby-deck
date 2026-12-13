import { expect, it } from 'vitest'
import { createSimulatedTimer, type TimingResult } from './index'

it('emits one local result per command and reports connection changes', () => {
  const timer = createSimulatedTimer()
  const results: TimingResult[] = []
  const statuses: string[] = []
  const unsubscribe = timer.onResult(result => results.push(result))
  timer.onStatus(status => statuses.push(status))
  const heat = { heatId: 'heat-a', lanes: [1, 3], mode: 'time' as const }
  timer.run(heat)
  timer.disconnect()
  expect(() => timer.run(heat)).toThrow('Connect the timer')
  timer.connect()
  timer.run({ ...heat, mode: 'place' })
  unsubscribe()
  timer.run(heat)
  expect(statuses).toEqual(['disconnected', 'connected'])
  expect(results).toHaveLength(2)
  expect(new Set(results.map(result => result.id)).size).toBe(2)
  expect(results[0]?.lanes.map(result => result.lane)).toEqual([1, 3])
  expect(results[0]?.lanes.every(result => result.elapsedMs! > 0)).toBe(true)
  expect(results[1]?.lanes.map(result => result.elapsedMs)).toEqual([null, null])
  expect(results[1]?.lanes.map(result => result.place).sort()).toEqual([1, 2])
})

import { decodeTrackReceipt, simulateTrack } from './track'
it('accepts one whole serial reading for the armed heat and preserves its attempt ID and fourth decimal', () => {
  const arm = {action:'arm',heatId:'main-3',mode:'time',lanes:[1,3]} as const
  const line = JSON.stringify({id:'gym:114',heatId:'main-3',lanes:[{lane:1,elapsedTicks:31234},{lane:3,elapsedTicks:99990}]})
  expect(decodeTrackReceipt(line,arm)).toEqual(decodeTrackReceipt(line,arm))
  expect(decodeTrackReceipt(line,arm).lanes[0]?.elapsedTicks).toBe(31234)
  expect(()=>decodeTrackReceipt(line,{...arm,heatId:'main-4'})).toThrow('identify this heat')
  expect(()=>decodeTrackReceipt(line,{...arm,lanes:[1,2,3]})).toThrow('every occupied lane')
  expect(simulateTrack(arm,1).lanes).toEqual(simulateTrack(arm,1).lanes)
})

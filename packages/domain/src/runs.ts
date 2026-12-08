import { Schema } from '@livestore/livestore'
import type { DerbyStore } from './index'
import { events, tables } from './schema'
import { runLanesProblem } from './run-projection'
import type { Run } from './run-schema'
export type { Run, RunLane } from './run-schema'

export function recordRun(store: DerbyStore, run: Run) {
  const existing = store.query(tables.runs.where({id:run.id}).first())
  if (existing) {
    if (existing.heatId !== run.heatId) throw new Error('This reading belongs to another heat.')
    return false
  }
  if (!Schema.is(events.runRecorded.schema)(run)) throw new Error('Check the lane results, operator and recording time.')
  const heat = store.query(tables.heats.where({id:run.heatId}).first())
  if (!heat || heat.status === 'scheduled') throw new Error('Start the heat before recording its result.')
  if (run.source === 'manual') {
    if (heat.conflicted) throw new Error('Choose which result counts before recording another run.')
    if (heat.resultId !== run.previousId) throw new Error('This result changed. Review the current result before saving.')
  }
  if (run.previousId && store.query(tables.runs.where({id:run.previousId}).first())?.heatId !== heat.id) {
    throw new Error('The previous run belongs to a different heat.')
  }
  const race = store.query(tables.races.where({id:heat.raceId}).first({behaviour:'error'}))
  const occupied = store.query(tables.lanes.where({heatId:heat.id})).map(row => row.lane)
  const problem = runLanesProblem(race.mode, occupied, run.lanes)
  if (problem) throw new Error(problem)
  store.commit(events.runRecorded(run))
  return true
}

export function chooseRun(store: DerbyStore, heatId: string, resultId: string, actor: string, expectedResultId: string) {
  const heat = store.query(tables.heats.where({id:heatId}).first())
  if (!heat || heat.resultId !== expectedResultId) throw new Error('The result changed. Review the current runs before choosing.')
  const runs = store.query(tables.runs.where({heatId}))
  if (!runs.some(run => run.id === resultId)) throw new Error('Choose a recorded result for this heat.')
  const choice = { id:crypto.randomUUID(), heatId, resultId, expectedId:expectedResultId,
    seen:runs.map(run => run.id), actor, recordedAt:new Date().toISOString() }
  if (!Schema.is(events.runChosen.schema)(choice)) throw new Error('Enter the name of the operator choosing this result.')
  store.commit(events.runChosen(choice))
}

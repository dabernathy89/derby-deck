import type { MaterializerContextQuery } from '@livestore/livestore'
import type { ResultMode } from '@derby-deck/timing'
import { tables } from './schema'
import { advanceAfterFinish } from './schedule-projection'
import { runEvents, runTables, type RunLane } from './run-schema'

type ProjectedRun = typeof runTables.runs.Type

export function runLanesProblem(mode: ResultMode, occupied: readonly number[], lanes: readonly RunLane[]) {
  const laneIds = new Set(lanes.map(row => row.lane))
  if (occupied.length !== lanes.length || laneIds.size !== occupied.length || occupied.some(lane => !laneIds.has(lane))) {
    return 'Enter one result for each occupied lane.'
  }
  if (mode === 'time') {
    if (lanes.some(row => !Number.isSafeInteger(row.elapsedTicks) || row.elapsedTicks! <= 0)) {
      return 'Enter a positive time, including the timer’s did-not-finish time for a car that did not finish.'
    }
    return
  }
  const finishers = lanes.filter(row => !row.dnf)
  // Cars in a dead heat share a place and the next car skips ahead, as in 1, 1, 3.
  if (finishers.some(row => !Number.isInteger(row.place) ||
      row.place !== 1 + finishers.filter(other => other.place! < row.place!).length)) {
    return 'Enter a finish place for each car that finished. Cars that tie share a place, and the next car skips ahead, as in 1, 1, 3.'
  }
}

function normalizedLanes(mode: ResultMode, lanes: readonly RunLane[]) {
  const ranked = [...lanes].sort((a,b) => a.lane - b.lane)
  const didFinish = ranked.filter(row => !row.dnf).length
  return ranked.map(row => ({
    lane: row.lane, elapsedTicks: row.elapsedTicks, dnf: !!row.dnf,
    place: mode === 'time' ? 1 + ranked.filter(other => other.elapsedTicks! < row.elapsedTicks!).length :
      row.dnf ? didFinish + 1 : row.place,
  }))
}

function applyLanes(run: ProjectedRun) {
  return run.lanes.map(row => tables.lanes.update({
    elapsedTicks: row.elapsedTicks, dnf: !!row.dnf, place: row.place,
    // Older three-decimal consumers continue reading the rounded millisecond projection.
    elapsedMs: row.elapsedTicks === null ? null : Math.round(row.elapsedTicks / 10),
  }).where({heatId:run.heatId, lane:row.lane}))
}

export function projectRun(query: MaterializerContextQuery, run: ProjectedRun) {
  if (query(tables.runs.where({id:run.id}).first())) return []
  const heat = query(tables.heats.where({id:run.heatId}).first())
  if (!heat || heat.status === 'scheduled') return []
  const race = query(tables.races.where({id:heat.raceId}).first())
  const occupied = query(tables.lanes.where({heatId:heat.id})).map(row => row.lane)
  if (!race || runLanesProblem(race.mode, occupied, run.lanes)) return []
  if (run.previousId && query(tables.runs.where({id:run.previousId}).first())?.heatId !== heat.id) return []
  const candidate = { ...run, lanes: normalizedLanes(race.mode, run.lanes) }
  const insert = tables.runs.insert(candidate)
  if (heat.resultId !== run.previousId || heat.conflicted) {
    const accepted = heat.resultId && query(tables.runs.where({id:heat.resultId}).first())
    const differs = !accepted || candidate.lanes.some((row, index) => {
      const other = accepted.lanes[index]
      return !other || row.lane !== other.lane || row.elapsedTicks !== other.elapsedTicks ||
        row.place !== other.place || row.dnf !== !!other.dnf
    })
    return differs ? [insert, tables.heats.update({conflicted:true}).where({id:heat.id})] : [insert]
  }
  return [insert, ...applyLanes(candidate), tables.heats.update({status:'finished',resultId:run.id}).where({id:heat.id}),
    ...advanceAfterFinish(query, heat.id)]
}

export function projectChoice(query: MaterializerContextQuery, decision: typeof runEvents.runChosen.schema.Type) {
  const { seen, ...choice } = decision
  const heat = query(tables.heats.where({id:choice.heatId}).first())
  if (!heat || heat.resultId !== choice.expectedId || query(tables.runChoices.where({id:choice.id}).first())) return []
  const runs = query(tables.runs.where({heatId:choice.heatId}))
  const observed = new Set(seen)
  if (runs.length !== observed.size || runs.some(run => !observed.has(run.id))) return []
  const chosen = runs.find(run => run.id === choice.resultId)
  if (!chosen) return []
  return [tables.runChoices.insert(choice), tables.heats.update({resultId:choice.resultId,conflicted:false}).where({id:choice.heatId}),
    ...applyLanes(chosen)]
}

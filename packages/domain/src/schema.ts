import {
  Events, Schema, State, makeSchema,
  type MaterializerContextQuery,
} from '@livestore/livestore'
import type { LaneResult, ResultMode } from '@derby-deck/timing'

const sql = State.SQLite
const id = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256))
const name = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(120))
const positiveInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
const mode = Schema.Literals(['time', 'place'])
const source = Schema.Literals(['manual', 'timer'])
const laneResult = Schema.Struct({
  lane: positiveInt, elapsedMs: Schema.NullOr(positiveInt), place: Schema.NullOr(positiveInt),
})
const results = Schema.Array(laneResult).check(Schema.isMinLength(1), Schema.isMaxLength(64))
const finishFields = { id, heatId: id, source, lanes: results }

export const events = {
  eventCreated: Events.synced({ name: 'v1.EventCreated', schema: Schema.Struct({ id, name }) }),
  racerAdded: Events.synced({ name: 'v1.RacerAdded', schema: Schema.Struct({ id, name }) }),
  carAdded: Events.synced({ name: 'v1.CarAdded', schema: Schema.Struct({ id, name, racerId: id, number: positiveInt }) }),
  raceCreated: Events.synced({ name: 'v1.RaceCreated', schema: Schema.Struct({ id, name, mode }) }),
  carEntered: Events.synced({ name: 'v1.CarEntered', schema: Schema.Struct({ raceId: id, carId: id }) }),
  heatStarted: Events.synced({ name: 'v1.HeatStarted', schema: Schema.Struct({
    id, raceId: id, carIds: Schema.Array(id).check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  }) }),
  finishRecorded: Events.synced({ name: 'v1.FinishRecorded', schema: Schema.Struct(finishFields) }),
  finishCorrected: Events.synced({ name: 'v1.FinishCorrected', schema: Schema.Struct({
    ...finishFields, supersedesId: id,
  }) }),
} as const

const pk = () => sql.text({ primaryKey: true })
export const tables = {
  events: sql.table({ name: 'derby_events', columns: { id: pk(), name: sql.text() } }),
  racers: sql.table({ name: 'racers', columns: { id: pk(), name: sql.text() } }),
  cars: sql.table({ name: 'cars', columns: {
    id: pk(), racerId: sql.text(), name: sql.text(), number: sql.integer(),
  }, indexes: [{ name: 'car_number', columns: ['number'], isUnique: true }] }),
  races: sql.table({ name: 'races', columns: { id: pk(), name: sql.text(), mode: sql.text({ schema: mode }) } }),
  entries: sql.table({ name: 'entries', columns: {
    raceId: sql.text({ primaryKey: true }), carId: sql.text({ primaryKey: true }),
  } }),
  heats: sql.table({ name: 'heats', columns: {
    id: pk(), raceId: sql.text(), number: sql.integer(),
    status: sql.text({ schema: Schema.Literals(['active', 'finished']) }), resultId: sql.text({ nullable: true }),
  } }),
  lanes: sql.table({ name: 'lanes', columns: {
    heatId: sql.text({ primaryKey: true }), lane: sql.integer({ primaryKey: true }), carId: sql.text(),
    elapsedMs: sql.integer({ nullable: true }), place: sql.integer({ nullable: true }),
  } }),
  finishes: sql.table({ name: 'finishes', columns: {
    id: pk(), heatId: sql.text(), source: sql.text({ schema: source }), lanes: sql.json({ schema: results }),
    supersedesId: sql.text({ nullable: true }),
  } }),
}
export type Finish = typeof events.finishRecorded.schema.Type

/** Validated at both the command boundary and replay so conflicts never corrupt the projection. */
export function heatProblem(query: MaterializerContextQuery, raceId: string, carIds: readonly string[]) {
  const race = query(tables.races.where({ id: raceId }).first())
  if (!race) return 'Choose a race.'
  if (query(tables.heats.where({ raceId, status: 'active' }).first())) return 'Finish the active heat first.'
  if (!carIds.length || carIds.length > 64 || new Set(carIds).size !== carIds.length) {
    return 'Choose a different car for each occupied lane.'
  }
  const entered = new Set(query(tables.entries.where({ raceId })).map(entry => entry.carId))
  if (carIds.some(carId => !entered.has(carId))) return 'Each car must be entered in this race.'
}

export function resultProblem(mode: ResultMode, occupied: readonly number[], lanes: readonly LaneResult[]) {
  const laneNumbers = new Set(lanes.map(row => row.lane))
  if (lanes.length !== occupied.length || laneNumbers.size !== lanes.length ||
      occupied.some(lane => !laneNumbers.has(lane))) return 'Enter one result for each occupied lane.'
  if (mode === 'time') {
    if (lanes.some(row => !Number.isSafeInteger(row.elapsedMs) || row.elapsedMs! < 1)) {
      return 'Enter a positive elapsed time for each occupied lane.'
    }
  } else {
    const places = new Set(lanes.map(row => row.place))
    if (places.size !== lanes.length || lanes.some(row =>
      !Number.isSafeInteger(row.place) || row.place! < 1 || row.place! > lanes.length)) {
      return 'Assign each occupied lane a different finish place.'
    }
  }
}

function projectFinish(
  query: MaterializerContextQuery, finish: Finish, supersedesId: string | null,
) {
  // Hardware can redeliver a result with a new LiveStore event sequence number.
  if (query(tables.finishes.where({ id: finish.id }).first())) return []
  const heat = query(tables.heats.where({ id: finish.heatId }).first())
  if (!heat || heat.resultId !== supersedesId) return []
  const race = query(tables.races.where({ id: heat.raceId }).first())
  const occupied = query(tables.lanes.where({ heatId: heat.id })).map(row => row.lane)
  if (!race || resultProblem(race.mode, occupied, finish.lanes)) return []
  const lanes = finish.lanes.map(row => ({
    lane: row.lane,
    elapsedMs: race.mode === 'time' ? row.elapsedMs : null,
    place: race.mode === 'place' ? row.place :
      1 + finish.lanes.filter(other => other.elapsedMs! < row.elapsedMs!).length,
  }))
  return [
    tables.finishes.insert({ ...finish, lanes, supersedesId }),
    tables.heats.update({ status: 'finished', resultId: finish.id }).where({ id: heat.id }),
    ...lanes.map(({ lane, ...result }) => tables.lanes.update(result).where({ heatId: heat.id, lane })),
  ]
}

const materializers = sql.materializers(events, {
  'v1.EventCreated': (event, { query }) =>
    query(tables.events.first()) ? [] : tables.events.insert(event),
  'v1.RacerAdded': (racer, { query }) => query(tables.events.first())
    ? tables.racers.insert(racer).onConflict('id', 'ignore') : [],
  'v1.RaceCreated': (race, { query }) => query(tables.events.first())
    ? tables.races.insert(race).onConflict('id', 'ignore') : [],
  'v1.CarAdded': (car, { query }) => {
    if (!query(tables.racers.where({ id: car.racerId }).first()) ||
        query(tables.cars.where({ number: car.number }).first())) return []
    return tables.cars.insert(car).onConflict('id', 'ignore')
  },
  'v1.CarEntered': (entry, { query }) => {
    if (!query(tables.races.where({ id: entry.raceId }).first()) ||
        !query(tables.cars.where({ id: entry.carId }).first())) return []
    return tables.entries.insert(entry).onConflict(['raceId', 'carId'], 'ignore')
  },
  'v1.HeatStarted': ({ id, raceId, carIds }, { query }) => {
    if (query(tables.heats.where({ id }).first()) || heatProblem(query, raceId, carIds)) return []
    return [
      tables.heats.insert({ id, raceId, number: query(tables.heats.count().where({ raceId })) + 1,
        status: 'active', resultId: null }),
      ...carIds.map((carId, index) => tables.lanes.insert({
        heatId: id, lane: index + 1, carId, elapsedMs: null, place: null,
      })),
    ]
  },
  'v1.FinishRecorded': (finish, { query }) => projectFinish(query, finish, null),
  'v1.FinishCorrected': (finish, { query }) => projectFinish(query, finish, finish.supersedesId),
})

export const schema = makeSchema({
  events, state: sql.makeState({ tables, materializers }), unknownEventHandling: { strategy: 'fail' },
})

const validators = new Map<string, (args: unknown) => boolean>(
  Object.values(events).map(event => [event.name, Schema.is(event.schema)]),
)
export function isDerbyEvent(name: string, args: unknown): boolean {
  return validators.get(name)?.(args) ?? false
}

import { Events, Schema, State } from '@livestore/livestore'
import { identifier, positiveInt } from './preparation-schema'

const actor = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(256))
const timestamp = Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
  Schema.makeFilter(value => {
    const time = Date.parse(value)
    return Number.isFinite(time) && new Date(time).toISOString() === value
  }))
const source = Schema.Literals(['manual', 'timer'])
const kind = Schema.Literals(['initial', 'correction', 'rerun'])
const lane = Schema.Struct({
  lane: positiveInt, elapsedTicks: Schema.NullOr(positiveInt), place: Schema.NullOr(positiveInt), dnf: Schema.optionalKey(Schema.Boolean),
})
const lanes = Schema.Array(lane).check(Schema.isMinLength(1), Schema.isMaxLength(64))
const run = Schema.Struct({
  id: identifier, heatId: identifier, actor, recordedAt: timestamp, source, kind,
  lanes, previousId: Schema.NullOr(identifier),
}).check(Schema.makeFilter(run => (run.kind === 'initial') === (run.previousId === null) &&
  (run.kind !== 'correction' || run.source === 'manual')))
export type Run = typeof run.Type
export type RunLane = typeof lane.Type

export const runEvents = {
  runRecorded: Events.synced({ name: 'v2.RunRecorded', schema: run }),
  runChosen: Events.synced({ name: 'v1.RunChosen', schema: Schema.Struct({
    id: identifier, heatId: identifier, resultId: identifier, expectedId: identifier,
    seen: Schema.Array(identifier).check(Schema.isMinLength(1), Schema.isUnique()), actor, recordedAt: timestamp,
  }) }),
}
const sql = State.SQLite
export const runTables = {
  runs: sql.table({ name: 'runs', columns: {
    id: sql.text({primaryKey:true}), heatId: sql.text(), source: sql.text({schema:source}), kind: sql.text({schema:kind}),
    actor: sql.text({nullable:true}), recordedAt: sql.text({nullable:true}), lanes: sql.json({schema:lanes}),
    previousId: sql.text({nullable:true}),
  }, indexes: [{ name: 'runs_by_heat', columns: ['heatId'] }] }),
  runChoices: sql.table({ name: 'run_choices', columns: {
    id: sql.text({primaryKey:true}), heatId: sql.text(), resultId: sql.text(), expectedId: sql.text(), actor: sql.text(),
    recordedAt: sql.text(),
  } }),
}

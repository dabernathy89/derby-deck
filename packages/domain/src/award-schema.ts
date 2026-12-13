import { Events, Schema, State } from '@livestore/livestore'
import { identifier as id, positiveInt } from './preparation-schema'

const winner = Schema.Struct({
  racerId: id, carId: id, racerName: Schema.String, carName: Schema.String, number: positiveInt, denName: Schema.String,
  place: positiveInt, standingsPlace: positiveInt, tied: Schema.Boolean,
})
export type AwardWinner = typeof winner.Type
export const awardConfirmed = Events.synced({ name: 'v1.AwardGroupConfirmed', schema: Schema.Struct({
  id, raceId: id, denId: Schema.NullOr(id), expectedId: Schema.NullOr(id),
  basis: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2_000_000)),
  operator: id, confirmedAt: Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)),
}) })
const sql = State.SQLite
export const awardConfirmations = sql.table({ name: 'award_confirmations', columns: {
  raceId: sql.text({primaryKey:true}), groupId: sql.text({primaryKey:true}), id: sql.text(), orderIndex: sql.integer(),
  operator: sql.text(), confirmedAt: sql.text(), basis: sql.text(), winners: sql.json({schema:Schema.Array(winner)}),
} })

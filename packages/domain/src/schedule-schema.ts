import { Events, Schema, State } from '@livestore/livestore'
import { identifier as id } from './preparation-schema'

export const scheduleEvents = {
  scheduleGenerated: Events.synced({ name: 'v1.ScheduleGenerated', schema: Schema.Struct({ raceId: id, revision: id }) }),
  raceStarted: Events.synced({ name: 'v1.RaceStarted', schema: Schema.Struct({ raceId: id, revision: id }) }),
  scheduleEntryChanged: Events.synced({ name: 'v1.ScheduleEntryChanged', schema: Schema.Struct({
    raceId: id, carId: id, withdrawn: Schema.Boolean, previousRevision: id, revision: id,
    frozenThrough: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }) }),
}
export const raceSchedules = State.SQLite.table({ name: 'race_schedules', columns: {
  raceId: State.SQLite.text({ primaryKey: true }), revision: State.SQLite.text(), started: State.SQLite.boolean({ default: false }),
} })

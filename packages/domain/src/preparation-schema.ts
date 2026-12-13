import { Events, Schema, State, type MaterializerContextQuery } from '@livestore/livestore'

const sql = State.SQLite
export const identifier = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256))
export const displayName = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(120))
export const positiveInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
export const resultMode = Schema.Literals(['time', 'place'])
const kind = Schema.Literals(['pack', 'district'])
const description = Schema.String.check(Schema.isMaxLength(2000))
export const photoValue = Schema.String.check(Schema.isMaxLength(65536), Schema.isPattern(/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/))
const weight = Schema.Finite.check(Schema.isGreaterThan(0))
const awardCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const overrides = Schema.Record(identifier, awardCount)
const scoring = Schema.Literals(['average', 'drop-slowest', 'fastest'])
const precision = Schema.Literals([3, 4])
const settings = Schema.Struct({
  trackId: Schema.NullOr(identifier), scoring, precision,
  overallAwards: awardCount, denAwards: awardCount, denOverrides: overrides, multipleAwards: Schema.Boolean,
})
export type RaceSettings = typeof settings.Type
export const defaultSettings: RaceSettings = {
  trackId: null, scoring: 'average', precision: 3, overallAwards: 3, denAwards: 3, denOverrides: {}, multipleAwards: true,
}
const track = Schema.Struct({
  id: identifier, name: displayName, laneCount: positiveInt.check(Schema.isLessThanOrEqualTo(64)),
  activeLanes: Schema.Array(positiveInt).check(Schema.isMinLength(1), Schema.isMaxLength(64), Schema.isUnique()),
}).check(Schema.makeFilter(track => track.activeLanes.every(lane => lane <= track.laneCount)))
const racer = Schema.Struct({ id: identifier, name: displayName, denId: identifier })
const car = Schema.Struct({ id: identifier, name: displayName, racerId: identifier, description, photo: Schema.NullOr(photoValue) })
export const rosterRow = Schema.Struct({
  pack: Schema.optionalKey(displayName), den: displayName, racer: displayName, car: displayName,
  racerKey: Schema.optionalKey(identifier), carKey: Schema.optionalKey(identifier),
  description: Schema.optionalKey(description), photo: Schema.optionalKey(photoValue),
})
export type RosterRow = typeof rosterRow.Type
const proposedIds = Schema.Struct({ pack: identifier, den: identifier, racer: identifier, car: identifier })
export const prepEvents = {
  meetCreated: Events.synced({ name: 'v2.EventCreated', schema: Schema.Struct({ id: identifier, name: displayName, kind }) }),
  packAdded: Events.synced({ name: 'v1.PackAdded', schema: Schema.Struct({ id: identifier, name: displayName }) }),
  denAdded: Events.synced({ name: 'v1.DenAdded', schema: Schema.Struct({ id: identifier, name: displayName, packId: Schema.NullOr(identifier) }) }),
  trackConfigured: Events.synced({ name: 'v1.TrackConfigured', schema: track }),
  raceConfigured: Events.synced({ name: 'v1.RaceConfigured', schema: Schema.Struct({ id: identifier, settings, name: Schema.optionalKey(displayName), mode: Schema.optionalKey(resultMode) }) }),
  racerRegistered: Events.synced({ name: 'v1.RacerRegistered', schema: racer }),
  carRegistered: Events.synced({ name: 'v1.CarRegistered', schema: car }),
  carUpdated: Events.synced({ name: 'v1.CarUpdated', schema: Schema.Struct({ id: identifier, name: displayName, description: Schema.optionalKey(description), photo: Schema.optionalKey(Schema.NullOr(photoValue)) }) }),
  rosterImported: Events.synced({ name: 'v1.RosterRowImported', schema: Schema.Struct({ row: rosterRow, ids: proposedIds }) }),
  carCheckedIn: Events.synced({ name: 'v1.CarCheckedIn', schema: Schema.Struct({
    id: identifier, number: positiveInt, weightOz: Schema.optionalKey(Schema.NullOr(weight)), photo: Schema.optionalKey(Schema.NullOr(photoValue)),
  }) }),
  entryChanged: Events.synced({ name: 'v1.EntryChanged', schema: Schema.Struct({ raceId: identifier, carId: identifier, withdrawn: Schema.Boolean }) }),
}
const pk = () => sql.text({ primaryKey: true })
export const prepTables = {
  events: sql.table({ name: 'derby_events', columns: { id: pk(), name: sql.text(), kind: sql.text({ schema: Schema.Literals(['rehearsal', 'pack', 'district']), default: 'rehearsal' }) } }),
  packs: sql.table({ name: 'packs', columns: { id: pk(), name: sql.text() } }),
  dens: sql.table({ name: 'dens', columns: { id: pk(), name: sql.text(), packId: sql.text({ nullable: true }) } }),
  tracks: sql.table({ name: 'tracks', columns: { id: pk(), name: sql.text(), laneCount: sql.integer(), activeLanes: sql.json({ schema: Schema.Array(positiveInt) }) } }),
  racers: sql.table({ name: 'racers', columns: {
    id: pk(), name: sql.text(), denId: sql.text({ nullable: true }), rosterKey: sql.text({ nullable: true }),
  }, indexes: [{ name: 'racers_by_den', columns: ['denId'] }] }),
  checkInConflicts: sql.table({ name: 'check_in_conflicts', columns: {
    carId: pk(), requestedNumber: sql.integer(), holderCarId: sql.text(), pendingRaceIds: sql.json({ schema: Schema.Array(identifier), default: [] }),
  } }),
  cars: sql.table({ name: 'cars', columns: {
    id: pk(), racerId: sql.text(), name: sql.text(), number: sql.integer({ nullable: true }), description: sql.text({ default: '' }),
    photo: sql.text({ nullable: true }), weightOz: sql.real({ nullable: true }), rosterKey: sql.text({ nullable: true }),
  }, indexes: [{ name: 'car_number', columns: ['number'], isUnique: true }, { name: 'cars_by_racer', columns: ['racerId'] }] }),
  races: sql.table({ name: 'races', columns: {
    id: pk(), name: sql.text(), mode: sql.text({ schema: resultMode }), trackId: sql.text({ nullable: true }),
    scoring: sql.text({ schema: scoring, default: defaultSettings.scoring }), precision: sql.integer({ schema: precision, default: 3 }),
    overallAwards: sql.integer({ default: 3 }), denAwards: sql.integer({ default: 3 }), denOverrides: sql.json({ schema: overrides, default: {} }),
    multipleAwards: sql.boolean({ default: true }),
  } }),
  entries: sql.table({ name: 'entries', columns: {
    raceId: sql.text({ primaryKey: true }), carId: sql.text({ primaryKey: true }), withdrawn: sql.boolean({ default: false }),
  } }),
  /** A pack or den added on another laptop under a name already in use, and the record it was merged into. */
  mergedGroups: sql.table({ name: 'merged_groups', columns: { id: pk(), into: sql.text() } }),
}
/** The pack or den an id stands for now, following a merge of two same-name groups added on different laptops. */
export function mergedGroup(query: MaterializerContextQuery, id: string) {
  return query(prepTables.mergedGroups.where({ id }).first())?.into ?? id
}
export function nameKey(value: string) { return value.trim().normalize('NFC').toLowerCase() }
export function validDenParent(query: MaterializerContextQuery, packId: string | null) {
  const event = query(prepTables.events.first())
  return Boolean(event && (packId ? query(prepTables.packs.where({ id: packId }).first()) : event.kind !== 'district'))
}
export function settingsProblem(query: MaterializerContextQuery, values: RaceSettings) {
  if (!Schema.is(settings)(values)) return 'Choose valid race settings and nonnegative award counts.'
  if (values.trackId !== null && !query(prepTables.tracks.where({ id: values.trackId }).first())) return 'Choose an event track.'
  const denIds = new Set(query(prepTables.dens).map(den => den.id))
  if (Object.keys(values.denOverrides).some(id => !denIds.has(id))) return 'Choose an event den for each award limit.'
}

/** A late entry replayed after a number collision stays a request. The clerk
 * reviews it against the current schedule when assigning a replacement number. */
export function retainPendingEntry(query: MaterializerContextQuery, carId: string, raceId: string, withdrawn: boolean) {
  const conflict = query(prepTables.checkInConflicts.where({ carId }).first())
  if (!conflict || !query(prepTables.races.where({ id: raceId }).first())) return []
  const pending = new Set(conflict.pendingRaceIds)
  if (withdrawn) pending.delete(raceId)
  else pending.add(raceId)
  return [prepTables.checkInConflicts.update({ pendingRaceIds: [...pending] }).where({ carId })]
}

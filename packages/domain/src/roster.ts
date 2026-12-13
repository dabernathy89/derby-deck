import { Schema, State, type MaterializerContextQuery } from '@livestore/livestore'
import { raceSchedules } from './schedule-schema'
import { prepTables as t, mergedGroup, nameKey, prepEvents, rosterRow, retainPendingEntry, validDenParent, type RosterRow } from './preparation-schema'

type Pack = typeof t.packs.Type
type Den = typeof t.dens.Type
type Racer = typeof t.racers.Type
type Car = typeof t.cars.Type
type Imported = typeof prepEvents.rosterImported.schema.Type
type Identifiers = Imported['ids']
export type RosterPreview = { row: RosterRow; status: 'added' | 'changed' | 'unchanged'; changes: string[] }

function importedMatch<T extends { name: string; rosterKey: string | null }>(
  rows: readonly T[], key: string | undefined, name: string,
) {
  const byKey = key ? rows.find(row => row.rosterKey === key) : undefined
  if (byKey) return byKey
  const matches = rows.filter(row => (!key || !row.rosterKey) && nameKey(row.name) === nameKey(name))
  if (matches.length > 1) throw new Error(`More than one record matches ${name}. Include its roster key.`)
  return matches[0]
}

function matchRow(groups: { packs: readonly Pack[]; dens: readonly Den[]; racers: readonly Racer[] },
  carsByRacer: (id: string) => readonly Car[], { ids, row }: Imported) {
  const oldPack = row.pack && groups.packs.find(p => nameKey(p.name) === nameKey(row.pack!))
  const pack = row.pack ? oldPack || { id: ids.pack, name: row.pack } : null
  const packId = pack?.id ?? null
  const dens = groups.dens.filter(d => d.packId === packId)
  const oldDen = dens.find(d => nameKey(d.name) === nameKey(row.den))
  const den = oldDen ?? { id: ids.den, name: row.den, packId }
  const denIds = new Set(dens.map(d => d.id))
  const oldRacer = (row.racerKey && groups.racers.find(r => r.rosterKey === row.racerKey && r.denId && denIds.has(r.denId))) ||
    importedMatch(groups.racers.filter(r => r.denId === den.id), row.racerKey, row.racer)
  const racer: Racer = { id: oldRacer?.id ?? ids.racer, name: row.racer, denId: den.id, rosterKey: row.racerKey ?? oldRacer?.rosterKey ?? null }
  const oldCar = oldRacer && importedMatch(carsByRacer(racer.id), row.carKey, row.car)
  const car: Car = {
    id: oldCar?.id ?? ids.car, racerId: racer.id, name: row.car, number: oldCar?.number ?? null,
    weightOz: oldCar?.weightOz ?? null, photo: row.photo ?? oldCar?.photo ?? null,
    description: row.description ?? oldCar?.description ?? '', rosterKey: row.carKey ?? oldCar?.rosterKey ?? null,
  }
  const racerChanges: string[] = []
  const carChanges: string[] = []
  if (oldRacer) {
    if (oldRacer.name !== racer.name) racerChanges.push('Racer')
    if (oldRacer.denId !== den.id) racerChanges.push('Den')
    if (oldRacer.rosterKey !== racer.rosterKey) racerChanges.push('Roster key')
  }
  if (oldCar) {
    if (oldCar.name !== car.name) carChanges.push('Car')
    if (oldCar.description !== car.description) carChanges.push('Description')
    if (oldCar.photo !== car.photo) carChanges.push('Photo')
    if (oldCar.rosterKey !== car.rosterKey) carChanges.push('Roster key')
  }
  const changes = [...new Set([...racerChanges, ...carChanges])]
  const status: RosterPreview['status'] = !oldCar ? 'added' : changes.length ? 'changed' : 'unchanged'
  return { pack, den, racer, car, oldPack, oldDen, oldRacer, oldCar, updateRacer: racerChanges.length > 0, updateCar: carChanges.length > 0, status, changes }

}

function groupsIn(query: MaterializerContextQuery) {
  return { packs: [...query(t.packs)], dens: [...query(t.dens)], racers: [...query(t.racers)] }
}

export function planRoster(query: MaterializerContextQuery, rows: readonly RosterRow[]) {
  const event = query(t.events.first())
  if (!event) throw new Error('Create the event before importing a roster.')
  const groups = groupsIn(query)
  const carsByRacer = new Map<string, Car[]>()
  for (const car of query(t.cars)) {
    const cars = carsByRacer.get(car.racerId) ?? []
    cars.push(car)
    carsByRacer.set(car.racerId, cars)
  }
  return rows.map((raw, index) => {
    const row: RosterRow = {
      ...raw, den: raw.den.trim(), racer: raw.racer.trim(), car: raw.car.trim(),
      ...(raw.pack && { pack: raw.pack.trim() }), ...(raw.racerKey && { racerKey: raw.racerKey.trim() }),
      ...(raw.carKey && { carKey: raw.carKey.trim() }),
    }
    if (!Schema.is(rosterRow)(row)) throw new Error(`Check the name, den, car and optional details in row ${index + 1}.`)
    if (event.kind === 'district' && !row.pack) throw new Error(`Enter a pack in row ${index + 1}.`)
    const ids: Identifiers = { pack: crypto.randomUUID(), den: crypto.randomUUID(), racer: crypto.randomUUID(), car: crypto.randomUUID() }
    const result = matchRow(groups, id => carsByRacer.get(id) ?? [], { ids, row })
    if (!result.oldPack && result.pack) groups.packs.push(result.pack)
    if (!result.oldDen) groups.dens.push(result.den)
    if (result.oldRacer) groups.racers[groups.racers.indexOf(result.oldRacer)] = result.racer
    else groups.racers.push(result.racer)
    const cars = carsByRacer.get(result.racer.id) ?? []
    if (result.oldCar) cars[cars.indexOf(result.oldCar)] = result.car
    else cars.push(result.car)
    carsByRacer.set(result.racer.id, cars)
    return { row, ids, status: result.status, changes: result.changes }
  })
}

function projectImport(query: MaterializerContextQuery, imported: Imported) {
  const event = query(t.events.first())
  if (!event || (event.kind === 'district' && !imported.row.pack)) return []
  let result: ReturnType<typeof matchRow>
  try {
    result = matchRow(groupsIn(query), racerId => query(t.cars.where({ racerId })), imported)
  } catch {
    // A concurrent registration made name-only matching ambiguous. Keep both existing identities.
    return []
  }
  const { pack, den, racer, car } = result
  return [
    ...(!result.oldPack && pack ? [t.packs.insert(pack).onConflict('id', 'ignore')] : []),
    ...(!result.oldDen ? [t.dens.insert(den).onConflict('id', 'ignore')] : []),
    ...(!result.oldRacer ? [t.racers.insert(racer).onConflict('id', 'ignore')] : result.updateRacer ? [t.racers.update(racer).where({ id: racer.id })] : []),
    ...(!result.oldCar ? [t.cars.insert(car).onConflict('id', 'ignore')] : result.updateCar ? [t.cars.update(car).where({ id: car.id })] : []),
  ]
}

const { trackConfigured, raceConfigured, ...rosterEvents } = prepEvents
export const preparationMaterializers = State.SQLite.materializers(rosterEvents, {
  'v2.EventCreated': (event, { query }) => query(t.events.first()) ? [] : t.events.insert(event),
  'v1.PackAdded': (pack, { query }) => {
    if (!query(t.events.first())) return []
    // Two laptops can add the same pack offline. Keep the first and point the other's id at it.
    const same = query(t.packs).find(p => p.id !== pack.id && nameKey(p.name) === nameKey(pack.name))
    return same ? t.mergedGroups.insert({ id: pack.id, into: same.id }).onConflict('id', 'ignore') : t.packs.insert(pack).onConflict('id', 'ignore')
  },
  'v1.DenAdded': (added, { query }) => {
    const den = { ...added, packId: added.packId && mergedGroup(query, added.packId) }
    if (!validDenParent(query, den.packId)) return []
    // Same as packs: racers registered under the second den join the first instead of disappearing.
    const same = query(t.dens).find(d => d.id !== den.id && d.packId === den.packId && nameKey(d.name) === nameKey(den.name))
    return same ? t.mergedGroups.insert({ id: den.id, into: same.id }).onConflict('id', 'ignore') : t.dens.insert(den).onConflict('id', 'ignore')
  },
  'v1.RacerRegistered': (registered, { query }) => {
    const racer = { ...registered, denId: mergedGroup(query, registered.denId) }
    return query(t.dens.where({ id: racer.denId }).first()) ? t.racers.insert(racer).onConflict('id', 'ignore') : []
  },
  'v1.CarRegistered': (car, { query }) => query(t.racers.where({ id: car.racerId }).first())
    ? t.cars.insert(car).onConflict('id', 'ignore') : [],
  'v1.CarUpdated': ({ id, ...details }) => t.cars.update(details).where({ id }),
  'v1.CarCheckedIn': ({ id, number, ...details }, { query }) => {
    const car = query(t.cars.where({ id }).first())
    if (!car || (car.number !== null && car.number !== number)) return []
    const taken = query(t.cars.where({ number }).first())
    if (taken && taken.id !== id) {
      const request = { carId: id, requestedNumber: number, holderCarId: taken.id }
      return [t.checkInConflicts.insert(request).onConflict('carId', 'update', request),
        ...(Object.keys(details).length ? [t.cars.update(details).where({ id })] : [])]
    }
    return [t.cars.update({ number, ...details }).where({ id }), t.checkInConflicts.delete().where({ carId: id })]
  },
  'v1.EntryChanged': (entry, { query }) => {
    const car = query(t.cars.where({ id: entry.carId }).first())
    if (!car?.number) return retainPendingEntry(query, entry.carId, entry.raceId, entry.withdrawn)
    if (query(raceSchedules.where({ raceId: entry.raceId }).first()) || !query(t.races.where({ id: entry.raceId }).first())) return []
    if (entry.withdrawn && !query(t.entries.where({ raceId: entry.raceId, carId: entry.carId }).first())) return []
    return t.entries.insert(entry).onConflict(['raceId', 'carId'], 'update', { withdrawn: entry.withdrawn })
  },
  'v1.RosterRowImported': (imported, { query }) => projectImport(query, imported),
})

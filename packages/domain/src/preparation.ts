import { Schema } from '@livestore/livestore'
import type { DerbyStore } from './index'
import { events, tables, raceEditProblem, trackEditProblem } from './schema'
import { defaultSettings, displayName, nameKey, validDenParent, type RaceSettings, type RosterRow } from './preparation-schema'
import { planRoster, type RosterPreview } from './roster'
import type { ResultMode } from '@derby-deck/timing'

export type { RaceSettings, RosterRow, RosterPreview }
export const trimName = (value: string) => {
  const name = value.trim()
  if (!Schema.is(displayName)(name)) throw new Error('Enter a name between 1 and 120 characters.')
  return name
}

export function initializeEvent(store: DerbyStore, name: string, kind: 'pack' | 'district' = 'pack') {
  if (!store.query(tables.events.first())) store.commit(events.meetCreated({ id: store.storeId, name: trimName(name), kind }))
}

export function addPack(store: DerbyStore, value: string) {
  const name = trimName(value)
  if (store.query(tables.packs).some(pack => nameKey(pack.name) === nameKey(name))) throw new Error('That pack is already listed.')
  const id = crypto.randomUUID()
  store.commit(events.packAdded({ id, name }))
  return id
}

export function addDen(store: DerbyStore, value: string, packId: string | null = null) {
  if (!validDenParent(store.query, packId)) throw new Error('Choose a pack for this den.')
  const name = trimName(value)
  if (store.query(tables.dens).some(den => den.packId === packId && nameKey(den.name) === nameKey(name))) throw new Error('That den is already listed.')
  const id = crypto.randomUUID()
  store.commit(events.denAdded({ id, name, packId }))
  return id
}

function configureTrack(store: DerbyStore, id: string, name: string, laneCount: number, activeLanes: readonly number[]) {
  const track = { id, name: trimName(name), laneCount, activeLanes: [...activeLanes].sort((a, b) => a - b) }
  if (!Schema.is(events.trackConfigured.schema)(track)) throw new Error('Choose 1 to 64 lanes and at least one lane in use.')
  const problem = trackEditProblem(store.query, track)
  if (problem) throw new Error(problem)
  store.commit(events.trackConfigured(track))
  return id
}
export function addTrack(store: DerbyStore, name: string, laneCount: number, activeLanes: readonly number[]) {
  return configureTrack(store, crypto.randomUUID(), name, laneCount, activeLanes)
}
export function updateTrack(store: DerbyStore, id: string, name: string, laneCount: number, activeLanes: readonly number[]) {
  if (!store.query(tables.tracks.where({ id }).first())) throw new Error('Choose a track.')
  return configureTrack(store, id, name, laneCount, activeLanes)
}

type RaceDetails = { name?: string; mode?: ResultMode }
function raceConfiguration(store: DerbyStore, id: string, values: RaceSettings, metadata: RaceDetails = {}) {
  const { trackId, scoring, precision, overallAwards, denAwards, denOverrides, multipleAwards } = values
  const settings = { trackId, scoring, precision, overallAwards, denAwards, denOverrides, multipleAwards }
  const next = { id, settings, ...(metadata.name !== undefined && { name: trimName(metadata.name) }), ...(metadata.mode && { mode: metadata.mode }) }
  const problem = raceEditProblem(store.query, next)
  if (problem) throw new Error(problem)
  return events.raceConfigured(next)
}
export function createRace(store: DerbyStore, name: string, mode: ResultMode, settings: Partial<RaceSettings> = {}) {
  const id = crypto.randomUUID()
  store.commit(events.raceCreated({ id, name: trimName(name), mode }), raceConfiguration(store, id, { ...defaultSettings, ...settings }))
  return id
}
export function setRaceSettings(store: DerbyStore, id: string, values: Partial<RaceSettings> & RaceDetails) {
  const race = store.query(tables.races.where({ id }).first())
  if (!race) throw new Error('Choose a race.')
  store.commit(raceConfiguration(store, id, { ...race, ...values }, values))
}

export function registerRacer(store: DerbyStore, name: string, denId: string) {
  if (!store.query(tables.dens.where({ id: denId }).first())) throw new Error('Choose the racer’s den.')
  const id = crypto.randomUUID()
  store.commit(events.racerRegistered({ id, name: trimName(name), denId }))
  return id
}
export type CarRegistration = { name: string; description?: string; photo?: string | null }
export function registerCar(store: DerbyStore, racerId: string, { name, description = '', photo = null }: CarRegistration) {
  if (!store.query(tables.racers.where({ id: racerId }).first())) throw new Error('Choose a racer.')
  const id = crypto.randomUUID()
  const car = { id, racerId, name: trimName(name), description: description.trim(), photo }
  if (!Schema.is(events.carRegistered.schema)(car)) throw new Error('Check the car description and choose a smaller JPEG, PNG or WebP photo.')
  store.commit(events.carRegistered(car))
  return id
}
export function updateCar(store: DerbyStore, id: string, details: CarRegistration) {
  if (!store.query(tables.cars.where({ id }).first())) throw new Error('Choose a car.')
  const update = { id, name: trimName(details.name),
    ...(details.description !== undefined && { description: details.description.trim() }),
    ...(details.photo !== undefined && { photo: details.photo }),
  }
  if (!Schema.is(events.carUpdated.schema)(update)) throw new Error('Check the car description and choose a smaller JPEG, PNG or WebP photo.')
  store.commit(events.carUpdated(update))
}
export function nextCarNumber(store: DerbyStore) {
  const taken = new Set(store.query(tables.cars.select('number')))
  let number = 1
  while (taken.has(number)) number++
  return number
}
export function checkInCar(store: DerbyStore, id: string, details: { number?: number; weightOz?: number | null; photo?: string | null } = {}) {
  const car = store.query(tables.cars.where({ id }).first())
  if (!car) throw new Error('Choose a car.')
  const number = details.number ?? car.number ?? nextCarNumber(store)
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Enter a positive car number.')
  if (car.number !== null && car.number !== number) throw new Error(`This car is already checked in as #${car.number}.`)
  const owner = store.query(tables.cars.where({ number }).first())
  if (owner && owner.id !== id) {
    const racer = store.query(tables.racers.where({ id: owner.racerId }).first())
    throw new Error(`#${number} is already assigned to ${owner.name} (${racer?.name}). Choose a free number.`)
  }
  const checkIn = { id, number,
    ...(details.weightOz !== undefined && { weightOz: details.weightOz }),
    ...(details.photo !== undefined && { photo: details.photo }),
  }
  if (!Schema.is(events.carCheckedIn.schema)(checkIn)) throw new Error('Enter a positive weight in oz and choose a valid car photo.')
  store.commit(events.carCheckedIn(checkIn))
  return number
}

export function enterCar(store: DerbyStore, raceId: string, carId: string) {
  if (!store.query(tables.races.where({ id: raceId }).first())) throw new Error('Choose a race.')
  if (!store.query(tables.cars.where({ id: carId }).first())?.number) throw new Error('Check in the car before entering it.')
  if (store.query(tables.entries.where({ raceId, carId }).first())?.withdrawn === false) return
  if (store.query(tables.raceSchedules.where({ raceId }).first())) throw new Error('Review the schedule before changing this entry.')
  store.commit(events.entryChanged({ raceId, carId, withdrawn: false }))
}
export function withdrawCar(store: DerbyStore, raceId: string, carId: string) {
  if (store.query(tables.entries.where({ raceId, carId }).first())?.withdrawn === false) {
    if (store.query(tables.raceSchedules.where({ raceId }).first())) throw new Error('Review the schedule before changing this entry.')
    store.commit(events.entryChanged({ raceId, carId, withdrawn: true }))
  }
}

export function previewRoster(store: DerbyStore, rows: readonly RosterRow[]): RosterPreview[] {
  return planRoster(store.query, rows).map(({ row, status, changes }) => ({ row, status, changes }))
}
export function importRoster(store: DerbyStore, rows: readonly RosterRow[]) {
  const plan = planRoster(store.query, rows)
  const changes = plan.filter(item => item.status !== 'unchanged').map(({ ids, row }) => events.rosterImported({ ids, row }))
  if (changes.length) store.commit(...changes)
  return plan.map(({ row, status, changes }) => ({ row, status, changes }))
}

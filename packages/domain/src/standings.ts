import { computed, queryDb, type QueryBuilder } from '@livestore/livestore'
import { tables } from './schema'
import type { RaceSettings } from './preparation-schema'
import type { ResultMode } from '@derby-deck/timing'

type ReadRows = <T>(query: QueryBuilder<T, any, any>) => T
export function readStandingsData(query: ReadRows) {
  return {
    races: query(tables.races.select()), tracks: query(tables.tracks.select()), heats: query(tables.heats.select()),
    lanes: query(tables.lanes.select()), entries: query(tables.entries.select()), cars: query(tables.cars.select()),
    racers: query(tables.racers.select()), dens: query(tables.dens.select()), packs: query(tables.packs.select()),
  }
}
export type StandingsData = ReturnType<typeof readStandingsData>
export const standingsData$ = computed(get => readStandingsData(q => get(queryDb(q))), { label: 'Standings data' })

export interface Standing {
  carId: string; number: number; carName: string; photo: string | null; racerId: string; racerName: string
  denId: string | null; denName: string; packId: string | null; packName: string
  heats: number; place: number | null; overallPlace: number | null; tied: boolean
  score: number | null; displayScore: string; points: number | null
}

/** Times enter as integer ten-thousandths. Round the aggregate only once; integer
 * arithmetic makes half a display unit round up consistently (e.g. 4.91425). */
export function scoreResults(values: readonly number[], mode: ResultMode, method: RaceSettings['scoring'], precision: 3 | 4, laneCount: number) {
  if (!values.length) return { score: null, displayScore: '—', points: null }
  const sorted = [...values].sort((a, b) => a - b)
  const counted = method === 'fastest' ? sorted.slice(0, 1) : method === 'drop-slowest' && sorted.length > 1 ? sorted.slice(0, -1) : sorted
  const sum = counted.reduce((total, value) => total + BigInt(value), 0n)
  const units = BigInt(10 ** precision)
  const numerator = mode === 'time' ? sum : sum * units
  const denominator = BigInt(counted.length) * (mode === 'time' ? 10000n / units : 1n)
  const score = Number((2n * numerator + denominator) / (2n * denominator)) / Number(units)
  // DerbyNet uses the first run as a provisional drop-slowest score, while the
  // points column sums only the heats left after a drop. One run displays zero.
  const points = mode === 'time' ? null : method === 'drop-slowest' && values.length === 1 ? 0 : counted.length * (laneCount + 1) - Number(sum)
  return { score, displayScore: points === null ? score.toFixed(precision) : String(points), points }
}

const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
function familyName(value: string) {
  const comma = value.indexOf(',')
  if (comma >= 0) return value.slice(0, comma).trim()
  return value.trim().split(/\s+/).at(-1) ?? value
}
function compareCars(a: Standing, b: Standing) {
  return (a.score ?? Infinity) - (b.score ?? Infinity) || byName.compare(familyName(a.racerName), familyName(b.racerName)) ||
    byName.compare(a.racerName, b.racerName) || a.number - b.number || byName.compare(a.carId, b.carId)
}
export function rankStandings(rows: Standing[]) {
  for (let start = 0; start < rows.length;) {
    let end = start + 1
    while (end < rows.length && rows[end]!.score === rows[start]!.score) end++
    for (let index = start; index < end; index++) {
      const row = rows[index]!
      row.place = row.score === null ? null : start + 1
      row.tied = row.score !== null && end - start > 1
    }
    start = end
  }
  return rows
}

export function raceStandings(data: StandingsData, raceId: string, denId?: string | null) {
  const race = data.races.find(item => item.id === raceId)
  const heats = data.heats.filter(heat => heat.raceId === raceId)
  const byHeat = new Map(heats.map(heat => [heat.id, heat]))
  const results = new Map<string, number[]>()
  const track = data.tracks.find(track => track.id === race?.trackId)
  let laneCount = track?.laneCount ?? 0
  for (const lane of data.lanes) {
    const heat = byHeat.get(lane.heatId)
    if (!heat) continue
    // MVP races had no track. Their assigned lane numbers establish the lane count.
    if (!track) laneCount = Math.max(laneCount, lane.lane)
    if (!heat.resultId || heat.conflicted) continue
    const value = race?.mode === 'time' ? lane.elapsedTicks : lane.place
    if (value === null) continue
    const values = results.get(lane.carId) ?? []
    values.push(value)
    results.set(lane.carId, values)
  }
  const cars = new Map(data.cars.map(car => [car.id, car]))
  const racers = new Map(data.racers.map(racer => [racer.id, racer]))
  const dens = new Map(data.dens.map(den => [den.id, den]))
  const packs = new Map(data.packs.map(pack => [pack.id, pack]))
  const rows: Standing[] = []
  if (race) for (const entry of data.entries) {
    if (entry.raceId !== raceId || entry.withdrawn) continue
    const car = cars.get(entry.carId)
    const person = car && racers.get(car.racerId)
    if (!car || car.number === null || !person) continue
    const den = person.denId ? dens.get(person.denId) : null
    const pack = den?.packId ? packs.get(den.packId) : null
    const values = results.get(car.id) ?? []
    rows.push({ carId: car.id, number: car.number, carName: car.name, photo: car.photo, racerId: person.id, racerName: person.name,
      denId: person.denId, denName: den?.name ?? '', packId: pack?.id ?? null, packName: pack?.name ?? '',
      heats: values.length, place: null, overallPlace: null, tied: false, ...scoreResults(values, race.mode, race.scoring, race.precision, laneCount) })
  }
  rankStandings(rows.sort(compareCars))
  for (const row of rows) row.overallPlace = row.place
  const finishedHeats = heats.filter(heat => !!heat.resultId).length
  const conflicts = heats.filter(heat => heat.conflicted).length
  return { rows: denId ? rankStandings(rows.filter(row => row.denId === denId)) : rows, totalHeats: heats.length, finishedHeats, conflicts,
    provisional: !heats.length || finishedHeats < heats.length || conflicts > 0 }
}

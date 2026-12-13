import {
  groupHeats, raceStandings, rankStandings,
  type ExportGroup, type StandingsData, type Standing,
} from '@derby-deck/domain'
import { scoringNames } from './race-results'

export interface ExportSelection {
  raceId: string
  group: ExportGroup
  groupId: string | null
}

function divisionName(row: Standing, group: ExportGroup) {
  if (group === 'pack') return row.packName || 'No pack assigned'
  if (group === 'den') return [row.packName, row.denName || 'No den assigned'].filter(Boolean).join(' · ')
  return 'All cars'
}

export function buildResultFile(data: StandingsData, eventName: string, selection: ExportSelection) {
  const { raceId, group, groupId } = selection
  const race = data.races.find(race => race.id === raceId)
  if (!race) throw new Error('Choose a race to export.')

  const standings = raceStandings(data, raceId)
  const grouped = new Map<string | null, Standing[]>()
  for (const row of standings.rows) {
    const id = group === 'den' ? row.denId : group === 'pack' ? row.packId : null
    if (groupId && id !== groupId) continue
    const rows = grouped.get(id)
    if (rows) rows.push(row)
    else grouped.set(id, [row])
  }

  const divisions = Array.from(grouped.values(), rows => ({
    name: divisionName(rows[0]!, group),
    rows: rankStandings(rows).map(row => ({
      carId: row.carId, place: row.place, tied: row.tied, overallPlace: row.overallPlace,
      car: row.carName, number: row.number, racer: row.racerName,
      den: row.denName, pack: row.packName, heats: row.heats, score: row.displayScore,
    })),
  })).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))

  const ids = groupId ? new Set(divisions.flatMap(division => division.rows.map(row => row.carId))) : undefined
  const heats = groupHeats(data, raceId, ids)
  const groupLabels = { overall: 'All cars', den: 'By den', pack: 'By pack' }
  const title = {
    event: eventName, race: race.name, group: groupId ? divisions[0]?.name || 'Group' : groupLabels[group],
    format: race.mode, method: scoringNames[race.scoring], precision: race.precision,
    status: standings.conflicts ? 'Results need review' : standings.provisional ? 'Provisional' : 'Final',
  }
  // A correction changes the file's basis even if its rounded score stays the same.
  const basis = JSON.stringify([title, divisions, heats.map(heat => [heat.id, heat.resultId, heat.conflicted])])
  return { title, divisions, basis }
}

export type ResultFile = ReturnType<typeof buildResultFile>

export async function fileFingerprint(file: ResultFile) {
  const bytes = new TextEncoder().encode(file.basis)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function quoteCSV(value: string | number | null) {
  let text = String(value ?? '')
  // Spreadsheet readers interpret these leading characters as formulas even inside quoted cells.
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function csvResults(file: ResultFile) {
  const { title } = file
  const lines: (string | number | null)[][] = [[
    'Event', 'Race', 'Group', 'Place', 'Tie', 'Overall place', 'Car number', 'Car', 'Racer',
    'Den', 'Pack', 'Heats', 'Time (s)', 'Points', 'Scoring', 'Status',
  ]]
  for (const group of file.divisions) {
    for (const row of group.rows) {
      lines.push([
        title.event, title.race, group.name, row.place, row.tied ? 'Tie' : '', row.overallPlace,
        row.number, row.car, row.racer, row.den, row.pack, row.heats, title.format === 'time' ? row.score : '',
        title.format === 'place' ? row.score : '', title.method, title.status,
      ])
    }
  }
  const csv = lines.map(cells => cells.map(quoteCSV).join(',')).join('\r\n')
  return new Blob(['\uFEFF', csv, '\r\n'], { type: 'text/csv;charset=utf-8' })
}

import { raceStandings, type Standing, type StandingsData } from './standings'
import { type AwardWinner, type awardConfirmations } from './award-schema'

export type AwardConfirmation = typeof awardConfirmations.Type
export interface AwardGroup {
  raceId: string; denId: string | null; name: string; limit: number; pending: number; conflicts: number
  heatCount: number; ready: boolean; confirmed: boolean; basis: string; winners: AwardWinner[]
  skipped: { carId: string; number: number; racerName: string; standingsPlace: number; reason: string }[]
  confirmation: AwardConfirmation | undefined
}
export function groupHeats(data: StandingsData, raceId: string, carIds?: ReadonlySet<string>) {
  const ids = carIds && new Set(data.lanes.filter(row => carIds.has(row.carId)).map(row => row.heatId))
  return data.heats.filter(heat => heat.raceId === raceId && (!ids || ids.has(heat.id))).sort((a,b) => a.number - b.number)
}

/** Iterate score groups rather than numeric standing places: a shared place consumes
 * just one award slot. Each racer becomes ineligible as soon as their first car wins. */
export function allocateAwards(ranked: readonly Standing[], limit: number, multiple: boolean, previouslyAwarded: ReadonlyMap<string,string>) {
  const winners: AwardWinner[] = []
  const skipped: AwardGroup['skipped'] = []
  const reserved = new Map(previouslyAwarded)
  let slot = 0
  let lastScore: number | null = null
  for (const row of ranked) {
    if (row.score === null || row.place === null) continue
    if (row.score !== lastScore && slot === limit) break
    const reason = reserved.get(row.racerId)
    if (!multiple && reason) {
      skipped.push({ carId:row.carId, number:row.number, racerName:row.racerName, standingsPlace:row.place, reason })
      continue
    }
    if (row.score !== lastScore) { lastScore = row.score; slot++ }
    winners.push({ carId: row.carId, racerId: row.racerId, racerName: row.racerName, number: row.number,
      carName: row.carName, denName: row.denName, place: slot, standingsPlace: row.place, tied:false })
    if (!multiple) reserved.set(row.racerId, `Award ${slot} in this group`)
  }
  const slots = new Map<number, number>()
  for (const winner of winners) slots.set(winner.place, (slots.get(winner.place) ?? 0) + 1)
  return { winners: winners.map(row => ({ ...row, tied: slots.get(row.place)! > 1 })), skipped }
}
function denLabel(data: StandingsData, denId: string) {
  const den = data.dens.find(row => row.id === denId)
  const pack = data.packs.find(row => row.id === den?.packId)
  return [pack?.name, den?.name].filter(Boolean).join(' · ')
}
function evaluateGroup(data: StandingsData, race: StandingsData['races'][number], denId: string | null,
  confirmation: AwardConfirmation | undefined, reserved: ReadonlyMap<string,string>): AwardGroup {
  const raceId = race.id
  const limit = denId ? race.denOverrides[denId] ?? race.denAwards : race.overallAwards
  const name = race.name + ' · ' + (denId ? denLabel(data, denId) : 'Overall')
  const { rows } = raceStandings(data, raceId, denId)
  const heats = groupHeats(data, raceId, denId ? new Set(rows.map(row => row.carId)) : undefined)
  const pending = heats.filter(heat => !heat.resultId).length
  const conflicts = heats.filter(heat => heat.conflicted).length
  const ready = limit > 0 && heats.length > 0 && rows.length > 0 && !pending && !conflicts && rows.every(row => row.score !== null)
  const { winners, skipped } = allocateAwards(rows, limit, race.multipleAwards, reserved)
  // Exact dependencies of the decision shown to this organizer. A corrected run
  // changes its result ID even when the rounded score leaves the order unchanged.
  const basis = JSON.stringify([name, limit, race.multipleAwards, race.scoring, race.precision,
    heats.map(heat => [heat.id, heat.resultId, heat.conflicted]), winners, skipped])
  return { raceId, denId, name, limit, pending, conflicts, heatCount: heats.length, ready, confirmed: ready && confirmation?.basis === basis,
    basis, winners, skipped, confirmation }
}
/** Confirmations reserve racers in the order the organizer confirmed the groups.
 * A disabled or stale group no longer reserves its old recipients. Reconfirming
 * it can change a later group's eligibility, which then also needs review. */
function evaluateRace(data: StandingsData, confirmations: readonly AwardConfirmation[], race: StandingsData['races'][number]) {
  const existing = new Map<string, AwardGroup>()
  const reserved = new Map<string, string>()
  const ordered = confirmations.filter(row => row.raceId === race.id).sort((a,b) => a.orderIndex - b.orderIndex)
  for (const saved of ordered) {
    const group = evaluateGroup(data, race, saved.groupId || null, saved, reserved)
    existing.set(saved.groupId, group)
    if (group.confirmed && !race.multipleAwards) {
      for (const winner of saved.winners) reserved.set(winner.racerId, `${group.name}, award ${winner.place}`)
    }
  }
  return (denId: string | null) => existing.get(denId ?? '') ?? evaluateGroup(data, race, denId, undefined, reserved)
}
export function awardGroup(data: StandingsData, confirmations: readonly AwardConfirmation[], raceId: string, denId: string | null) {
  const race = data.races.find(row => row.id === raceId)
  if (!race || (denId && !data.dens.some(den => den.id === denId))) return
  return evaluateRace(data, confirmations, race)(denId)
}
export function awardGroups(data: StandingsData, confirmations: readonly AwardConfirmation[]): AwardGroup[] {
  const groups: AwardGroup[] = []
  for (const race of data.races) {
    const evaluate = evaluateRace(data, confirmations, race)
    const entries = new Set(data.entries.filter(row => row.raceId === race.id && !row.withdrawn).map(row => row.carId))
    const racerIds = new Set(data.cars.filter(row => entries.has(row.id)).map(row => row.racerId))
    const dens = new Set(data.racers.filter(row => racerIds.has(row.id)).map(row => row.denId))
    const groupIds = [null, ...data.dens.filter(den => dens.has(den.id) || confirmations.some(row => row.raceId === race.id && row.groupId === den.id)).map(den => den.id)]
    for (const id of groupIds) {
      const group = evaluate(id)
      if (group.limit > 0 || group.confirmation) groups.push(group)
    }
  }
  return groups
}

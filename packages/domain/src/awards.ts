import type { MaterializerContextQuery } from '@livestore/livestore'
import { awardConfirmed, awardConfirmations } from './award-schema'
import { awardGroup, type AwardGroup } from './award-groups'
import { readStandingsData } from './standings'
import type { DerbyStore } from './index'

export * from './award-groups'
export type { AwardWinner } from './award-schema'
export function projectConfirmation(query: MaterializerContextQuery, fact: typeof awardConfirmed.schema.Type) {
  const all = query(awardConfirmations)
  const group = awardGroup(readStandingsData(query), all, fact.raceId, fact.denId)
  if (!group?.ready || group.confirmed || group.basis !== fact.basis || (group.confirmation?.id ?? null) !== fact.expectedId) return []
  const snapshot = { raceId:fact.raceId, groupId:fact.denId ?? '', id:fact.id, basis:fact.basis,
    operator:fact.operator, confirmedAt:fact.confirmedAt, orderIndex:group.confirmation?.orderIndex ?? all.length + 1, winners:group.winners }
  return awardConfirmations.insert(snapshot).onConflict(['raceId','groupId'],'update',snapshot)
}
export function confirmAwards(store: DerbyStore, preview: AwardGroup, operator: string) {
  const group = awardGroup(readStandingsData(store.query), store.query(awardConfirmations), preview.raceId, preview.denId)
  if (!group?.ready) throw new Error('Finish the group’s heats and resolve conflicting results before confirming awards.')
  if (group.confirmed) return
  if (group.basis !== preview.basis || group.confirmation?.id !== preview.confirmation?.id) throw new Error('The results changed. Review the award group again.')
  const by = operator.trim()
  if (!by || by.length > 256) throw new Error('Enter the name of the organizer confirming the awards.')
  store.commit(awardConfirmed({id:crypto.randomUUID(), raceId:group.raceId, denId:group.denId, expectedId:group.confirmation?.id ?? null,
    basis:group.basis, operator:by, confirmedAt:new Date().toISOString()}))
}

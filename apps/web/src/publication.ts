import { publicationTooLarge } from '@derby-deck/domain'
import type { FamilyPage, PublicationDraft, PublicationInfo } from '@derby-deck/domain'
import { outputRequest, outputBody } from './displays'

const controls = (storeId:string, raceId:string) =>
  '/api/events/' + encodeURIComponent(storeId) + '/publications/' + encodeURIComponent(raceId)
export const getPublication = (storeId:string, raceId:string) => outputRequest<PublicationInfo>(controls(storeId,raceId))
export const publishResults = (storeId:string, raceId:string, version:number, draft:PublicationDraft) =>
  outputRequest<PublicationInfo>(controls(storeId,raceId),outputBody('PUT',{
    ...draft,version,entries:draft.fields.photo ? draft.entries : draft.entries.map(row => ({...row,photo:null})),
  },publicationTooLarge))
export const withdrawResults = (storeId:string,raceId:string,version:number) =>
  outputRequest<PublicationInfo>(controls(storeId,raceId),outputBody('DELETE',{version}))
export const getFamilyPage = (storeId:string,raceId:string) => outputRequest<FamilyPage>(
  '/api/family/' + encodeURIComponent(storeId) + '/' + encodeURIComponent(raceId))

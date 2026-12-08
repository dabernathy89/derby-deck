import { Schema } from '@livestore/livestore'
import { displayName, photoValue, positiveInt } from './preparation-schema'

const familyFields = Schema.Struct({
  place:Schema.Boolean, number:Schema.Boolean, photo:Schema.Boolean, name:Schema.Literals(['none','initial','full']),
  den:Schema.Boolean, score:Schema.Boolean,
})
export type FamilyFields = typeof familyFields.Type
const label = Schema.String.check(Schema.isMaxLength(256))
const familyEntry = Schema.Struct({
  place:Schema.NullOr(positiveInt), number:positiveInt, photo:Schema.NullOr(photoValue), racer:displayName,
  den:label, score:Schema.NullOr(label),
})
export type FamilyEntry = typeof familyEntry.Type
const publication = Schema.Struct({
  version:Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), eventName:displayName, raceName:displayName,
  fields:familyFields, entries:Schema.Array(familyEntry), sourceRevision:Schema.String.check(Schema.isMinLength(1),Schema.isMaxLength(256)),
})
export type PublicationDraft = Omit<typeof publication.Type,'version'>
export const decodePublication = Schema.decodeUnknownSync(publication,{onExcessProperty:'error'})
export interface FamilyRow {
  place?:number|null; number?:number; photo?:string|null; name?:string; den?:string; score?:string|null
}
export interface FamilyPage { eventName:string; raceName:string; fields:FamilyFields; rows:FamilyRow[] }
export interface PublicationInfo {
  version:number; publishedAt:number|null; fields:FamilyFields|null; sourceRevision:string|null; url:string
}
function firstAndInitial(name: string) {
  const comma = name.indexOf(',')
  if (comma >= 0) {
    const surname = name.slice(0, comma).trim()
    const first = name.slice(comma + 1).trim().split(/\s+/u)[0]
    return [first, surname ? [...surname][0] + '.' : ''].filter(Boolean).join(' ')
  }
  const parts = name.trim().split(/\s+/u)
  if (parts.length < 2) return parts[0]!
  return parts[0] + ' ' + [...parts.at(-1)!][0] + '.'
}

/** The private preview and publication boundary both construct a new allowlisted row. */
export function makeFamilyPage(eventName:string,raceName:string,fields:FamilyFields,entries:readonly FamilyEntry[]): FamilyPage {
  return { eventName, raceName, fields, rows:entries.map(entry => {
    const row:FamilyRow = {}
    if (fields.place) row.place = entry.place
    if (fields.number) row.number = entry.number
    if (fields.photo) row.photo = entry.photo
    if (fields.name !== 'none') row.name = fields.name === 'full' ? entry.racer : firstAndInitial(entry.racer)
    if (fields.den) row.den = entry.den
    if (fields.score) row.score = entry.score
    return row
  }) }
}

import { Schema } from '@livestore/livestore'
import { displayName, identifier, photoValue, positiveInt } from './preparation-schema'

export const outputByteLimit = 16 * 1024 * 1024
export const displayTooLarge = 'The display exceeds the 16 MiB limit. Choose standings for one den or show On deck.'
export const publicationTooLarge = 'These results exceed the 16 MiB limit. Turn off car photos or select fewer fields, then publish again.'

const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const label = Schema.String.check(Schema.isMaxLength(256))
export const displayAssignment = Schema.Struct({
  raceId: identifier, content: Schema.Literals(['on-deck', 'standings']), denId: Schema.NullOr(identifier),
}).check(Schema.makeFilter(value => value.content === 'standings' || value.denId === null))
export type DisplayAssignment = typeof displayAssignment.Type

const row = Schema.Struct({
  number: positiveInt, racer: displayName, car: displayName, den: label, photo: Schema.NullOr(photoValue),
  lane: Schema.NullOr(positiveInt), place: Schema.NullOr(positiveInt), score: Schema.NullOr(label), tie: Schema.Boolean,
})
export type DisplayRow = typeof row.Type
export const displayFrame = Schema.Struct({
  raceName: displayName, group: label, heatNumber: Schema.NullOr(positiveInt), finishedHeats: count, totalHeats: count,
  state: Schema.Literals(['racing', 'between-heats', 'finished']), rows: Schema.Array(row),
})
export type DisplayFrame = typeof displayFrame.Type
export interface DisplayInfo {
  id: string
  name: string
  assignment: DisplayAssignment | null
  assignmentVersion: number
  revision: number
  lastSeen: number
  connected: boolean
}
export interface ScreenState {
  name: string | null
  code: string | null
  assignment: DisplayAssignment | null
  version: string
  frame?: DisplayFrame | null
  updatedAt: number | null
}
export const decodeDisplayAssignment = Schema.decodeUnknownSync(displayAssignment, { onExcessProperty:'error' })
export const decodeDisplayFrame = Schema.decodeUnknownSync(displayFrame, { onExcessProperty:'error' })

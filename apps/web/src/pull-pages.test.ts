import { EventSequenceNumber } from '@livestore/livestore'
import { SyncBackend } from '@livestore/common'
import { Effect, Option } from 'effect'
import { expect, it } from 'vitest'
import { contiguousPullPages, unknownEventNames } from './pull-pages'

function page(...numbers: number[]) {
  return {
    batch: numbers.map(n => ({
      eventEncoded: {
        seqNum: EventSequenceNumber.Global.make(n),
        parentSeqNum: EventSequenceNumber.Global.make(n - 1),
        name: 'v1.CarRegistered', args: {}, clientId: 'registration', sessionId: 'worker',
      },
      metadata: Option.none(),
    })),
    pageInfo: SyncBackend.pageInfoNoMore,
  }
}

it('applies overlapping history and live broadcasts once from the pull cursor', () => {
  const receive = contiguousPullPages(20)
  expect(Effect.runSync(receive(page(20, 21, 22)))).toEqual(page(21, 22))
  expect(Effect.runSync(receive(page(21, 22)))).toEqual(page())
  expect(Effect.runSync(receive(page(22, 23)))).toEqual(page(23))
})

it('requests a provider retry for a missing parent and resumes at the last complete page', () => {
  const receive = contiguousPullPages(20)
  expect(Effect.runSync(receive(page(21)))).toEqual(page(21))
  const failed = Effect.runSync(Effect.result(receive(page(22, 24))))
  expect(failed).toMatchObject({ _tag: 'Failure', failure: { _tag: 'IsOfflineError' } })
  expect(Effect.runSync(receive(page(22, 23, 24)))).toEqual(page(22, 23, 24))
})

it('names events from a newer app version once', () => {
  const known = (name: string) => name === 'v1.CarRegistered'
  expect(unknownEventNames(page(1, 2), known)).toEqual([])
  const newer = page(3, 4, 5)
  newer.batch[0]!.eventEncoded.name = 'v3.RacerRenamed'
  newer.batch[2]!.eventEncoded.name = 'v3.RacerRenamed'
  expect(unknownEventNames(newer, known)).toEqual(['v3.RacerRenamed'])
})

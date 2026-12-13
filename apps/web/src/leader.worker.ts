import { makeWorker } from '@livestore/adapter-web/worker'
import { makeWsSync } from '@livestore/sync-cf/client'
import { Effect, Option, Stream } from 'effect'
import { contiguousPullPages, unknownEventNames } from './pull-pages'
import { schema } from './schema'

const url = new URL('/api/sync', location.href)
url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
const cloud = makeWsSync({ url: url.href })

// Observe provider errors for the operator. LiveStore still owns retry and reconciliation.
const observedCloud: typeof cloud = (args) => cloud(args).pipe(Effect.map((backend) => {
  const announce = (message: string) => {
    const channel = new BroadcastChannel(`derby-deck:sync:${args.storeId}`)
    channel.postMessage(message)
    channel.close()
  }
  const report = (error: { _tag: string }) => Effect.sync(() => {
    if (error._tag === 'BackendIdMismatchError' || error._tag === 'UnknownError') announce(error._tag)
  })
  return {
    ...backend,
    pull: (cursor, options) => Stream.suspend(() => backend.pull(cursor, options).pipe(
      Stream.mapEffect(contiguousPullPages(Option.getOrUndefined(cursor)?.eventSequenceNumber ?? 0)),
      // Unknown events still stop this laptop (fail closed), but the operator learns why and what to do.
      Stream.tap((page) => Effect.sync(() => {
        if (unknownEventNames(page, name => schema.eventsDefsMap.has(name)).length) announce('NewerAppRequired')
      })),
      Stream.tapError((error) => report(error)),
    )),
    push: (...params) => backend.push(...params).pipe(Effect.tapError((error) => report(error))),
  }
}))

makeWorker({
  schema,
  sync: {
    backend: observedCloud,
    initialSyncOptions: { _tag: 'Skip' },
    onSyncError: 'ignore',
    onBackendIdMismatch: 'ignore',
  },
})

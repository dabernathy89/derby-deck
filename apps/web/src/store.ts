import { makePersistedAdapter } from '@livestore/adapter-web'
import SharedWorker from '@livestore/adapter-web/shared-worker?sharedworker'
import { createStorePromise, type Queryable } from '@livestore/livestore'
import { Effect, Stream } from 'effect'
import { onScopeDispose, shallowRef } from 'vue'
import { schema, type DerbyStore } from '@derby-deck/domain'
import Worker from './leader.worker?worker'

const adapter = makePersistedAdapter({
  storage: { type: 'opfs' },
  worker: Worker,
  sharedWorker: SharedWorker,
})

export async function openStore(storeId: string, signal: AbortSignal) {
  await navigator.storage.getDirectory()
  signal.throwIfAborted()
  const store = await createStorePromise({ schema, storeId, adapter, signal, disableDevtools: import.meta.env.PROD })
  if (store.storageMode !== 'persisted') {
    await store.shutdownPromise()
    throw new Error('Local storage is unavailable. Open the event in a browser profile that can retain files.')
  }
  return store
}

export function waitForLocalSave(store: DerbyStore, signal: AbortSignal) {
  return store.syncStatusStream().pipe(
    Stream.filter((status) => status.isSynced),
    Stream.take(1),
    Stream.runDrain,
    (effect) => Effect.runPromise(effect, { signal }),
  )
}

// vue-livestore 0.2.3 targets LiveStore 0.3. Keep the 0.5 binding to its public query API.
export function useRows<T>(store: DerbyStore, query: Queryable<T>) {
  const rows = shallowRef<T>(store.query(query))
  onScopeDispose(store.subscribe(query, (next) => { rows.value = next }))
  return rows
}

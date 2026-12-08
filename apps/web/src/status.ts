import { EventSequenceNumber } from '@livestore/livestore'
import type { DerbyStore } from '@derby-deck/domain'
import { Effect, Stream } from 'effect'
import { computed, onScopeDispose, ref } from 'vue'

export function useRaceStatus(store: DerbyStore, onConfirmed: () => void) {
  const local = ref(store.syncStatus())
  onScopeDispose(store.subscribeSyncStatus((status) => { local.value = status }))

  const connected = ref(false)
  const confirmed = ref(0)
  const networkError = ref(false)
  const controller = new AbortController()
  const signal = controller.signal
  const network = Stream.concat(Stream.fromEffect(store.networkStatus), store.networkStatus.changes)
  void network.pipe(
    Stream.runForEach((status) => Effect.sync(() => { connected.value = status.isConnected })),
    (effect) => Effect.runPromise(effect, { signal }),
  ).catch(() => { if (!signal.aborted) networkError.value = true })

  // In 0.5.1 this public stream reads the leader's backend-confirmed event log.
  // syncStatus alone only acknowledges the session's durable local leader.
  void store.eventsStream().pipe(
    Stream.runForEach((event) => Effect.sync(() => {
      local.value = store.syncStatus()
      confirmed.value = event.seqNum.global
      networkError.value = false
      onConfirmed()
    })),
    (effect) => Effect.runPromise(effect, { signal }),
  ).catch(() => { if (!signal.aborted) networkError.value = true })
  onScopeDispose(() => controller.abort())

  // A status notification can precede the final local leader acknowledgement.
  // Read back that acknowledgement while a write is pending, including offline.
  const checkPending = window.setInterval(() => {
    if (!local.value.isSynced) local.value = store.syncStatus()
  }, 500)
  onScopeDispose(() => clearInterval(checkPending))
  const cloudStatus = computed(() => {
    if (networkError.value) return 'Sync needs attention'
    if (!connected.value) return 'Waiting for cloud connection'
    if (!local.value.isSynced || confirmed.value < EventSequenceNumber.Client.fromString(local.value.localHead).global) {
      return 'Waiting to sync'
    }
    return 'Synced'
  })
  return {
    refreshLocal: () => { local.value = store.syncStatus() },
    localStatus: computed(() => local.value.isSynced ? 'Saved on this device' : 'Saving on this device'),
    cloudStatus,
    confirmed,
  }
}

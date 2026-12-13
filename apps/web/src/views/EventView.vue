<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { initializeEvent, initializeRehearsal, type DerbyStore } from '@derby-deck/domain'
import { newEvent, useSession } from '../access'
import { rememberName, saveGrant, validId } from '../permissions'
import { openStore, waitForLocalSave } from '../store'
import EventWorkspace from './EventWorkspace.vue'

const props = defineProps<{ storeId: string }>()
const { grant, state } = useSession(props.storeId)
const store = shallowRef<DerbyStore>()
const failure = ref('')
const syncIssue = ref<'mismatch' | 'error' | 'newer-app' | ''>('')
const permitted = computed(() => validId.test(props.storeId) && !!grant.value?.role)
const observer = new BroadcastChannel('derby-deck:sync:' + props.storeId)
observer.onmessage = (message) => {
  if (message.data === 'NewerAppRequired') {
    syncIssue.value = 'newer-app'
  } else if (syncIssue.value === 'newer-app') {
    return
  } else if (message.data === 'BackendIdMismatchError') {
    syncIssue.value = 'mismatch'
  } else if (message.data === 'UnknownError' && !syncIssue.value) {
    syncIssue.value = 'error'
  }
}
onScopeDispose(() => observer.close())

watch(permitted, async (allowed, _, onCleanup) => {
  if (!allowed) return
  const controller = new AbortController()
  onCleanup(() => {
    store.value = undefined
    controller.abort()
  })
  try {
    const opened = await openStore(props.storeId, controller.signal)
    if (controller.signal.aborted) return
    const draft = newEvent.value
    if (draft?.id === props.storeId && grant.value?.role === 'operator') {
      await saveGrant(grant.value, props.storeId)
      if (controller.signal.aborted) return
      if (draft.kind === 'rehearsal') initializeRehearsal(opened, draft.name)
      else initializeEvent(opened, draft.name, draft.kind)
      await waitForLocalSave(opened, controller.signal)
      await rememberName(props.storeId, draft.name)
      if (controller.signal.aborted) return
      newEvent.value = null
    }
    store.value = opened
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error('Unable to open event storage', error)
      failure.value = 'Derby Deck couldn’t open this event on this device. Try reopening the event.'
    }
  }
}, { immediate: true })
</script>

<template>
  <p v-if="!validId.test(storeId)" role="alert">This event link is invalid.</p>
  <p v-else-if="state === 'storage-error'" role="alert" class="notice">This device can’t save race results. Use another device to run the race.</p>
  <p v-else-if="failure" role="alert" class="notice">{{ failure }}</p>
  <template v-else-if="permitted && store && grant">
    <p v-if="state === 'expired'" class="notice">Sign in to resume cloud sync. <a href="/api/reauthorize" target="_blank" rel="noopener">Sign in</a></p>
    <p v-if="syncIssue === 'newer-app'" role="alert" class="notice" data-testid="newer-app">Another laptop is using a newer version of Derby Deck, so this laptop has stopped syncing. Close every Derby Deck tab and window on this laptop, then reopen the event to update.</p>
    <p v-if="syncIssue === 'mismatch'" role="status" class="notice">Cloud history changed. Local records are retained. Keep this device available for recovery.</p>
    <EventWorkspace :store="store" :grant="grant" :sync-issue="syncIssue" :expired="state === 'expired'" @confirmed="syncIssue === 'error' && (syncIssue = '')" />
  </template>
  <p v-else-if="state === 'denied'" class="notice">Your account does not have access to this event.</p>
  <p v-else-if="!permitted && state === 'expired'" class="notice"><a href="/api/reauthorize" target="_blank" rel="noopener">Sign in to open this event</a></p>
  <p v-else-if="!permitted && state === 'offline'" class="notice">Connect to open this event on this device for the first time.</p>
  <p v-else role="status">Opening event…</p>
</template>

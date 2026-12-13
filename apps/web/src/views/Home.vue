<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import { newEvent, useSession } from '../access'
import { bookmarks, type Bookmark } from '../permissions'
import { storageAvailable } from '../device'
import Readiness from '../Readiness.vue'

const router = useRouter()
const { grant, state } = useSession()
const name = ref('')
const kind = ref<'pack' | 'district' | 'rehearsal'>('pack')
const known = ref<Bookmark[]>([])
watch(grant, async (session, _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  if (!session) { known.value = []; return }
  const list = await bookmarks(session.namespace)
  if (current) known.value = list
}, { immediate: true })

function create() {
  if (grant.value?.role !== 'operator' || !name.value.trim() || storageAvailable.value !== true || state.value === 'storage-error') return
  const id = grant.value.namespace + '_' + crypto.randomUUID()
  newEvent.value = { id, name: name.value.trim(), kind: kind.value }
  void router.push('/events/' + id)
}
</script>

<template>
  <div class="page-heading"><h1>Events</h1><Readiness v-if="state !== 'storage-error'" :role="grant?.role" /></div>
  <div class="home-grid">
    <section class="card">
      <h2>Events on this device</h2>
      <ul v-if="known.length" class="event-list">
        <li v-for="event in known" :key="event.id"><RouterLink :to="'/events/' + event.id">{{ event.name }}</RouterLink></li>
      </ul>
      <p v-else class="muted">No events have been opened on this device.</p>
    </section>
    <section class="card">
      <h2>Create event</h2>
      <form @submit.prevent="create">
        <label for="event-name">Event name</label>
        <InputText id="event-name" v-model="name" required maxlength="120" autocomplete="off" />
        <label for="event-kind">Event type</label>
        <select id="event-kind" v-model="kind"><option value="pack">Pack</option><option value="district">District</option><option value="rehearsal">Rehearsal with sample cars</option></select>
        <Button type="submit" class="primary" label="Create event" :disabled="grant?.role !== 'operator' || storageAvailable !== true || state === 'storage-error'" />
      </form>
      <p v-if="state === 'storage-error' || storageAvailable === false" role="alert" class="notice">This device can’t save race results. Use another device to run the race.</p>
      <p v-if="state === 'expired'"><a href="/api/reauthorize" target="_blank" rel="noopener">Sign in to sync</a></p>
      <p v-if="!grant && state === 'offline'" class="notice">Connect to prepare this device before creating its first event.</p>
      <p v-if="grant && grant.role !== 'operator'" class="notice">Event creation requires operator access.</p>
    </section>
  </div>
</template>

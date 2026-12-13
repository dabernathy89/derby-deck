<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { tables, type DerbyStore, type DisplayAssignment, type DisplayInfo } from '@derby-deck/domain'
import { assignDisplay, listDisplays, pairDisplay } from '../displays'
import { messageFor, useRoster } from '../roster'
import { useRows } from '../store'
import '../roster.css'

const props = defineProps<{ store: DerbyStore; writable: boolean; presenterError?: string }>()
const races = useRows(props.store, tables.races)
const { denOptions } = useRoster(props.store)
const devices = ref<DisplayInfo[]>([])
const screenUrl = ref('')
const view = ref<'list'|'pair'|'assign'>('list')
const name = ref('')
const code = ref('')
const selected = ref<DisplayInfo>()
const raceId = ref('')
const content = ref<DisplayAssignment['content']>('on-deck')
const denId = ref('')
const error = ref('')
const notice = ref('')
const online = ref(true)
const loading = ref(true)
const busy = ref(false)
const canAssign = computed(() => props.writable && raceId.value && selected.value)
let stopped = false
let pending: Promise<void> | undefined
let clock: ReturnType<typeof setTimeout>
function pausePolling() { clearTimeout(clock) }
function refresh() {
  if (pending) return pending
  pausePolling()
  pending = listDisplays(props.store.storeId).then(list => {
    if (stopped) return
    devices.value = list.displays
    screenUrl.value = list.screenUrl
    online.value = true
  }).catch(() => { if (!stopped) online.value = false }).finally(() => {
    loading.value = false
    pending = undefined
    if (!stopped) clock = setTimeout(refresh, 3000)
  })
  return pending
}
onMounted(refresh)
onScopeDispose(() => { stopped = true; pausePolling() })
function create() { code.value = ''; name.value = ''; view.value = 'pair'; error.value = ''; notice.value = '' }
function change(display: DisplayInfo) {
  selected.value = display
  raceId.value = display.assignment?.raceId || races.value[0]?.id || ''
  denId.value = display.assignment?.denId || ''
  content.value = display.assignment?.content || 'on-deck'
  error.value = ''
  notice.value = ''
  view.value = 'assign'
}
function label(assignment: DisplayAssignment | null) {
  if (!assignment) return 'Unassigned'
  if (assignment.content === 'on-deck') return 'On deck'
  const den = denOptions.value.find(den => den.id === assignment.denId)
  return 'Standings · ' + (den?.label || 'All cars')
}
function seen(time: number) {
  return new Date(time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
}
async function submit() {
  if (busy.value || !props.writable) return
  busy.value = true
  error.value = ''
  try {
    if (view.value === 'pair') {
      await pairDisplay(props.store.storeId,code.value,name.value.trim())
      notice.value = name.value.trim() + ' added.'
    } else if (selected.value && canAssign.value) {
      await assignDisplay(props.store.storeId, selected.value, {raceId:raceId.value,content:content.value,denId:content.value === 'standings' ? denId.value || null : null})
      notice.value = 'Assignment updated for ' + selected.value.name + '.'
    }
    // Let any read that preceded the mutation finish before reading the new assignment.
    if (pending) await pending
    await refresh()
    view.value = 'list'
  } catch (cause) {
    error.value = messageFor(cause)
    await refresh()
    if (selected.value) selected.value = devices.value.find(device => device.id === selected.value?.id)
  } finally { busy.value = false }
}
</script>

<template>
  <div class="prep-workspace">
    <p v-if="presenterError" class="notice" role="status">{{ presenterError }}</p>
    <p v-if="!online" role="status" class="notice">Display status is unavailable. Reconnect to update displays. <button class="text-button" @click="refresh">Retry</button></p>
    <p v-if="error" class="notice" role="alert">{{ error }}</p><p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="view === 'list'">
      <div class="section-heading"><div><p class="muted">Show</p><h1>Displays</h1><p>{{ online && !loading ? (devices.length + (devices.length === 1 ? ' display' : ' displays')) : '' }}</p></div>
        <div class="actions"><a v-if="screenUrl" :href="screenUrl" target="_blank" rel="noopener">Display link</a><button v-if="writable" class="primary" @click="create">Add display</button></div></div>
      <p v-if="loading" role="status">Loading displays…</p>
      <section v-else-if="online && !devices.length" class="card"><h2>No displays paired</h2><p>Open the display link on the TV or projector to get its code.</p></section>
      <div v-else-if="devices.length" class="card prep-table-scroll"><table><thead><tr><th>Display</th><th>Race</th><th>Showing</th><th>Connection</th><th>Assignment</th></tr></thead>
        <tbody><tr v-for="device in devices" :key="device.id"><th scope="row">{{ device.name }}</th><td>{{ races.find(race => race.id === device.assignment?.raceId)?.name || '—' }}</td><td>{{ label(device.assignment) }}</td>
          <td><span class="state-chip" :class="{checked:device.connected && online}">{{ online ? (device.connected ? 'Connected' : 'Disconnected') : 'Unknown' }}</span><small>{{ device.connected ? 'Last connected' : 'Not connected since' }} {{ seen(device.lastSeen) }}</small></td>
          <td><button v-if="writable" class="secondary" :aria-label="'Change ' + device.name" @click="change(device)">Change</button><span v-else>View only</span></td></tr></tbody></table>
      </div>
    </template>
    <section v-else-if="view === 'pair'" class="card display-form"><h1>Add a display</h1>
      <form @submit.prevent="submit">
        <label for="display-code">Code shown on the display</label><input id="display-code" v-model="code" autofocus required maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false" />
        <label for="display-name">Display name</label><input id="display-name" v-model="name" maxlength="120" required />
        <div class="actions"><button type="submit" class="primary" :disabled="busy">Add display</button><button type="button" class="secondary" @click="view='list';error=''">Cancel</button></div>
      </form>
    </section>
    <section v-else-if="selected" class="card display-form"><p class="muted">Show · Displays</p><h1>{{ selected.name }}</h1>
      <p>{{ online ? (devices.find(row => row.id === selected?.id)?.connected ? 'Connected' : 'Disconnected') : 'Connection unknown' }}</p>
      <form @submit.prevent="submit"><label for="display-race">Race</label><select id="display-race" v-model="raceId" required><option value="" disabled>Choose a race</option><option v-for="race in races" :key="race.id" :value="race.id">{{ race.name }}</option></select>
        <fieldset><legend>Show</legend><div class="row-choices"><label class="inline-check"><input v-model="content" type="radio" value="on-deck" />On deck</label><label class="inline-check"><input v-model="content" type="radio" value="standings" />Standings</label></div></fieldset>
        <div v-if="content === 'standings'" class="field"><label for="standings-den">Standings for</label><select id="standings-den" v-model="denId"><option value="">All cars</option><option v-for="den in denOptions" :key="den.id" :value="den.id">{{ den.label }}</option></select></div>
        <p v-if="!races.length" class="notice">Add a race in event setup before assigning this display.</p>
        <div class="actions"><button type="submit" class="primary" :disabled="busy || !canAssign">Show on {{ selected.name }}</button><button type="button" class="secondary" @click="view='list';error=''">Cancel</button></div>
      </form>
    </section>
  </div>
</template>
<style scoped>
small { display: block; margin-top: 4px; color: var(--color-ink-muted); }
.display-form { max-width: 740px; }
@media(max-width:640px) {
  table thead { position: absolute; clip-path: inset(50%); }
  table tr { display: grid; grid-template-columns: 1fr auto; padding: 12px 0; border-bottom: 1px solid var(--color-border); gap: 6px; }
  table td,table th { border: 0; padding: 0; grid-column: 1; }
  table td:last-child { grid-column: 2; grid-row: 1 / 4; }
}
</style>

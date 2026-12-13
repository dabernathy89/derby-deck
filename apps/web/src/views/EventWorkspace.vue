<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { tables, type DerbyStore } from '@derby-deck/domain'
import { rememberName, type Grant } from '../permissions'
import { useRows } from '../store'
import { useRaceStatus } from '../status'
import { useResultReceipts } from '../result-receipts'
import Readiness from '../Readiness.vue'
import RaceView from './RaceView.vue'
import TrackRaceView from './TrackRaceView.vue'
import ExportView from './ExportView.vue'
import AwardsView from './AwardsView.vue'
import PublishView from './PublishView.vue'
import StandingsView from './StandingsView.vue'
import DisplayManager from './DisplayManager.vue'
import { useDisplayPresenter } from '../displays'
import { provideTrackTimer } from '../track-timer'
import { makeDisplayFrame } from '../display-frame'
import SetupView from './SetupView.vue'
import RosterView from './RosterView.vue'
import CheckInView from './CheckInView.vue'
import EntriesView from './EntriesView.vue'

const props = defineProps<{ store: DerbyStore; grant: Grant; syncIssue: '' | 'mismatch' | 'error'; expired: boolean }>()
const emit = defineEmits<{ confirmed: [] }>()
const event = useRows(props.store, tables.events.first())
const races = useRows(props.store, tables.races)
const heats = useRows(props.store, tables.heats)
const route = useRoute()
const base = '/events/' + props.store.storeId
const section = computed(() => String(route.params.section || 'setup'))
const selectedRace = computed(() => races.value.find(r => r.id === route.query.race) ?? races.value[0])
const rehearsal = computed(() => event.value?.kind === 'rehearsal' && !route.params.section)
const writable = computed(() => props.grant.role === 'operator')
const groups = ['Event', 'Races', 'Show', 'Results'] as const
const availableGroups = computed(() => groups.filter(group => group !== 'Races' || races.value.length > 0))
const menu = ref(false)
const menuGroup = ref<'all' | typeof groups[number]>('all')
const navigation = ref<HTMLElement>()
const workspace = ref<HTMLElement>()
let menuTrigger: HTMLElement | null = null
async function openMenu(group: typeof menuGroup.value, click: MouseEvent) {
  menuTrigger = click.currentTarget as HTMLElement
  menu.value = !(menu.value && menuGroup.value === group)
  menuGroup.value = group
  if (!menu.value) return
  await nextTick()
  const links = Array.from(navigation.value?.querySelectorAll<HTMLAnchorElement>('a') || [])
  links.find(link => link.getClientRects().length)?.focus()
}
function dismissMenu() {
  if (!menu.value) return
  menu.value = false
  menuTrigger?.focus()
}
async function focusPage() {
  await nextTick()
  const heading = workspace.value?.querySelector<HTMLElement>('h1')
  if (!heading) return
  heading.tabIndex = -1
  heading.focus()
}
function samePage(event: MouseEvent) {
  if (menu.value && event.target instanceof Element && event.target.closest('a[aria-current="page"]')) {
    menu.value = false
    void focusPage()
  }
}
const statusOpen = ref(false)
const copied = ref('')
const eventLinks = [['setup','Setup'],['roster','Roster'],['check-in','Check-in'],['entries','Entries']] as const
const resultLinks = [['standings','Standings'],['awards','Awards'],['export','Export'],['publish','Publish']] as const
const currentTitle = computed(() => [...eventLinks,...resultLinks,['displays','Displays']].find(([key]) => key === section.value)?.[1] ?? selectedRace.value?.name ?? 'Event')
const { localStatus, cloudStatus, refreshLocal, confirmed } = useRaceStatus(props.store, () => emit('confirmed'))
const receiptStatus = useResultReceipts(props.store, computed(()=>writable.value && !!event.value && event.value.kind!=='rehearsal'), localStatus)
const sharing = computed(() => props.expired ? 'Sign in to share results' : props.syncIssue === 'mismatch' ? 'Cloud history changed' : props.syncIssue ? 'Sync needs attention' : cloudStatus.value)
const publishedRevision = computed(()=>sharing.value==='Synced' ? confirmed.value : null)
const {error:displayError} = useDisplayPresenter(props.store,writable,publishedRevision,assignment=>makeDisplayFrame(props.store,assignment))
watch(() => route.fullPath, () => { menu.value = false; statusOpen.value = false; void focusPage() })
watch(event, value => { if (value) void rememberName(props.store.storeId, value.name) }, { immediate:true })
// One timer connection for the whole event; rehearsals start on the simulator, real events with no timer.
const timer = provideTrackTimer()
watch(() => event.value?.kind, kind => { if (kind === 'rehearsal' && timer.kind.value === 'none') void timer.selectSimulator() }, { immediate:true })
function progress(id: string) {
  const list = heats.value.filter(h => h.raceId === id)
  return list.length ? list.filter(h => h.status === 'finished').length + ' of ' + list.length + ' heats' : 'No schedule'
}
async function copy() {
  const url = new URL(base, location.origin).href
  try { await navigator.clipboard.writeText(url); copied.value = 'Event link copied.' }
  catch { copied.value = url }
}
</script>

<template>
  <div v-if="!event" class="card"><h1>Opening event</h1><p role="status">{{ sharing }}</p></div>
  <template v-else-if="rehearsal">
    <header class="appbar"><div class="bar-inner"><RouterLink class="brand" to="/">Derby Deck</RouterLink><RouterLink class="events-link" :to="base+'/setup'">Event setup</RouterLink></div></header>
    <div class="legacy-workspace"><RaceView v-bind="props" @confirmed="emit('confirmed')" /></div>
  </template>
  <template v-else>
    <header class="workspace-header">
      <RouterLink to="/" class="brand">Derby Deck</RouterLink>
      <button class="menu-trigger" :aria-expanded="menu" aria-controls="workspace-nav" @click="openMenu('all',$event)">☰ {{ currentTitle }}</button>
      <span class="header-name" data-testid="event-title">{{ event.name }}</span>
      <button class="sync-toggle" :class="{pending:sharing!=='Synced'}" :aria-label="sharing + '. Sync details'" :aria-expanded="statusOpen" @click="statusOpen = !statusOpen">{{ sharing === 'Synced' ? '✓' : sharing.startsWith('Waiting') ? '↑' : '!' }}</button>
      <div v-if="statusOpen" class="sync-panel card">
        <h2>Device status</h2><p v-if="displayError" class="notice" role="status">{{ displayError }}</p><p data-testid="sync-status" role="status">{{ localStatus }} · {{ sharing }}</p>
        <p v-if="receiptStatus" data-testid="peer-receipts">{{ receiptStatus }}</p>
        <Readiness :role="grant.role" /><p v-if="!writable">View only</p>
        <button class="secondary" @click="copy">Copy event link</button><p role="status">{{ copied }}</p>
      </div>
    </header>
    <div class="workspace-body">
      <nav id="workspace-nav" ref="navigation" class="workspace-nav" @keydown.esc.prevent="dismissMenu" @click="samePage" :class="{ open: menu }" aria-label="Event navigation">
        <div v-show="!menu || menuGroup==='all' || menuGroup==='Event'"><h2>Event</h2>
        <RouterLink v-for="[key,label] in eventLinks" :key="key" :to="base+'/'+key" :aria-current="key === section ? 'page' : undefined">{{ label }}</RouterLink>
        </div>
        <div v-if="races.length" v-show="!menu || menuGroup==='all' || menuGroup==='Races'"><h2>Races</h2>
        <RouterLink v-for="r in races" :key="r.id" :to="{path:base+'/race',query:{race:r.id}}" :aria-current="section==='race' && r.id===selectedRace?.id ? 'page' : undefined">{{ r.name }}<small>{{ progress(r.id) }}</small></RouterLink>
        </div>
        <div v-show="!menu || menuGroup==='all' || menuGroup==='Show'"><h2>Show</h2><RouterLink :to="base+'/displays'" :aria-current="section==='displays'?'page':undefined">Displays</RouterLink></div>
        <div v-show="!menu || menuGroup==='all' || menuGroup==='Results'"><h2>Results</h2><RouterLink v-for="[key,label] in resultLinks" :key="key" :to="base+'/'+key" :aria-current="section===key?'page':undefined">{{ label }}</RouterLink></div>
      </nav>
      <section class="workspace-content" ref="workspace">
        <SetupView v-if="section==='setup'" :store="store" :writable="writable" @changed="refreshLocal" />
        <RosterView v-else-if="section==='roster'" :store="store" :writable="writable" @changed="refreshLocal" />
        <CheckInView v-else-if="section==='check-in'" :store="store" :writable="writable" @changed="refreshLocal" />
        <EntriesView v-else-if="section==='entries'" :store="store" :writable="writable" :race-id="selectedRace?.id" @changed="refreshLocal" />
        <AwardsView v-else-if="section==='awards'" :store="store" :writable="writable" :operator="grant.operator ?? grant.namespace" @changed="refreshLocal" />
        <ExportView v-else-if="section==='export'" :store="store" :writable="writable" :race-id="selectedRace?.id" @changed="refreshLocal" />
        <PublishView v-else-if="section==='publish'" :store="store" :writable="writable" :race-id="selectedRace?.id" />
        <StandingsView v-else-if="section==='standings'" :store="store" :race-id="selectedRace?.id" />
        <DisplayManager v-else-if="section==='displays'" :presenter-error="displayError" :store="store" :writable="writable" />
        <TrackRaceView v-else-if="section==='race' && selectedRace" :key="selectedRace.id" :store="store" :race-id="selectedRace.id" :operator="grant.operator ?? grant.namespace" :sharing="sharing" :saved-locally="localStatus.startsWith('Saved')" :writable="writable" :practice="event?.kind === 'rehearsal'" @changed="refreshLocal" />
        <p v-else>Page unavailable. <RouterLink :to="base+'/setup'">Open event setup</RouterLink></p>
      </section>
    </div>
    <nav class="phone-sections" aria-label="Sections">
      <button v-for="group in availableGroups" :key="group" aria-controls="workspace-nav" :aria-expanded="menu && menuGroup===group" @click="openMenu(group,$event)">{{ group }}</button>
    </nav>
  </template>
</template>

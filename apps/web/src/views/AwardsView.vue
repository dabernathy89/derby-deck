<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { awardGroups, confirmAwards, standingsData$, tables, type AwardGroup, type DerbyStore } from '@derby-deck/domain'
import { useRows } from '../store'
import { showDate } from '../race-results'

const props = defineProps<{ store: DerbyStore; writable: boolean; operator: string }>()
const emit = defineEmits<{ changed: [] }>()
const data = useRows(props.store, standingsData$)
const saved = useRows(props.store, tables.awardConfirmations)
const groups = computed(() => awardGroups(data.value, saved.value))
const section = ref<'groups' | 'detail' | 'announcer'>('groups')
const selected = ref({ raceId:'', denId:null as string | null })
const group = computed(() => groups.value.find(row => row.raceId === selected.value.raceId && row.denId === selected.value.denId))
const reviewedBasis = ref('')
const title = ref<HTMLElement>()
const error = ref('')
const message = ref('')
const confirmedCount = computed(() => groups.value.filter(group => group.confirmed).length)
async function navigate(where: typeof section.value) {
  section.value = where
  error.value = ''
  message.value = ''
  await nextTick()
  title.value?.focus()
}
function open(group: AwardGroup) {
  selected.value = { raceId:group.raceId, denId:group.denId }
  reviewedBasis.value = group.basis
  void navigate('detail')
}
function confirm() {
  if (!group.value || !props.writable || reviewedBasis.value !== group.value.basis) return
  try {
    confirmAwards(props.store, group.value, props.operator)
    emit('changed')
    error.value = ''
    message.value = 'Awards confirmed for ' + group.value.name + '.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Review the award group and try again.' }
}
function ordinal(place: number) {
  const n = place % 100
  return `${place}${n >= 11 && n <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'}[place % 10] ?? 'th')}`
}
function status(item: AwardGroup) {
  if (!item.limit) return 'Awards disabled in race settings'
  if (item.conflicts) return `${item.conflicts} ${item.conflicts === 1 ? 'heat needs' : 'heats need'} a result decision`
  if (item.pending) return `${item.pending} ${item.pending === 1 ? 'heat' : 'heats'} without results`
  if (!item.ready) return 'Waiting for heat results'
  if (item.confirmed) return 'Confirmed'
  return item.confirmation ? 'Results changed · Review awards' : 'Ready to confirm'
}
</script>

<template>
  <header class="workspace-title section-heading"><div><p class="muted">{{ section === 'groups' ? 'Results' : 'Awards' }}</p>
    <h1 ref="title" tabindex="-1">{{ section === 'groups' ? 'Awards' : section === 'announcer' ? 'Announcer list' : group?.name || 'Award group' }}</h1>
    <p v-if="section !== 'detail'">{{ groups.length }} award groups · {{ confirmedCount }} confirmed</p>
    <p v-else-if="group">{{ group.limit }} {{ group.limit === 1 ? 'award' : 'awards' }} · {{ group.winners.length }} {{ group.winners.length === 1 ? 'car' : 'cars' }}</p></div>
    <div class="actions"><button v-if="section === 'groups'" class="secondary" @click="navigate('announcer')">Announcer list</button>
      <button v-else class="secondary" @click="navigate('groups')">Back to award groups</button>
      <button v-if="section === 'detail' && group && group.ready && !group.confirmed && writable && reviewedBasis === group.basis" class="primary" @click="confirm">{{ group.confirmation ? 'Confirm updated places' : 'Confirm ' + group.name }}</button></div>
  </header>
  <p v-if="message" role="status">{{ message }}</p><p v-if="error" role="alert" class="notice">{{ error }}</p>
  <section v-if="section === 'groups'" class="card awards-table">
    <p v-if="!groups.length">No award groups configured. Set the number of speed awards in event setup.</p>
    <table v-else><thead><tr><th>Award group</th><th>Awards</th><th>Status</th><th><span class="sr-only">Action</span></th></tr></thead>
      <tbody><tr v-for="item in groups" :key="item.raceId + '/' + item.denId"><th scope="row">{{ item.name }}</th><td>{{ item.limit }} · {{ item.winners.length }} cars</td>
        <td>{{ status(item) }}</td><td><button class="text-button" :aria-label="'Open ' + item.name" @click="open(item)">Open</button></td></tr></tbody></table>
  </section>
  <template v-else-if="section === 'detail' && group">
    <p class="notice" v-if="!group.confirmed">{{ status(group) }}<span v-if="!group.ready && (group.pending || group.conflicts)">. Review the race screen before confirming this group.</span></p>
    <p v-if="group.confirmed && group.confirmation">Confirmed by {{ group.confirmation.operator }} · {{ showDate(group.confirmation.confirmedAt) }}</p>
    <p v-if="group.ready && !group.confirmed && reviewedBasis !== group.basis" role="alert" class="notice">The award places changed while this group was open.
      <button class="text-button" @click="reviewedBasis = group.basis">Review updated places</button></p>
    <section class="card"><h2>Award places</h2>
      <ul class="award-places"><li v-for="row in group.winners" :key="row.carId"><strong>{{ ordinal(row.place) }}{{ row.tied ? ' (tie)' : '' }}</strong><span><strong>#{{ row.number }} {{ row.racerName }}</strong><small>{{ [row.denName, row.carName].filter(Boolean).join(' · ') }}</small><small v-if="row.standingsPlace !== row.place">{{ ordinal(row.standingsPlace) }} in standings</small></span></li></ul>
      <p v-if="group.winners.length === 0">No eligible car has a result.</p><p v-else-if="group.ready && group.winners[group.winners.length - 1]!.place < group.limit">No other eligible car has a result.</p>
    </section>
    <section v-if="group.skipped.length" class="card award-section"><h2>Racers with an award</h2><ul class="award-places"><li v-for="row in group.skipped" :key="row.carId"><strong>{{ ordinal(row.standingsPlace) }} in standings</strong><span>#{{ row.number }} {{ row.racerName }}<small>{{ row.reason }}</small></span></li></ul></section>
    <details v-if="group.confirmation && !group.confirmed" class="card award-section"><summary>Previously confirmed places</summary><ul><li v-for="row in group.confirmation.winners" :key="row.carId">{{ ordinal(row.place) }}{{ row.tied ? ' (tie)' : '' }} · #{{ row.number }} {{ row.racerName }}</li></ul></details>
  </template>
  <template v-else-if="section === 'announcer'">
    <p v-if="!groups.length" class="card">No award groups configured.</p>
    <section v-for="item in groups" :key="item.raceId + '/' + item.denId" class="card award-section"><h2>{{ item.name }}</h2>
      <template v-if="item.confirmed && item.confirmation"><ul class="award-places"><li v-for="row in item.confirmation.winners" :key="row.carId"><strong>{{ ordinal(row.place) }}{{ row.tied ? ' (tie)' : '' }}</strong><span>#{{ row.number }} {{ row.racerName }}</span></li></ul><p v-if="!item.confirmation.winners.length">No awards in this group.</p></template>
      <p v-else>{{ item.confirmation ? 'Results changed · Awaiting confirmation' : 'Not confirmed' }}</p>
    </section>
  </template>
</template>

<style scoped>
.awards-table th,.awards-table td {padding:12px 8px;}.award-places {list-style:none;margin:0;padding:0;}.award-places li {display:grid;grid-template-columns:minmax(80px,16%) 1fr;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--color-border);}.award-places li:last-child{border:0;}.award-places small{display:block;color:var(--color-ink-muted);}.award-section{margin-top:16px;}.award-section summary{color:var(--color-action);cursor:pointer;}
@media(max-width:640px){.awards-table table,.awards-table tbody,.awards-table td,.awards-table th{display:block;}.awards-table thead{position:absolute;clip-path:inset(50%);}.awards-table tr{display:grid;grid-template-columns:1fr auto;align-items:center;padding:10px 0;border-bottom:1px solid var(--color-border);}.awards-table th,.awards-table td{padding:3px;border:0;grid-column:1;}.awards-table td:last-child{grid-column:2;grid-row:1/4;}.award-places li{grid-template-columns:76px 1fr;}}
</style>

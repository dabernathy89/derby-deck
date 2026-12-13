<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { applyEntryChange, previewEntryChange, tables, type DerbyStore } from '@derby-deck/domain'
import { useRows } from '../store'
import { messageFor, useRoster } from '../roster'
import CarPhoto from '../components/CarPhoto.vue'
import EntryImpactReview from '../components/race/EntryImpactReview.vue'
import '../roster.css'

const props = defineProps<{ store: DerbyStore; writable: boolean; raceId?: string }>()
const emit = defineEmits<{ changed: [] }>()
const { district, roster } = useRoster(props.store)
const races = useRows(props.store, tables.races)
const entries = useRows(props.store, tables.entries)
const selected = ref(props.raceId || '')
const race = computed(() => races.value.find(item => item.id === selected.value) || races.value[0])
const statuses = [{id: 'entered', name: 'Entered'}, {id: 'available', name: 'Checked in, not entered'}, {id: 'withdrawn', name: 'Withdrawn'}] as const
type EntryStatus = typeof statuses[number]['id']
const filter = ref<EntryStatus>('entered')
const grouping = ref<'packden' | 'den' | 'none'>(district.value ? 'packden' : 'none')
const failure = ref('')
const message = ref('')
const preview = ref<ReturnType<typeof previewEntryChange> | null>(null)
watch(() => props.raceId, id => { if (id) choose(id) })
const activeEntries = computed(() => entries.value.filter(entry => !entry.withdrawn))
const raceCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const entry of activeEntries.value) counts.set(entry.raceId, (counts.get(entry.raceId) || 0) + 1)
  return counts
})
const checkedCars = computed(() => {
  const selectedEntries = new Map(entries.value.filter(entry => entry.raceId === race.value?.id).map(entry => [entry.carId, entry]))
  const otherRaces = new Map<string, string[]>()
  const raceNames = new Map(races.value.map(item => [item.id, item.name]))
  for (const entry of activeEntries.value) {
    if (entry.raceId === race.value?.id) continue
    const names = otherRaces.get(entry.carId) || []
    names.push(raceNames.get(entry.raceId)!)
    otherRaces.set(entry.carId, names)
  }
  return roster.value.filter(car => car.number !== null).map(car => {
    const entry = selectedEntries.get(car.id)
    const status: EntryStatus = !entry ? 'available' : entry.withdrawn ? 'withdrawn' : 'entered'
    return { ...car, status, others: (otherRaces.get(car.id) || []).join(', ') }
  }).sort((a, b) => a.number! - b.number!)
})
const counts = computed(() => {
  const summary = { entered: 0, available: 0, withdrawn: 0 }
  for (const car of checkedCars.value) summary[car.status]++
  return summary
})
const groups = computed(() => {
  const grouped = new Map<string, typeof checkedCars.value>()
  for (const car of checkedCars.value.filter(item => item.status === filter.value)) {
    const key = grouping.value === 'none' ? '' : grouping.value === 'packden' ? car.racer.group : car.racer.den || 'No den assigned'
    const list = grouped.get(key) || []
    list.push(car)
    grouped.set(key, list)
  }
  return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b))
})
function choose(id: string) {
  preview.value = null
  selected.value = id
  filter.value = 'entered'
  failure.value = ''
  message.value = ''
}
function change(car: typeof checkedCars.value[number]) {
  if (!race.value || !props.writable) return
  message.value = ''
  failure.value = ''
  try {
    const plan = previewEntryChange(props.store, race.value.id, car.id, car.status === 'entered')
    if (plan.revision !== null && plan.changed) preview.value = plan
    else apply(plan)
  } catch (cause) { failure.value = messageFor(cause) }
}
function apply(plan: ReturnType<typeof previewEntryChange>) {
  if (!props.writable || !race.value) return
  failure.value = ''
  try {
    const car = checkedCars.value.find(car => car.id === plan.carId)!
    applyEntryChange(props.store, plan)
    preview.value = null
    emit('changed')
    message.value = plan.withdrawn
      ? '#' + car.number + ' withdrawn from ' + race.value.name + '.' + (car.others ? ' Still entered in ' + car.others + '.' : '')
      : '#' + car.number + ' entered in ' + race.value.name + '.'
  } catch (cause) {
    failure.value = messageFor(cause)
    preview.value = null
  }
}
</script>

<template>
  <div class="prep-workspace">
    <div class="section-heading"><div><h1>Entries</h1><p v-if="race" class="muted">{{ race.name }} · {{ counts.entered }} entered<span v-if="counts.withdrawn"> · {{ counts.withdrawn }} withdrawn</span></p></div>
      <button v-if="writable && race" class="primary" @click="filter = 'available'">Enter cars</button>
    </div>
    <p v-if="failure" role="alert" class="notice">{{ failure }}</p><p v-if="message" role="status">{{ message }}</p>
    <EntryImpactReview v-if="preview" :store="store" :previews="[preview]" @confirm="apply(preview)" @cancel="preview = null" />
    <div v-else-if="race" class="entry-layout">
      <aside class="card entry-races"><h3>Races</h3><label for="entry-race">Race</label><select id="entry-race" :value="race.id" @change="choose(($event.target as HTMLSelectElement).value)"><option v-for="item in races" :key="item.id" :value="item.id">{{ item.name }}</option></select>
        <ul class="prep-list"><li v-for="item in races" :key="item.id"><button class="select-row" :aria-pressed="race.id === item.id" @click="choose(item.id)"><span class="row-detail"><strong>{{ item.name }}</strong><span class="muted">{{ raceCounts.get(item.id) || 0 }} entered</span></span></button></li></ul>
      </aside>
      <section class="card">
        <div class="prep-tabs" aria-label="Entry status"><button v-for="item in statuses" :key="item.id" :aria-pressed="filter === item.id" @click="filter = item.id">{{ item.name }} ({{ counts[item.id] }})</button></div>
        <div v-if="district" class="field"><label for="group-entries">Group by</label><select id="group-entries" v-model="grouping"><option value="packden">Pack and den</option><option value="den">Den</option><option value="none">None</option></select></div>
        <section v-for="[label, cars] in groups" :key="label">
          <h3 v-if="label" class="group-title">{{ label }} · {{ cars.length }}</h3>
          <ul class="prep-list"><li v-for="car in cars" :key="car.id" class="prep-record" :aria-label="'#' + car.number + ' ' + car.name">
            <CarPhoto :name="car.name" :photo="car.photo" />
            <div class="row-detail"><strong><span class="car-number">#{{ car.number }}</span> {{ car.racer.name }}</strong><span>{{ car.racer.group }} · {{ car.name }}</span>
              <small v-if="car.others" class="muted">{{ car.status === 'withdrawn' ? 'Still entered in' : 'Also in' }} {{ car.others }}</small></div>
            <div v-if="writable" class="prep-end"><button class="secondary" @click="change(car)">{{ car.status === 'entered' ? 'Withdraw' : car.status === 'withdrawn' ? 'Enter again' : 'Enter' }}</button></div>
          </li></ul>
        </section>
        <p v-if="!groups.length" class="empty-state">{{ filter === 'entered' ? 'No cars entered in this race.' : filter === 'withdrawn' ? 'No cars withdrawn from this race.' : 'No checked-in cars waiting to enter this race.' }}</p>
      </section>
    </div>
    <section v-else class="card"><p>No races created. Add a race in event setup to enter cars.</p></section>
  </div>
</template>

<style scoped>
.entry-layout { display: grid; grid-template-columns: minmax(125px, .65fr) minmax(0, 3fr); gap: 16px; align-items: start; }
.entry-races label, .entry-races select { display: none; }
.entry-layout .prep-tabs { margin-top: 0; }
.group-title { margin-block: 18px 4px; }
.car-number { background: #e3edec; border-radius: 4px; padding: 2px 6px; margin-inline-end: 6px; font-variant-numeric: tabular-nums; }
@media (max-width: 800px) {
  .entry-layout { grid-template-columns: 1fr; }
  .entry-races :is(h3,ul) { display: none; }
  .entry-races :is(label,select) { display: block; }
}
</style>

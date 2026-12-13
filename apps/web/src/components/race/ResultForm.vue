<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ResultMode } from '@derby-deck/domain'
import { seconds, ticksFromSeconds, type CrewLane } from '../../race-results'
import CrewCar from './CrewCar.vue'

const props = defineProps<{ lanes: CrewLane[]; mode: ResultMode; heatNumber: number; kind: 'initial' | 'correction' | 'rerun'; resultId: string | null; precision: 3 | 4 }>()
const emit = defineEmits<{
  cancel: []
  save: [lanes: {lane:number; elapsedTicks:number|null; place:number|null; dnf:boolean}[], previousId: string | null, correction: boolean]
}>()
const originalId = props.resultId
const initial = props.kind === 'correction'
const values = ref<Record<number, string>>(Object.fromEntries(props.lanes.map(row => [row.lane, initial ? (props.mode === 'time' ? (row.elapsedTicks === null ? '' : seconds(row.elapsedTicks, 4)) : String(row.place ?? '')) : ''])))
const dnf = ref<Record<number, boolean>>(Object.fromEntries(props.lanes.map(row => [row.lane, initial && row.dnf])))
const time = computed(() => props.mode === 'time')
const stale = computed(() => props.resultId !== originalId)
const error = ref('')
const proposed = computed(() => props.lanes.map(row => {
  const value = values.value[row.lane] ?? ''
  return { lane: row.lane, elapsedTicks: time.value ? ticksFromSeconds(value) : null, place: time.value ? null : (value ? Number(value) : null), dnf: Boolean(dnf.value[row.lane]) }
}))
function projectedPlace(lane: number) {
  const ticks = proposed.value.find(row => row.lane === lane)?.elapsedTicks
  if (!ticks || proposed.value.some(row => row.elapsedTicks === null)) return '—'
  return 1 + proposed.value.filter(row => row.elapsedTicks! < ticks).length
}
function save() {
  error.value = ''
  if (proposed.value.some(row => time.value ? !row.elapsedTicks : !row.dnf && (!Number.isInteger(row.place) || row.place! < 1))) {
    error.value = time.value ? 'Enter a positive time with up to four decimal places for each lane.' : 'Enter a place for each car that finished.'
    return
  }
  emit('save', proposed.value, stale.value ? props.resultId : originalId, props.kind === 'correction' || stale.value)
}
</script>

<template>
  <section class="card result-editor"><h2>{{ kind === 'correction' ? 'Correct heat ' : kind === 'rerun' ? 'Enter rerun · Heat ' : 'Enter results · Heat ' }}{{ heatNumber }}</h2>
    <p v-if="stale" class="notice" role="alert">This heat has a new result. Compare the current result with your values before saving.</p>
    <form @submit.prevent="save">
      <div class="race-table-scroll">
        <table><thead><tr><th>Lane</th><th>Car</th><th v-if="kind === 'correction' || stale">Current result</th><th>{{ time ? 'Time (seconds)' : 'Finish place' }}</th><th v-if="time">Place</th><th>DNF</th></tr></thead>
          <tbody><tr v-for="row in lanes" :key="row.lane"><th scope="row">{{ row.lane }}</th><td><CrewCar :car="row" /></td>
            <td v-if="kind === 'correction' || stale" class="race-figure">{{ time ? seconds(row.elapsedTicks, 4) : row.place }}{{ row.dnf ? ' · DNF' : '' }}</td>
            <td><input v-model="values[row.lane]" :inputmode="time ? 'decimal' : 'numeric'" :aria-label="'Lane ' + row.lane + (time ? ' time (seconds)' : ' place')" :required="time || !dnf[row.lane]" :disabled="!time && dnf[row.lane]" autocomplete="off" /></td>
            <td v-if="time" class="race-figure">{{ projectedPlace(row.lane) }}</td>
            <td><input type="checkbox" v-model="dnf[row.lane]" :aria-label="'Lane ' + row.lane + ' did not finish'" /></td>
          </tr></tbody>
        </table>
      </div>
      <p v-if="!time" class="muted">Cars that tie share a place, and the next car skips ahead, as in 1, 1, 3.</p>
      <p v-if="Object.values(dnf).some(Boolean)" class="muted">{{ time ? 'Enter the timer’s did-not-finish time for each DNF lane.' : 'Cars that did not finish share the place after the finishers.' }}</p>
      <p v-if="error" role="alert" class="notice">{{ error }}</p>
      <div class="actions"><button type="submit" class="primary">{{ stale ? 'Save my correction' : kind === 'correction' ? 'Save correction' : 'Save heat ' + heatNumber }}</button><button type="button" class="secondary" @click="emit('cancel')">{{ stale ? 'Keep the current result' : 'Cancel' }}</button></div>
    </form>
  </section>
</template>

<style scoped>
.result-editor td input:not([type=checkbox]) { min-width: 84px; max-width: 136px; }
@media(max-width:700px) {
  table thead { position: absolute; clip-path: inset(50%); }
  table tr { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; border-bottom: 1px solid var(--color-border); padding-block: 8px; }
  table tbody th::before { content: 'Lane '; }
  table th,table td { border: 0; padding: 0; }
  table td:nth-child(2) { flex: 1; min-width: 65%; }
  table td:has(input[type=checkbox])::before { content:'DNF '; }
  table td input:is([type=checkbox]) { vertical-align: middle; }
}
</style>

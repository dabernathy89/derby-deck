<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import Button from 'primevue/button'
import {
  correctFinish, createRace, enterCar, recordFinish, startHeat, tables, type DerbyStore, type ResultMode,
} from '@derby-deck/domain'
import { createSimulatedTimer } from '@derby-deck/timing'
import { rememberName } from '../permissions'
import { useRows } from '../store'
import { useRaceStatus } from '../status'
import Readiness from '../Readiness.vue'

const props = defineProps<{
  raceId?: string
  store: DerbyStore
  syncIssue: 'mismatch' | 'error' | 'newer-app' | ''
  expired: boolean
  grant: { namespace: string; role: 'operator' | 'viewer' | null }
}>()
const store = props.store
const writable = computed(() => props.grant.role === 'operator')
const event = useRows(store, tables.events.first())
const races = useRows(store, tables.races)
const allCars = useRows(store, tables.cars)
const racers = useRows(store, tables.racers)
const entries = useRows(store, tables.entries)
const heats = useRows(store, tables.heats)
const lanes = useRows(store, tables.lanes)
const finishes = useRows(store, tables.finishes)
const emit = defineEmits<{ confirmed: [] }>()
const { localStatus, cloudStatus, refreshLocal } = useRaceStatus(store, () => emit('confirmed'))
const cloudLabel = computed(() => {
  if (props.syncIssue === 'newer-app') return 'Update Derby Deck on this laptop'
  if (props.syncIssue === 'mismatch') return 'Cloud sync paused'
  if (props.expired) return 'Sign-in required for sync'
  if (props.syncIssue === 'error') return 'Sync needs attention'
  return cloudStatus.value
})

watch(event, async (current) => {
  if (current) await rememberName(store.storeId, current.name)
}, { immediate: true })
const selected = ref(props.raceId ?? '')
const race = computed(() => races.value.find((item) => item.id === selected.value) ?? races.value[0])
const raceEntries = computed(() => {
  const ids = entries.value.filter((entry) => entry.raceId === race.value?.id && !entry.withdrawn).map((entry) => entry.carId)
  return allCars.value.filter((car) => ids.includes(car.id)).sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
})
const availableCars = computed(() => allCars.value.filter((car) => car.number !== null && !raceEntries.value.some((entry) => entry.id === car.id)))
const raceHeats = computed(() => heats.value.filter((item) => item.raceId === race.value?.id).sort((a, b) => b.number - a.number))
const active = computed(() => raceHeats.value.find((item) => item.status === 'active'))
const history = computed(() => raceHeats.value.filter((item) => item.status === 'finished'))
const timed = computed(() => race.value?.mode === 'time')
const error = ref('')
const entering = ref('')
const originalResult = ref<string | null>(null)
const raceName = ref('')
const format = ref<ResultMode>('time')
const addRaceForm = ref<HTMLDetailsElement>()
const values = ref<Record<number, string>>({})
const entry = ref('')

function rowsFor(id: string) {
  return lanes.value.filter((lane) => lane.heatId === id).sort((a, b) => a.lane - b.lane).map((lane) => {
    const car = allCars.value.find((item) => item.id === lane.carId)
    const racer = racers.value.find((item) => item.id === car?.racerId)
    return { ...lane, car, racer }
  })
}
function choose(id: string) {
  selected.value = id
  entering.value = ''
  entry.value = ''
  error.value = ''
}
function act(action: () => void) {
  if (!writable.value) return
  error.value = ''
  try {
    action()
    refreshLocal()
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'The operation could not be completed.' }
}
const timer = createSimulatedTimer()
onScopeDispose(timer.onResult((result) => act(() => recordFinish(store, { ...result, source: 'timer' }))))
function simulate() {
  const heat = active.value
  if (!heat || !race.value) return
  void timer.run({ heatId: heat.id, mode: race.value.mode, lanes: rowsFor(heat.id).map((row) => row.lane) })
}
function beginEntry(heatId: string) {
  originalResult.value = raceHeats.value.find((heat) => heat.id === heatId)?.resultId ?? null
  entering.value = heatId
  values.value = {}
  error.value = ''
  for (const row of rowsFor(heatId)) {
    if (timed.value && row.elapsedMs !== null) values.value[row.lane] = (row.elapsedMs / 1000).toFixed(3)
    if (!timed.value && row.place !== null) values.value[row.lane] = String(row.place)
  }
}
function save() {
  const heat = raceHeats.value.find((item) => item.id === entering.value)
  if (!heat) return
  act(() => {
    if (heat.resultId !== originalResult.value) {
      throw new Error('This result changed while the form was open. Review the recorded heat and reopen the form.')
    }
    const laneResults = rowsFor(heat.id).map((row) => {
      const input = Number(values.value[row.lane])
      return { lane: row.lane, elapsedMs: timed.value ? Math.round(input * 1000) : null, place: timed.value ? null : input }
    })
    const result = { id: crypto.randomUUID(), heatId: heat.id, source: 'manual' as const, lanes: laneResults }
    if (heat.resultId === null) recordFinish(store, result)
    else correctFinish(store, result)
    entering.value = ''
  })
}
function start() {
  if (race.value) act(() => startHeat(store, race.value!.id, raceEntries.value.map((car) => car.id)))
}
function addEntry() {
  if (race.value && entry.value) act(() => {
    enterCar(store, race.value!.id, entry.value)
    entry.value = ''
  })
}
function addRace() {
  act(() => {
    choose(createRace(store, raceName.value, format.value))
    raceName.value = ''
    if (addRaceForm.value) addRaceForm.value.open = false
  })
}
const copyFeedback = ref('')
async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href)
    copyFeedback.value = 'Link copied'
  } catch {
    copyFeedback.value = location.href
  }
}
</script>

<template>
  <template v-if="event">
    <div class="page-heading">
      <h1 data-testid="event-title">{{ event.name }}</h1>
      <Readiness :role="grant.role" />
    </div>
    <div class="event-status">
      <div class="status-items" data-testid="sync-status" role="status">
        <span><i class="dot" :class="{ good: localStatus.startsWith('Saved') }"></i>{{ localStatus }}</span>
        <span><i class="dot" :class="{ good: cloudLabel === 'Synced' }"></i>{{ cloudLabel }}</span>
        <span v-if="!writable">View only</span>
      </div>
      <div class="link-action"><span role="status">{{ copyFeedback }}</span><Button label="Copy event link" class="text-button" @click="copyLink" /></div>
    </div>
    <div class="race-grid">
      <aside class="card race-nav">
        <h2>Races</h2>
        <button v-for="item in races" :key="item.id" class="race-link" :aria-pressed="race?.id === item.id" @click="choose(item.id)">{{ item.name }}</button>
        <details v-if="writable" ref="addRaceForm" class="add-race"><summary>Add race</summary>
          <form @submit.prevent="addRace">
            <label for="race-name">Race name</label><input id="race-name" v-model="raceName" required maxlength="120" />
            <label for="result-mode">Result format</label><select id="result-mode" v-model="format"><option value="time">Elapsed time</option><option value="place">Finish order</option></select>
            <Button type="submit" label="Create race" class="secondary" />
          </form>
        </details>
      </aside>
      <div v-if="race" class="race-content">
        <section class="card">
          <div class="section-heading">
            <h2>{{ race.name }}</h2><span class="mode">{{ timed ? 'Elapsed time' : 'Finish order' }}</span>
          </div>
          <div data-testid="active-heat">
            <h3>{{ active ? 'Active heat ' + active.number : 'No active heat' }}</h3>
            <template v-if="active">
              <table><thead><tr><th>Lane</th><th>Car</th><th>Racer</th></tr></thead>
                <tbody><tr v-for="row in rowsFor(active.id)" :key="row.lane"><td>{{ row.lane }}</td><td>#{{ row.car?.number }} · {{ row.car?.name }}</td><td>{{ row.racer?.name }}</td></tr></tbody>
              </table>
              <div v-if="writable" class="actions">
                <Button label="Simulate finish" class="primary" @click="act(simulate)" />
                <Button label="Enter results" class="secondary" @click="beginEntry(active.id)" />
              </div>
            </template>
            <Button v-else-if="writable" label="Start next heat" :disabled="!raceEntries.length" class="primary" @click="start" />
          </div>
        </section>
        <section v-if="entering && writable" class="card">
          <h2>{{ entering === active?.id ? 'Enter results' : 'Correct results' }}</h2>
          <form @submit.prevent="save">
            <div v-for="row in rowsFor(entering)" :key="row.lane" class="lane-input">
              <label :for="'result-' + row.lane">Lane {{ row.lane }} {{ timed ? 'time (seconds)' : 'place' }}</label>
              <input :id="'result-' + row.lane" v-model="values[row.lane]" type="number" required :step="timed ? '0.001' : '1'" :min="timed ? '0.001' : '1'" :max="timed ? undefined : rowsFor(entering).length" />
            </div>
            <div class="actions"><Button label="Save results" class="primary" type="submit" /><Button label="Cancel" type="button" class="secondary" @click="entering = ''" /></div>
          </form>
        </section>
        <p v-if="error" class="notice" role="alert">{{ error }}</p>
        <section class="card" data-testid="heat-history">
          <h2>Recorded heats</h2>
          <p v-if="!history.length" class="muted">No heats recorded for this race.</p>
          <article v-for="heat in history" :key="heat.id" class="record">
            <div class="section-heading"><h3>Heat {{ heat.number }}</h3>
              <span class="mode">{{ finishes.find(f => f.id === heat.resultId)?.source === 'timer' ? 'Timer result' : 'Manual result' }}</span>
            </div>
            <table><thead><tr><th>Lane</th><th>Car</th><th v-if="timed">Time (s)</th><th>Place</th></tr></thead>
              <tbody><tr v-for="row in rowsFor(heat.id)" :key="row.lane"><td>{{ row.lane }}</td><td>#{{ row.car?.number }} · {{ row.car?.name }}</td><td v-if="timed">{{ row.elapsedMs === null ? '—' : (row.elapsedMs / 1000).toFixed(3) }}</td><td>{{ row.place }}</td></tr></tbody>
            </table>
            <Button v-if="writable" class="text-button" label="Correct result" @click="beginEntry(heat.id)" />
          </article>
        </section>
        <details class="card"><summary>Race entries ({{ raceEntries.length }})</summary>
          <ul><li v-for="car in raceEntries" :key="car.id">#{{ car.number }} · {{ car.name }}</li></ul>
          <form v-if="writable && availableCars.length" @submit.prevent="addEntry">
            <label for="entry-car">Event car</label><select id="entry-car" v-model="entry" required><option disabled value="">Choose a car</option><option v-for="car in availableCars" :key="car.id" :value="car.id">#{{ car.number }} · {{ car.name }}</option></select>
            <Button label="Enter car in race" type="submit" class="secondary" />
          </form>
        </details>
      </div>
    </div>
  </template>
  <div v-else class="card"><h1>Opening event</h1><p>Waiting for event records on this device.</p><p role="status">{{ cloudLabel }}</p></div>
</template>

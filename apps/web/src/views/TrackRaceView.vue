<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  chooseRun, generateSchedule, recordRun, startRace, tables,
  type DerbyStore, type RunLane,
} from '@derby-deck/domain'
import { useEventTimer } from '../track-timer'
import { useRows } from '../store'
import { messageFor, useRoster } from '../roster'
import { scoringNames, seconds, showDate, type CrewLane } from '../race-results'
import CrewCar from '../components/race/CrewCar.vue'
import ScheduleReview from '../components/race/ScheduleReview.vue'
import ResultForm from '../components/race/ResultForm.vue'
import HeatRecord from '../components/race/HeatRecord.vue'
import '../roster.css'

const props = defineProps<{ store: DerbyStore; writable: boolean; raceId: string; operator: string; savedLocally: boolean; sharing?: string; practice?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const store = props.store
const { roster } = useRoster(store)
const races = useRows(store, tables.races)
const tracks = useRows(store, tables.tracks)
const schedules = useRows(store, tables.raceSchedules)
const entries = useRows(store, tables.entries)
const allHeats = useRows(store, tables.heats)
const allLanes = useRows(store, tables.lanes)
const allRuns = useRows(store, tables.runs)
const choices = useRows(store, tables.runChoices)
const race = computed(() => races.value.find(item => item.id === props.raceId))
const track = computed(() => tracks.value.find(item => item.id === race.value?.trackId))
const schedule = computed(() => schedules.value.find(item => item.raceId === props.raceId))
const entryCount = computed(() => entries.value.filter(item => item.raceId === props.raceId && !item.withdrawn).length)
const heats = computed(() => {
  const carsById = new Map(roster.value.map(car => [car.id, car]))
  const laneRows = new Map<string, CrewLane[]>()
  const raceHeats = allHeats.value.filter(heat => heat.raceId === props.raceId)
  const raceIds = new Set(raceHeats.map(heat => heat.id))
  for (const lane of allLanes.value) {
    if (!raceIds.has(lane.heatId)) continue
    const car = carsById.get(lane.carId)
    if (!car) continue
    const rows = laneRows.get(lane.heatId) || []
    rows.push({ lane:lane.lane, carId:car.id, carName:car.name, number:car.number, racer:car.racer.name, group:car.racer.group, photo:car.photo, elapsedTicks:lane.elapsedTicks, place:lane.place, dnf:lane.dnf })
    laneRows.set(lane.heatId, rows)
  }
  return raceHeats.map(heat => ({...heat, lanes:(laneRows.get(heat.id) || []).sort((a,b) => a.lane - b.lane)})).sort((a,b) => a.number - b.number)
})
const current = computed(() => heats.value.find(item => item.status === 'active'))
const deck = computed(() => current.value && heats.value.find(item => item.status === 'scheduled'))
const history = computed(() => heats.value.filter(item => item.status === 'finished').reverse())
const lastResult = computed(() => history.value[0])
const conflicts = computed(() => history.value.filter(item => item.conflicted))
const page = ref<'race'|'schedule'|'timer'|'record'|'editor'|'rerun'>('race')
const editingId = ref('')
const kind = ref<'initial'|'correction'|'rerun'>('initial')
const failure = ref('')
const message = ref('')
const selected = computed(() => heats.value.find(heat => heat.id === editingId.value))
const records = computed(() => allRuns.value.filter(row => row.heatId === editingId.value).sort((a,b) => (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '') || a.id.localeCompare(b.id)))
const sharingLabel = computed(() => props.sharing === 'Synced' ? 'Shared with sync service' : props.sharing)
type Heat = typeof heats.value[number]

function changed() {
  emit('changed')
}
function act(action: () => void) {
  if (!props.writable) return
  failure.value = ''
  try { action(); changed() } catch (cause) { failure.value = messageFor(cause) }
}
function open(which: typeof page.value, heat?: Heat) {
  failure.value = ''
  message.value = ''
  if (heat) editingId.value = heat.id
  page.value = which
}
function edit(heat: Heat, type: typeof kind.value) {
  kind.value = type
  open('editor', heat)
}
function manual(lanes: RunLane[], previousId: string|null, correction: boolean) {
  const heat = selected.value
  if (!heat) return
  act(() => {
    recordRun(store, {id:crypto.randomUUID(), heatId:heat.id, lanes, previousId, source:'manual', kind:correction ? 'correction' : kind.value, actor:props.operator, recordedAt:new Date().toISOString()})
    open('record', heat)
    if (!previousId) open('race')
    message.value = 'Heat ' + heat.number + ' recorded.'
  })
}
const timer = useEventTimer()
const timerName = computed(() => timer.kind.value === 'simulator' ? 'Simulator' : timer.kind.value === 'serial' ? 'USB serial timer' : 'No timer')
const timerLabel = computed(() => timer.kind.value === 'none' ? 'No timer connected' : timerName.value + ' ' + timer.status.value)
const simulatedRace = computed(() => timer.kind.value === 'simulator' && !props.practice)
async function arm(heat: Heat) {
  if (!props.writable || !race.value) return
  failure.value = ''
  const previousId = heat.resultId
  try {
    await timer.run(heat.id, race.value.mode, heat.lanes.map(row => row.lane), receipt => {
      if (!props.writable) return false
      const recorded = recordRun(store, {...receipt, previousId, source:'timer', kind:previousId ? 'rerun' : 'initial', actor:props.operator, recordedAt:new Date().toISOString()})
      if (recorded) {
        if (page.value === 'rerun') page.value = 'record'
        message.value = 'Heat ' + heat.number + ' recorded.'
        changed()
      }
      return recorded
    })
  }
  catch (cause) { failure.value = messageFor(cause) }
}
function generate() {
  act(() => { generateSchedule(store,props.raceId); open('schedule') })
}
function start() {
  act(() => { startRace(store,props.raceId); open('race') })
}
function choose(resultId:string,expectedId:string) {
  if (!selected.value) return
  act(() => { chooseRun(store,editingId.value,resultId,props.operator,expectedId); message.value = 'Counted result updated.' })
}
</script>

<template>
  <div v-if="race" class="prep-workspace track-race">
    <div class="section-heading race-heading"><div><p class="muted">Race</p><h1>{{ race.name }}</h1><p>{{ race.mode === 'time' ? 'Elapsed time' : 'Finish place' }} · {{ scoringNames[race.scoring] }} · {{ heats.length }} heats</p></div>
      <div class="actions"><button class="secondary" aria-label="Test timer" @click="open('timer')">{{ timerLabel }}</button><button class="secondary" @click="open('schedule')">Schedule</button></div>
    </div>
    <p v-if="failure" class="notice" role="alert">{{ failure }}</p><p v-if="message" class="race-saved" role="status">{{ message }} {{ savedLocally ? 'Saved on this laptop' : 'Saving on this laptop' }}<span v-if="sharingLabel"> · {{ sharingLabel }}</span></p>
    <p v-if="timer.error.value" class="notice" role="alert">{{ timer.error.value }}</p>
    <section v-if="page === 'timer'" class="card">
      <div class="section-heading"><div><h2>Test the timer</h2><p>{{ track?.name || 'No track selected' }} · {{ timerLabel }}</p></div><button class="secondary" @click="open('race')">Done</button></div>
      <p v-if="simulatedRace" class="notice" role="status">The simulator makes up finish times. Results it records are marked Simulator in the heat record.</p>
      <div v-if="writable" class="actions"><button class="secondary" @click="timer.connectSerial()">Connect USB timer</button><button v-if="timer.status.value === 'connected'" class="secondary" @click="timer.disconnect()">Disconnect timer</button><button v-if="timer.kind.value !== 'simulator' || timer.status.value === 'disconnected'" class="secondary" @click="timer.selectSimulator()">Use simulator</button></div>
      <table><thead><tr><th>Lane</th><th>Reported time</th><th>Status</th></tr></thead><tbody><tr v-for="lane in track?.activeLanes" :key="lane"><th scope="row">{{ lane }}</th><td class="race-figure">{{ seconds(timer.report.value.find(row => row.lane === lane)?.elapsedTicks ?? null, race.precision) }}</td><td>{{ timer.report.value.some(row => row.lane === lane) ? 'Reporting' : 'No reading' }}</td></tr></tbody></table>
      <button v-if="writable" class="primary" :disabled="timer.status.value !== 'connected' || !track?.activeLanes.length" @click="timer.test(track!.activeLanes)">Test lanes</button>
    </section>
    <ScheduleReview v-else-if="page === 'schedule'" :heats="heats" :lane-numbers="track?.activeLanes || []" :entered="entryCount" :started="!!schedule?.started" :writable="writable"
      @generate="generate" @start="start" @close="open('race')" @record="id => open('record', heats.find(heat => heat.id === id))" />
    <HeatRecord v-else-if="page === 'record' && selected" :heat="selected" :lanes="selected.lanes" :runs="records" :choices="choices.filter(row => row.heatId === selected?.id)" :mode="race.mode" :precision="race.precision" :writable="writable"
      @close="open('race')" @choose="choose" @correct="edit(selected,'correction')" @rerun="open('rerun',selected)" />
    <ResultForm v-else-if="page === 'editor' && selected && writable" :key="selected.id" :lanes="selected.lanes" :mode="race.mode" :heat-number="selected.number" :kind="kind" :result-id="selected.resultId" :precision="race.precision"
      @save="manual" @cancel="open(selected.resultId ? 'record' : 'race')" />
    <section v-else-if="page === 'rerun' && selected && writable" class="card">
      <h2>Run heat {{ selected.number }} again</h2><p>The previous result stays in the heat record.</p>
      <div class="actions"><button class="primary" :disabled="timer.status.value !== 'connected'" @click="arm(selected)">{{ timer.kind.value === 'simulator' ? 'Simulate rerun' : 'Arm timer for rerun' }}</button>
        <button class="secondary" @click="edit(selected,'rerun')">Enter rerun by hand</button><button class="secondary" @click="open('record')">Back to record</button></div>
    </section>
    <template v-else>
      <div v-if="conflicts.length" class="notice" role="status"><strong>Conflicting results</strong><div class="actions"><button v-for="heat in conflicts" :key="heat.id" class="secondary" @click="open('record',heat)">Review heat {{ heat.number }} results</button></div></div>
      <div v-if="timer.kind.value === 'none'" class="notice" role="status"><strong>No timer connected</strong><p>Connect the {{ track?.name ? track.name + ' ' : '' }}timer to record finishes, or enter results by hand.</p><button v-if="writable" class="secondary" @click="open('timer')">Connect timer</button></div>
      <div v-else-if="timer.status.value === 'disconnected'" class="notice" role="status"><strong>{{ track?.name || 'Track' }} timer disconnected</strong><p>Check the timer connection or enter results by hand.</p><button v-if="writable" class="secondary" @click="open('timer')">Reconnect</button></div>
      <div v-else-if="simulatedRace" class="notice" role="status"><strong>Simulator in use</strong><p>Finish times are made up, not read from the track.</p><button v-if="writable" class="secondary" @click="open('timer')">Change timer</button></div>
      <div class="race-board">
        <section v-if="current" class="card racing-heat" data-testid="current-heat">
          <h2>Racing · Heat {{ current.number }}</h2><p class="muted">Waiting for a result</p>
          <table><thead><tr><th>Lane</th><th>Car</th><th v-if="race.mode === 'time'">Time</th><th>Place</th></tr></thead>
            <tbody><tr v-for="row in current.lanes" :key="row.lane"><th scope="row">{{ row.lane }}</th><td><CrewCar :car="row" /></td><td v-if="race.mode === 'time'">—</td><td>—</td></tr></tbody></table>
          <div v-if="writable" class="actions race-primary"><button class="primary" :disabled="timer.status.value !== 'connected'" @click="arm(current)">{{ timer.kind.value === 'simulator' ? 'Simulate finish' : 'Arm timer' }}</button>
            <button class="secondary" @click="edit(current,'initial')">{{ race.mode === 'time' ? 'Enter results by hand' : 'Enter places by hand' }}</button></div>
        </section>
        <section v-else class="card"><h2>{{ schedule?.started ? 'Race finished' : heats.length ? 'Schedule ready' : 'No schedule' }}</h2>
          <p v-if="!heats.length && (!entryCount || !track)" class="muted">{{ !track ? 'Choose a track in event setup.' : 'Enter checked-in cars in this race to create its schedule.' }}</p>
          <div class="actions"><button v-if="writable && !schedule?.started" class="primary" :disabled="!entryCount || !track" @click="heats.length ? open('schedule') : generate()">{{ heats.length ? 'Review schedule' : 'Generate schedule' }}</button></div>
        </section>
        <section v-if="schedule?.started || current" class="card deck-heat" data-testid="on-deck"><h2>{{ deck ? 'On deck · Heat ' + deck.number : 'On deck' }}</h2>
          <ul v-if="deck" class="deck-lanes"><li v-for="row in deck.lanes" :key="row.lane"><span class="lane-tag">Lane {{ row.lane }}</span><CrewCar :car="row" /></li></ul><p v-else>{{ current ? 'No heat on deck.' : 'Race finished.' }}</p>
        </section>
        <section v-if="lastResult" class="card last-heat"><div class="section-heading"><h2>Last result · Heat {{ lastResult.number }}</h2><button v-if="writable && !lastResult.conflicted" class="text-button" @click="edit(lastResult,'correction')">Correct result</button></div>
          <button class="text-button" @click="open('record',lastResult)">Heat {{ lastResult.number }} record</button>
          <p role="status">{{ savedLocally ? 'Saved on this laptop' : 'Saving on this laptop' }}<span v-if="sharingLabel"> · {{ sharingLabel }}</span></p>
          <ul class="last-lanes"><li v-for="row in lastResult.lanes" :key="row.lane"><span>Lane {{ row.lane }}</span><CrewCar :car="row" /><strong class="race-figure">{{ race.mode === 'time' ? seconds(row.elapsedTicks,race.precision) + ' s · ' : '' }}Place {{ row.place }}{{ row.dnf ? ' · DNF' : '' }}</strong></li></ul>
        </section>
      </div>
      <details v-if="history.length > 1" class="card"><summary>Earlier heat records ({{ history.length - 1 }})</summary>
        <ul class="prep-list"><li v-for="heat in history.slice(1)" :key="heat.id"><button class="text-button" @click="open('record',heat)">Heat {{ heat.number }} record</button> · {{ showDate(allRuns.find(row => row.id === heat.resultId)?.recordedAt ?? null) }}<strong v-if="heat.conflicted"> · Conflicting results</strong></li></ul></details>
    </template>
  </div>
  <p v-else role="status">Choose a race from the event list.</p>
</template>

<style>
.race-table-scroll { overflow-x: auto; }
.race-figure, .lane-tag { font-family: 'Atkinson Hyperlegible Mono', monospace; font-variant-numeric: tabular-nums; }
.race-board { display: grid; grid-template-columns: minmax(0,1.65fr) minmax(238px,1fr); gap: 16px; align-items: start; }
.deck-heat { grid-column: 2; grid-row: 1 / span 2; }
.deck-lanes,.last-lanes { list-style: none; padding: 0; margin: 0; }
.deck-lanes li { display: flex; align-items: center; gap: 12px; padding: 12px 0; }
.deck-lanes li + li,.last-lanes li + li { border-top: 1px solid var(--color-border); }
.lane-tag { font-size: 14px; white-space: nowrap; }
.last-lanes li { padding-block: 8px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; --car-photo-width: 44px; }
.last-lanes strong.race-figure { margin-left: auto; }
.race-saved { color: var(--color-status-ok); background: var(--color-status-ok-bg); padding: 8px 12px; }
@media(max-width:800px) {
  .race-board { grid-template-columns: 1fr; }
  .deck-heat { grid-column: auto; grid-row: auto; }
  .deck-lanes { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(150px,100%),1fr)); gap: 8px; }
  .deck-lanes li { display: grid; gap: 4px; align-content: start; border: 0; }
}
@media(max-width:640px) {
  .racing-heat th,.racing-heat td { padding: 5px 3px; }
  .racing-heat .crew-car small { display: none; }
  .deck-lanes .crew-car b,.deck-lanes .crew-car small { display: none; }
}
</style>

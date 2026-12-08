<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { raceStandings, standingsData$, tables, type DerbyStore, type Standing } from '@derby-deck/domain'
import { useRows } from '../store'
import { seconds, showDate } from '../race-results'
import CarPhoto from '../components/CarPhoto.vue'

const props = defineProps<{ store: DerbyStore; raceId?: string }>()
const data = useRows(props.store, standingsData$)
const runs = useRows(props.store, tables.runs)
const route = useRoute()
const router = useRouter()
const race = computed(() => data.value.races.find(r => r.id === props.raceId) ?? data.value.races[0])
const denId = ref('')
const carId = ref('')
const detailTitle = ref<HTMLElement>()
let returnTo: HTMLElement | null = null
const standings = computed(() => raceStandings(data.value, race.value?.id ?? '', denId.value))
const selected = computed(() => standings.value.rows.find(row => row.carId === carId.value))
const methods = { average: 'Average of all heats', 'drop-slowest': 'Average after dropping the slowest heat', fastest: 'Single fastest heat' }
const scoreColumn = computed(() => race.value?.mode === 'place' ? 'Points' : race.value?.scoring === 'fastest' ? 'Fastest' : 'Average')
const denOptions = computed(() => data.value.dens.map(den => ({ ...den,
  label: [data.value.packs.find(pack => pack.id === den.packId)?.name, den.name].filter(Boolean).join(' · '),
})))
watch(() => race.value?.id, () => { denId.value = ''; carId.value = '' })
function chooseRace(id: string) { void router.replace({ query: { ...route.query, race: id } }) }
function progress(id: string) {
  const heats = data.value.heats.filter(heat => heat.raceId === id)
  return heats.length ? `${heats.filter(heat => heat.resultId).length} of ${heats.length} heats` : 'No heats'
}
function ordinal(place: number | null) {
  if (place === null) return '—'
  const tens = place % 100
  return `${place}${tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[place % 10] || 'th')}`
}
async function openCar(row: Standing, event: Event) {
  returnTo = event.currentTarget as HTMLElement
  carId.value = row.carId
  await nextTick()
  detailTitle.value?.focus()
}
async function closeCar() {
  const previousId = carId.value
  carId.value = ''
  await nextTick()
  const trigger = returnTo?.isConnected ? returnTo : document.getElementById('standing-' + previousId)
  trigger?.focus()
}
const history = computed(() => {
  if (!selected.value || !race.value) return []
  const byHeat = new Map(data.value.heats.filter(heat => heat.raceId === race.value!.id).map(heat => [heat.id, heat]))
  const list = data.value.lanes.filter(lane => lane.carId === selected.value!.carId && byHeat.has(lane.heatId)).map(row => {
    const heat = byHeat.get(row.heatId)!
    const attempts = runs.value.filter(run => run.heatId === heat.id).map(run => ({ ...run, reading: run.lanes.find(lane => lane.lane === row.lane) }))
    return { ...row, heat, attempts, value: race.value!.mode === 'time' ? row.elapsedTicks : row.place }
  }).sort((a, b) => a.heat.number - b.heat.number)
  const resolved = list.filter(row => row.heat.resultId && !row.heat.conflicted && row.value !== null).sort((a, b) => a.value! - b.value!)
  let counted = resolved
  if (race.value.scoring === 'fastest') counted = resolved.slice(0, 1)
  if (race.value.scoring === 'drop-slowest' && resolved.length > 1) counted = resolved.slice(0, -1)
  const included = new Set(counted.map(row => row.heat.id))
  return list.map(row => ({ ...row, counted: included.has(row.heat.id) }))
})
</script>

<template>
  <header class="workspace-title"><p class="muted">{{ selected && race ? 'Standings · ' + race.name : 'Results' }}</p>
    <h1 ref="detailTitle" tabindex="-1">{{ selected ? '#' + selected.number + ' ' + selected.carName : 'Standings' }}</h1>
    <p v-if="selected">{{ selected.racerName }} · {{ [selected.packName, selected.denName].filter(Boolean).join(' · ') || 'No den assigned' }}</p>
    <p v-else-if="race">{{ race.name }} · {{ race.mode === 'time' ? 'Elapsed time' : 'Finish place' }} · {{ methods[race.scoring] }}</p>
  </header>
  <section v-if="!race" class="card">No races created. Add a race in event setup to view standings.</section>
  <template v-else-if="selected">
    <button class="text-button" @click="closeCar">Back to standings</button>
    <div class="standing-summary card"><CarPhoto :name="selected.carName" :photo="selected.photo" />
      <div><span>Place</span><strong>{{ ordinal(selected.place) }}{{ selected.tied ? ' (tie)' : '' }}</strong></div>
      <div><span>{{ scoreColumn }}</span><strong>{{ selected.displayScore }}</strong></div><div><span>Heats run</span><strong>{{ selected.heats }}</strong></div>
    </div>
    <section class="card"><h2>Heat results</h2>
      <p v-if="!history.length">No heats scheduled for this car.</p>
      <div v-else class="table-wrap"><table><thead><tr><th>Heat</th><th>Lane</th><th v-if="race.mode === 'time'">Time</th><th>Place</th><th>Result record</th></tr></thead>
        <tbody><tr v-for="row in history" :key="row.heat.id"><th scope="row">{{ row.heat.number }}</th><td>{{ row.lane }}</td>
          <td v-if="race.mode === 'time'">{{ seconds(row.elapsedTicks, race.precision) }}</td><td>{{ ordinal(row.place) }}</td>
          <td><span>{{ row.heat.conflicted ? 'Choose which result counts' : !row.heat.resultId ? 'Waiting for result' : row.dnf ? 'Did not finish' : row.counted ? 'Counts in score' : 'Excluded by scoring method' }}</span>
            <details v-if="row.attempts.length"><summary>{{ row.attempts.length }} {{ row.attempts.length === 1 ? 'recorded result' : 'recorded results' }}</summary>
              <ul><li v-for="run in row.attempts" :key="run.id">{{ run.kind === 'rerun' ? 'Rerun' : run.kind === 'correction' ? 'Correction' : run.source === 'timer' ? 'Timer result' : 'Manual result' }} · {{ race.mode === 'time' ? seconds(run.reading?.elapsedTicks ?? null, 4) : ordinal(run.reading?.place ?? null) }}{{ run.reading?.dnf ? ' · Did not finish' : '' }} · {{ row.heat.conflicted ? 'Awaiting decision' : run.id === row.heat.resultId ? 'Selected result' : 'Does not count' }}<br><small>{{ [run.actor, run.recordedAt && showDate(run.recordedAt)].filter(Boolean).join(' · ') }}</small></li></ul>
            </details></td></tr></tbody></table></div>
    </section>
  </template>
  <div v-else class="standings-layout">
    <aside class="card standings-races"><h2>Races</h2>
      <select aria-label="Standings race" :value="race.id" @change="chooseRace(($event.target as HTMLSelectElement).value)"><option v-for="item in data.races" :key="item.id" :value="item.id">{{ item.name }}</option></select>
      <button v-for="item in data.races" :key="item.id" class="race-choice" :aria-pressed="race.id === item.id" @click="chooseRace(item.id)"><strong>{{ item.name }}</strong><small>{{ progress(item.id) }}</small></button>
    </aside>
    <section class="card standings-list">
      <p role="status" class="standings-status">{{ !standings.totalHeats ? 'No heats scheduled' : (standings.provisional ? 'Provisional · ' : 'Final · ') + standings.finishedHeats + ' of ' + standings.totalHeats + ' heats run' }}</p>
      <p v-if="standings.conflicts" class="notice">{{ standings.conflicts }} {{ standings.conflicts === 1 ? 'heat has' : 'heats have' }} conflicting results. Choose the result in the race screen.</p>
      <div class="den-filters" role="group" aria-label="Standings by den"><button :aria-pressed="!denId" @click="denId = ''">All</button><button v-for="den in denOptions" :key="den.id" :aria-pressed="denId === den.id" @click="denId = den.id">{{ den.label }}</button></div>
      <p v-if="!standings.rows.length">{{ denId ? 'No cars entered from this den.' : 'No cars entered in this race.' }}</p>
      <div v-else class="table-wrap"><table><thead><tr><th>Place</th><th>Car</th><th class="den-column">{{ denId ? 'Overall' : 'Den' }}</th><th>Heats</th><th>{{ scoreColumn }}</th><th v-if="race.mode === 'place' && standings.provisional">Scoring place</th></tr></thead>
        <tbody><tr v-for="row in standings.rows" :key="row.carId"><td>{{ ordinal(row.place) }} <span v-if="row.tied" class="tie-label">Tie</span><small v-if="denId" class="mobile-group">Overall {{ ordinal(row.overallPlace) }}</small></td>
          <th scope="row"><button :id="'standing-' + row.carId" class="car-link" @click="openCar(row, $event)"><CarPhoto :name="row.carName" :photo="row.photo" /><span><strong>#{{ row.number }} {{ row.racerName }}</strong><small>{{ row.carName }}</small><small v-if="!denId" class="mobile-group">{{ [row.packName, row.denName].filter(Boolean).join(' · ') }}</small></span></button></th>
          <td class="den-column">{{ denId ? ordinal(row.overallPlace) : [row.packName,row.denName].filter(Boolean).join(' · ') || '—' }}</td>
          <td>{{ row.heats }}</td><td>{{ row.displayScore }}</td><td v-if="race.mode === 'place' && standings.provisional">{{ row.score ?? '—' }}</td></tr></tbody></table></div>
    </section>
  </div>
</template>

<style scoped>
.standings-layout { display:grid;grid-template-columns:minmax(150px,1fr) minmax(0,4fr);gap:16px;align-items:start; }
.standings-races { padding:16px; }.standings-races select { display:none; }.race-choice { width:100%;display:grid;text-align:left;gap:4px;padding:10px; }
.race-choice[aria-pressed=true],.den-filters button[aria-pressed=true] {background:var(--color-action-subtle);color:var(--color-action);font-weight:700; }
.standings-status {font-weight:700;}.den-filters {display:flex;flex-wrap:wrap;gap:4px;margin:12px 0;}.den-filters button {padding-inline:12px;}
.standings-list th,.standings-list td {vertical-align:middle;}.car-link {display:flex;gap:10px;align-items:center;text-align:left;padding:2px;}
.car-link small,.standing-summary span,.car-link strong {display:block;}.car-link small {font-weight:400;color:var(--color-ink-muted);}
.standing-summary {display:flex;align-items:center;gap:24px; flex-wrap:wrap;margin:12px 0;}.standing-summary strong {font-size:24px;}
.mobile-group,.car-link .mobile-group {display:none;}.tie-label {font-size:12px;}.table-wrap details {padding:4px 0;}.table-wrap summary {color:var(--color-action);cursor:pointer;}.table-wrap ul {padding-inline-start:18px;}
@media (max-width:850px) {.standings-layout{grid-template-columns:1fr;}.standings-races{display:flex;gap:12px;align-items:center;}.standings-races h2{margin:0;}.standings-races select{display:block;}.standings-races .race-choice{display:none;}}
@media (max-width:640px) {.den-filters {flex-wrap:nowrap;overflow:auto;}.den-filters button{white-space:nowrap;}.standings-list{padding:12px 8px;}.standings-list td,.standings-list th{padding:6px 4px;}.car-link{--car-photo-width:38px;}.standings-list .den-column{display:none;}.standing-summary{gap:16px;}.mobile-group,.car-link .mobile-group{display:block;font-size:12px;color:var(--color-ink-muted);}}
</style>

<script setup lang="ts">
import { tables, type ResultMode } from '@derby-deck/domain'
import { seconds, showDate, type CrewLane } from '../../race-results'
import CrewCar from './CrewCar.vue'

const props = defineProps<{
  heat: typeof tables.heats.Type
  lanes: CrewLane[]
  runs: (typeof tables.runs.Type)[]
  choices: (typeof tables.runChoices.Type)[]
  mode: ResultMode
  precision: 3|4
  writable: boolean
}>()
const emit = defineEmits<{ choose: [resultId:string, currentId:string]; correct: []; rerun: []; close: [] }>()
function result(run: typeof tables.runs.Type, lane: number) {
  const row = run.lanes.find(row => row.lane === lane)
  if (!row) return '—'
  const value = props.mode === 'place' ? 'Place ' + row.place : seconds(row.elapsedTicks, 4) + ' s · Place ' + row.place
  return row.dnf ? value + ' · DNF' : value
}
function label(run: typeof tables.runs.Type) {
  // Simulated readings are stored as timer runs; their id marks them, so they never pass for real finishes.
  const source = run.source !== 'timer' ? 'By hand' : run.id.startsWith('sim:') ? 'Simulator' : 'Timer'
  return run.kind === 'correction' ? 'Correction' : run.kind === 'rerun' ? 'Rerun · ' + source : source
}
</script>

<template>
  <section class="card">
    <div class="section-heading"><h2>{{ heat.conflicted ? 'Choose the result for heat ' : 'Heat ' }}{{ heat.number }}{{ heat.conflicted ? '' : ' record' }}</h2><button class="text-button" @click="emit('close')">Back to race</button></div>
    <p v-if="heat.conflicted" role="alert" class="notice">This heat has conflicting results. Compare the lanes and choose the result that counts.</p>
    <div class="race-table-scroll" role="region" tabindex="0" aria-label="Compare recorded runs"><table>
      <thead><tr><th>Lane</th><th>Car</th><th v-for="(run,index) in runs" :key="run.id">Result {{ index + 1 }} · {{ label(run) }}<small>{{ run.actor || 'Operator unavailable' }} · {{ showDate(run.recordedAt) }}</small><small v-if="run.previousId">Follows result {{ runs.findIndex(previous => previous.id === run.previousId) + 1 }}</small>
        <strong v-if="run.id === heat.resultId">{{ heat.conflicted ? 'Currently counted' : 'Counts' }}</strong></th></tr></thead>
      <tbody><tr v-for="row in lanes" :key="row.lane"><th scope="row">{{ row.lane }}</th><td><CrewCar :car="row" /></td>
        <td v-for="run in runs" :key="run.id" class="race-figure">{{ result(run, row.lane) }}</td></tr></tbody>
      <tfoot v-if="writable && runs.length > 1 && heat.resultId"><tr><td colspan="2">Counted result</td><td v-for="(run,index) in runs" :key="run.id"><button v-if="heat.conflicted || run.id !== heat.resultId" class="secondary" :aria-label="'Count result ' + (index + 1)" @click="emit('choose',run.id,heat.resultId!)">Count this result</button></td></tr></tfoot>
    </table></div>
    <ul v-if="choices.length"><li v-for="choice in choices" :key="choice.id">{{ choice.actor }} selected result {{ runs.findIndex(row => row.id === choice.resultId) + 1 }} · {{ showDate(choice.recordedAt) }}</li></ul>
    <div v-if="writable && !heat.conflicted" class="actions"><button class="secondary" @click="emit('correct')">Correct result</button><button class="secondary" @click="emit('rerun')">Run heat {{ heat.number }} again</button></div>
  </section>
</template>
<style scoped>
th small,th strong { display: block; }
th small { font-weight: 400; }
</style>

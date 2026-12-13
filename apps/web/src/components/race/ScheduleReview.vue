<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CrewLane } from '../../race-results'
import { matchesSearch } from '../../roster'

const props = defineProps<{
  heats: { id:string; number:number; status:string; lanes:CrewLane[] }[]
  laneNumbers: readonly number[]
  entered: number
  writable: boolean
  started: boolean
}>()
const emit = defineEmits<{ generate: []; start: []; close: []; record: [id: string] }>()
const search = ref('')
const matches = computed(() => props.heats.flatMap(heat => heat.lanes.filter(row =>
  matchesSearch(search.value.replace(/^#/, ''), row.carName, row.racer, row.number)).map(lane => ({ heat:heat.number, lane }))))
</script>

<template>
  <section class="card">
    <div class="section-heading"><div><h2>Schedule</h2><p>{{ entered }} cars · {{ laneNumbers.length }} lanes · {{ heats.length }} heats</p></div>
      <div class="actions"><button v-if="writable && !started" class="secondary" :disabled="!entered || !laneNumbers.length" @click="emit('generate')">{{ heats.length ? 'Generate again' : 'Generate schedule' }}</button><button v-if="writable && heats.length && !started" class="primary" @click="emit('start')">Start racing</button><button class="text-button" @click="emit('close')">Back to race</button></div>
    </div>
    <p v-if="!laneNumbers.length" class="notice">Choose a track and its lanes in event setup.</p>
    <p v-else-if="!entered" class="notice">Check in a car and enter it in this race to generate its schedule.</p>
    <p v-else-if="!heats.length">Each entered car will run once in every lane in use.</p>
    <div v-if="heats.length" class="race-table-scroll" role="region" tabindex="0" aria-label="Heat schedule">
      <table><thead><tr><th>Heat</th><th v-for="lane in laneNumbers" :key="lane">Lane {{ lane }}</th><th>Status</th></tr></thead>
        <tbody><tr v-for="heat in heats" :key="heat.id"><th scope="row">{{ heat.number }}</th>
          <td v-for="lane in laneNumbers" :key="lane"><template v-if="heat.lanes.some(row => row.lane === lane)">#{{ heat.lanes.find(row => row.lane === lane)?.number }}</template><span v-else>—</span></td>
          <td><button v-if="heat.status === 'finished'" class="text-button" @click="emit('record', heat.id)">Recorded</button><span v-else>{{ heat.status === 'active' ? 'Racing' : 'Scheduled' }}</span></td></tr></tbody>
      </table>
    </div>
    <div v-if="heats.length" class="separated"><label for="schedule-search">Find a car’s heats</label><input id="schedule-search" v-model="search" type="search" placeholder="Car number or name" />
      <ul v-if="search.trim()"><li v-for="row in matches" :key="row.heat + '-' + row.lane.lane">Heat {{ row.heat }} · Lane {{ row.lane.lane }} · #{{ row.lane.number }} {{ row.lane.carName }}</li></ul>
      <p v-if="search.trim() && !matches.length" class="muted">No cars match this search.</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { tables, type DerbyStore, type previewEntryChange } from '@derby-deck/domain'
import { useRows } from '../../store'

const props = defineProps<{ store: DerbyStore; previews: ReturnType<typeof previewEntryChange>[] }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const races = useRows(props.store, tables.races)
const cars = useRows(props.store, tables.cars)
const byId = computed(() => new Map(cars.value.map(car => [car.id, car])))
function describe(id: string) {
  const car = byId.value.get(id)
  return car?.number ? '#' + car.number : car?.name ?? 'Car'
}
</script>

<template>
  <section class="card impact-review" aria-labelledby="impact-title">
    <h2 id="impact-title">Review schedule changes</h2>
    <article v-for="item in previews.filter(item => item.revision !== null && item.changed)" :key="item.raceId">
      <h3>{{ item.withdrawn ? 'Withdraw' : 'Enter' }} {{ describe(item.carId) }} · {{ races.find(race => race.id === item.raceId)?.name }}</h3>
      <p v-if="item.frozenThrough">Heats through {{ item.frozenThrough }} keep their assignments and results.</p>
      <div class="impact-grids">
        <div v-for="stage in ['before','after'] as const" :key="stage"><h4>{{ stage === 'before' ? 'Current upcoming heats' : 'Proposed upcoming heats' }} ({{ item[stage].length }})</h4>
          <ul v-if="item[stage].length"><li v-for="heat in item[stage]" :key="heat.number"><strong>Heat {{ heat.number }}</strong><span v-for="lane in heat.lanes" :key="lane.lane"> · Lane {{ lane.lane }} {{ describe(lane.carId) }}</span></li></ul>
          <p v-else>No upcoming heats.</p>
        </div>
      </div>
    </article>
    <div class="actions"><button class="primary" type="button" @click="emit('confirm')">Apply entry and schedule changes</button><button class="secondary" type="button" @click="emit('cancel')">Cancel</button></div>
  </section>
</template>

<style scoped>
.impact-review h4 { margin: 8px 0; }
.impact-review ul { padding-left: 18px; }
.impact-grids { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px,100%), 1fr)); gap: 16px; }
</style>

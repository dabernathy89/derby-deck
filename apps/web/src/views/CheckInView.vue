<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { checkInCar, applyEntryChange, previewEntryChange, nextCarNumber, tables, type DerbyStore } from '@derby-deck/domain'
import { useRows } from '../store'
import { matchesSearch, messageFor, useRoster } from '../roster'
import CarPhoto from '../components/CarPhoto.vue'
import EntryImpactReview from '../components/race/EntryImpactReview.vue'
import CarPhotoInput from '../components/CarPhotoInput.vue'
import '../roster.css'

const props = defineProps<{ store: DerbyStore; writable: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { roster } = useRoster(props.store)
const races = useRows(props.store, tables.races)
const entries = useRows(props.store, tables.entries)
const numberConflicts = useRows(props.store, tables.checkInConflicts)
const filter = ref<'expected' | 'checked' | 'all'>('expected')
const filters = [{ id: 'expected', name: 'Not checked in' }, { id: 'checked', name: 'Checked in' }, { id: 'all', name: 'All' }] as const
const search = ref('')
const selectedId = ref('')
const number = ref<number | ''>('')
const weight = ref<number | ''>('')
const photo = ref<string | null>(null)
const photoBusy = ref(false)
const raceIds = ref<string[]>([])
let initialIds: string[] = []
const saved = ref<{ carId: string; number: number } | null>(null)
const status = computed(() => {
  const latest = saved.value
  const car = latest && roster.value.find(car => car.id === latest.carId && car.number === latest.number)
  return car ? `${car.name} checked in as #${car.number}.` : ''
})
const unresolved = computed(() => {
  const cars = new Map(roster.value.map(car => [car.id, car]))
  return numberConflicts.value.flatMap(issue => {
    const car = cars.get(issue.carId), holder = cars.get(issue.holderCarId)
    return car && holder ? [{ ...issue, car, holder }] : []
  })
})
const selectedIssue = computed(() => unresolved.value.find(issue => issue.carId === selectedId.value))
const error = ref('')
const preview = ref<ReturnType<typeof previewEntryChange>[]>([])
const searchField = ref<HTMLInputElement>()
const detailTitle = ref<HTMLElement>()
const selected = computed(() => roster.value.find(car => car.id === selectedId.value))
const counts = computed(() => {
  const checked = roster.value.filter(car => car.number !== null).length
  return { all: roster.value.length, checked, expected: roster.value.length - checked }
})
const shown = computed(() => roster.value.filter(car => {
  return (filter.value === 'all' || (filter.value === 'checked') === (car.number !== null)) &&
    matchesSearch(search.value, car.name, car.racer.name, car.racer.group, car.number)
}))
const otherCars = computed(() => selected.value && roster.value.filter(car => car.racerId === selected.value!.racerId && car.id !== selectedId.value))
const conflict = computed(() => roster.value.find(car => car.number === number.value && car.id !== selectedId.value))
const nextNumber = computed(() => {
  const numbers = new Set(roster.value.map(car => car.number))
  let available = 1
  while (numbers.has(available)) available++
  return available
})
async function open(car: typeof roster.value[number]) {
  preview.value = []
  selectedId.value = car.id
  const issue = unresolved.value.find(row => row.carId === car.id)
  number.value = car.number ?? issue?.requestedNumber ?? nextCarNumber(props.store)
  weight.value = car.weightOz ?? ''
  photo.value = car.photo
  photoBusy.value = false
  initialIds = entries.value.filter(entry => entry.carId === car.id && !entry.withdrawn).map(entry => entry.raceId)
  raceIds.value = [...new Set([...initialIds, ...(issue?.pendingRaceIds ?? [])])]
  saved.value = null
  error.value = ''
  await nextTick()
  detailTitle.value?.focus()
}
async function close() {
  preview.value = []
  selectedId.value = ''
  error.value = ''
  await nextTick()
  searchField.value?.focus()
}
async function save() {
  const car = selected.value
  if (!props.writable || !car || photoBusy.value || number.value === '' || conflict.value) return
  error.value = ''
  try {
    const planChanges = () => [
      ...raceIds.value.filter(id => !initialIds.includes(id)).map(id => previewEntryChange(props.store, id, car.id, false, Number(number.value))),
      ...initialIds.filter(id => !raceIds.value.includes(id)).map(id => previewEntryChange(props.store, id, car.id, true, Number(number.value))),
    ]
    const plans = planChanges()
    if (plans.some(plan => plan.revision !== null && plan.changed) && JSON.stringify(plans) !== JSON.stringify(preview.value)) {
      if (preview.value.length) error.value = 'The schedule changed. Review the updated heats before confirming.'
      preview.value = plans
      return
    }
    checkInCar(props.store, car.id, { number: number.value, weightOz: weight.value === '' ? null : weight.value, photo: photo.value })
    for (const plan of plans) applyEntryChange(props.store, plan)
    emit('changed')
    saved.value = { carId: car.id, number: number.value }
    await close()
  } catch (cause) { error.value = messageFor(cause) }
}
</script>

<template>
  <div class="prep-workspace">
    <template v-if="!selected">
      <div><h1>Check-in</h1><p class="muted">{{ counts.checked }} of {{ counts.all }} cars checked in</p></div>
      <p v-if="status" role="status">{{ status }}</p>
      <section v-if="unresolved.length" class="card" aria-label="Car number conflicts">
        <h2>Car number conflicts</h2>
        <ul class="prep-list"><li v-for="issue in unresolved" :key="issue.carId" class="prep-record">
          <div class="row-detail"><strong>{{ issue.car.name }} · {{ issue.car.racer.name }}</strong><span>#{{ issue.requestedNumber }} was assigned to {{ issue.holder.name }} ({{ issue.holder.racer.name }}).</span></div>
          <button class="secondary" :aria-label="'Review number for ' + issue.car.name" @click="open(issue.car)">Review number</button>
        </li></ul>
      </section>
      <section class="card">
        <div class="field"><label for="arrival-search">Search cars</label><input id="arrival-search" ref="searchField" v-model="search" type="search" placeholder="Racer or car name" /></div>
        <div class="prep-tabs" aria-label="Check-in status"><button v-for="item in filters" :key="item.id" :aria-pressed="filter === item.id" @click="filter = item.id">{{ item.name }} ({{ counts[item.id] }})</button></div>
        <ul class="prep-list"><li v-for="car in shown" :key="car.id" class="prep-record">
          <CarPhoto :name="car.name" :photo="car.photo" />
          <div class="row-detail"><strong>{{ car.name }}</strong><span>{{ car.racer.name }} · {{ car.racer.group }}</span></div>
          <div class="prep-end"><span class="state-chip" :class="{checked: car.number !== null}">{{ car.number === null ? 'Not checked in' : 'Checked in · #' + car.number }}</span>
            <button class="secondary" :aria-label="(car.number === null && writable ? 'Check in ' : 'Open ') + car.name" @click="open(car)">{{ car.number === null && writable ? 'Check in' : 'Open' }}</button>
          </div>
        </li></ul>
        <p v-if="!shown.length" class="empty-state">{{ !counts.all ? 'No cars registered. Add a car to the roster to check it in.' : 'No cars match this list and search.' }}</p>
      </section>
    </template>
    <section v-else class="card">
      <div class="section-heading"><div><p class="muted">Check-in</p><h1 ref="detailTitle" tabindex="-1">{{ selected.name }}</h1><p>{{ selected.racer.name }} · {{ selected.racer.group }}</p></div>
        <button class="text-button" @click="close">Back to check-in</button>
      </div>
      <p v-if="selectedIssue" class="notice" role="alert">Two stations selected #{{ selectedIssue.requestedNumber }}. It belongs to {{ selectedIssue.holder.name }} ({{ selectedIssue.holder.racer.name }}). {{ writable ? 'Choose a free number for ' + selectedIssue.car.name + ' and update its physical label.' : 'Ask a check-in clerk to assign a free number to ' + selectedIssue.car.name + '.' }}</p>
      <p v-if="selected.description">{{ selected.description }}</p>
      <EntryImpactReview v-if="preview.length && writable" :previews="preview" :store="store" @cancel="preview = []" @confirm="save" />
      <p v-if="preview.length && error" role="alert" class="notice">{{ error }}</p>
      <form v-else-if="writable && !preview.length" class="inspection-form" :key="selected.id" @submit.prevent="save">
        <CarPhotoInput v-model="photo" :name="selected.name" @busy="photoBusy = $event" />
        <div class="prep-fields">
          <div class="field"><label for="inspection-number">Car number</label><input id="inspection-number" v-model.number="number" type="number" min="1" step="1" required :readonly="selected.number !== null" :aria-invalid="!!conflict" :aria-describedby="conflict ? 'number-conflict' : 'number-hint'" />
            <small id="number-hint" v-if="number === nextNumber && selected.number === null">Next free number</small></div>
          <div class="field"><label for="inspection-weight">Weight</label><div class="unit-field"><input id="inspection-weight" v-model.number="weight" type="number" min="0.001" step="any" aria-describedby="weight-unit" /><span id="weight-unit">oz</span></div></div>
        </div>
        <div id="number-conflict" v-if="conflict" role="alert" class="conflict-message">
          <strong>{{ number }} is used by {{ conflict.name }}</strong><p>{{ conflict.racer.name }} · {{ conflict.racer.group }}</p>
          <button class="text-button" type="button" @click="number = nextNumber">Use {{ nextNumber }}, the next free number</button>
        </div>
        <fieldset v-if="races.length"><legend>Races</legend><div class="row-choices"><label v-for="race in races" :key="race.id" class="inline-check">
          <input type="checkbox" :value="race.id" v-model="raceIds" />{{ race.name }}</label></div></fieldset>
        <p v-if="error" class="notice" role="alert">{{ error }}</p>
        <div class="actions inspection-actions"><button type="button" class="secondary" @click="close">Cancel</button><button type="submit" class="primary" :disabled="!!conflict || photoBusy">{{ selected.number === null ? 'Check in #' + number : 'Save check-in' }}</button></div>
      </form>
      <template v-if="!writable"><CarPhoto :photo="selected.photo" :name="selected.name" /><p>{{ selected.number === null ? 'Not checked in' : 'Checked in · #' + selected.number }}</p></template>
      <div v-if="otherCars?.length" class="separated"><h3>Other cars for {{ selected.racer.name }}</h3>
        <ul class="prep-list"><li v-for="car in otherCars" :key="car.id" class="prep-record"><CarPhoto :photo="car.photo" :name="car.name" /><strong>{{ car.name }}</strong><span class="state-chip">{{ car.number === null ? 'Not checked in' : 'Checked in · #' + car.number }}</span></li></ul>
      </div>
    </section>
  </div>
</template>

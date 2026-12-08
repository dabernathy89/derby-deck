<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { registerCar, registerRacer, updateCar, type DerbyStore } from '@derby-deck/domain'
import { useRoster, matchesSearch, messageFor } from '../roster'
import CarPhoto from '../components/CarPhoto.vue'
import CarPhotoInput from '../components/CarPhotoInput.vue'
import RosterImport from '../components/RosterImport.vue'
import '../roster.css'

const props = defineProps<{ store: DerbyStore; writable: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { district, denOptions, people, roster } = useRoster(props.store)
const search = ref('')
const filterDen = ref('')
const editingCarId = ref('')
const selectedId = ref('')
const panel = ref<'' | 'racer' | 'car' | 'import'>('')
const racerName = ref('')
const denId = ref('')
const carName = ref('')
const description = ref('')
const photo = ref<string | null>(null)
const photoBusy = ref(false)
const status = ref('')
const error = ref('')
const racerField = ref<HTMLInputElement>()
const carField = ref<HTMLInputElement>()
const detailsTitle = ref<HTMLElement>()
const selected = computed(() => people.value.find(item => item.id === selectedId.value))
const selectedCars = computed(() => roster.value.filter(item => item.racerId === selectedId.value))
const displayed = computed(() => {
  const rows = roster.value.map(car => ({ car: car as typeof car | null, person: car.racer }))
  const withCars = new Set(roster.value.map(car => car.racerId))
  for (const person of people.value) if (!withCars.has(person.id)) rows.push({ car: null, person })
  return rows.filter(({ car, person }) => (!filterDen.value || person.denId === filterDen.value) &&
    matchesSearch(search.value, person.name, person.group, car?.name || '', car?.number ?? null))
})
const missingPhotos = computed(() => roster.value.filter(car => !car.photo).length)
function backToRoster() {
  selectedId.value = ''
  panel.value = ''
  error.value = ''
}
async function openPanel(value: typeof panel.value) {
  panel.value = value
  error.value = ''
  status.value = ''
  if (value === 'racer') { racerName.value = ''; denId.value = denOptions.value.length === 1 ? denOptions.value[0].id : '' }
  if (value === 'car') { editingCarId.value = ''; carName.value = ''; description.value = ''; photo.value = null; photoBusy.value = false }
  await nextTick()
  if (value === 'racer') racerField.value?.focus()
  if (value === 'car') carField.value?.focus()
}
async function choose(id: string) {
  selectedId.value = id
  await openPanel('')
  detailsTitle.value?.focus()
}
async function editCar(car: typeof roster.value[number]) {
  selectedId.value = car.racerId
  await openPanel('car')
  editingCarId.value = car.id
  carName.value = car.name
  description.value = car.description
  photo.value = car.photo
}
async function saveRacer() {
  if (!props.writable) return
  error.value = ''
  try {
    const id = registerRacer(props.store, racerName.value, denId.value)
    emit('changed')
    search.value = ''
    await choose(id)
    status.value = 'Racer registered.'
  } catch (cause) { error.value = messageFor(cause) }
}
async function saveCar() {
  if (!props.writable || !selected.value || photoBusy.value) return
  error.value = ''
  try {
    const details = { name: carName.value, description: description.value, photo: photo.value }
    if (editingCarId.value) updateCar(props.store, editingCarId.value, details)
    else registerCar(props.store, selected.value.id, details)
    emit('changed')
    await openPanel('')
    detailsTitle.value?.focus()
    status.value = editingCarId.value ? 'Car updated.' : 'Car registered. Its number will be assigned at check-in.'
  } catch (cause) { error.value = messageFor(cause) }
}
function imported(count: number) {
  panel.value = ''
  status.value = 'Roster import complete. ' + count + (count === 1 ? ' row reviewed.' : ' rows reviewed.')
}
</script>

<template>
  <div class="prep-workspace">
    <div v-if="!selected" class="section-heading"><div><p class="muted">Event</p><h1>Roster</h1>
        <p class="muted">{{ people.length }} {{ people.length === 1 ? 'racer' : 'racers' }} · {{ roster.length }} {{ roster.length === 1 ? 'car' : 'cars' }} · {{ missingPhotos }} without a photo</p></div>
      <div v-if="writable" class="actions"><button class="secondary" @click="openPanel('import')">Import roster</button><button class="primary" @click="openPanel('racer')">Add racer</button></div>
    </div>
    <p v-if="status" role="status">{{ status }}</p>
    <RosterImport v-if="panel === 'import' && writable" :store="store" :district="district" :writable="writable" @close="openPanel('')" @changed="emit('changed')" @imported="imported" />
    <section v-if="panel === 'racer' && writable" class="card">
      <h3>Add racer</h3>
      <div v-if="!denOptions.length" class="notice">Add a den in event setup before registering a racer.
        <div class="actions"><RouterLink :to="'/events/' + store.storeId + '/setup'">Open event setup</RouterLink><button class="secondary" @click="openPanel('')">Cancel</button></div></div>
      <form v-else @submit.prevent="saveRacer">
        <div class="prep-fields"><div class="field"><label for="racer-name">Racer name</label><input id="racer-name" ref="racerField" v-model.trim="racerName" required maxlength="120" /></div>
          <div class="field"><label for="racer-den">Den</label><select id="racer-den" v-model="denId" required><option value="" disabled>Choose a den</option><option v-for="den in denOptions" :key="den.id" :value="den.id">{{ den.label }}</option></select></div></div>
        <p v-if="error" role="alert" class="notice">{{ error }}</p>
        <div class="actions"><button class="primary" type="submit">Save racer</button><button class="secondary" type="button" @click="openPanel('')">Cancel</button></div>
      </form>
    </section>
    <template v-if="!selected && !panel">
      <div class="prep-fields">
        <div class="field"><label for="roster-search">Search roster</label><input id="roster-search" v-model="search" type="search" placeholder="Racer or car name" /></div>
        <div class="field"><label for="filter-den">Den</label><select id="filter-den" v-model="filterDen"><option value="">All dens</option><option v-for="den in denOptions" :key="den.id" :value="den.id">{{ den.label }}</option></select></div>
      </div>
      <div class="card roster-table"><table><thead><tr><th>Car</th><th>Racer</th><th>{{ district ? 'Pack and den' : 'Den' }}</th><th>Number</th><th><span class="hidden-label">Action</span></th></tr></thead>
        <tbody><tr v-for="{person,car} in displayed" :key="car?.id || person.id">
          <td><span v-if="car" class="car-identity"><CarPhoto :name="car.name" :photo="car.photo" />{{ car.name }}</span><span v-else class="muted">No car registered</span></td>
          <td>{{ person.name }}</td><td>{{ person.group }}</td><td>{{ car?.number === null || !car ? '—' : '#' + car.number }}</td>
          <td><button class="text-button" :aria-label="(writable ? 'Edit ' : 'Open ') + [car?.name, person.name].filter(Boolean).join(' · ')" @click="writable && car ? editCar(car) : choose(person.id)">{{ writable ? 'Edit' : 'Open' }}</button></td>
        </tr></tbody>
      </table>
      <p v-if="!displayed.length" class="empty-state">{{ people.length ? 'No racers match this search and den.' : 'No racers registered.' }}</p></div>
    </template>
      <section v-if="selected" class="card">
        <button @click="backToRoster" class="text-button">Back to roster</button>
        <div class="section-heading"><div><h1 ref="detailsTitle" tabindex="-1">{{ selected.name }}</h1><p class="muted">{{ selected.group }}</p></div><button v-if="writable" class="secondary" @click="openPanel('car')">Add car</button></div>
        <ul class="prep-list"><li v-for="car in selectedCars" :key="car.id" class="car-record">
          <CarPhoto :name="car.name" :photo="car.photo" /><div class="row-detail"><strong>{{ car.number === null ? '' : '#' + car.number + ' · ' }}{{ car.name }}</strong><span>{{ car.description }}</span><span class="muted">{{ car.number === null ? 'Not checked in' : 'Checked in' }}</span></div>
          <button v-if="writable" class="text-button" :aria-label="'Edit ' + car.name" @click="editCar(car)">Edit</button>
        </li></ul>
        <p v-if="!selectedCars.length" class="empty-state">No cars registered for this racer.</p>
        <form v-if="panel === 'car' && writable" class="separated" @submit.prevent="saveCar">
          <h3>{{ editingCarId ? 'Edit car' : 'Add car for ' + selected.name }}</h3>
          <label for="car-name">Car name</label><input id="car-name" ref="carField" v-model.trim="carName" required maxlength="120" />
          <label for="car-description">Description (optional)</label><textarea id="car-description" v-model.trim="description" maxlength="2000"></textarea>
          <CarPhotoInput v-model="photo" :name="carName" @busy="photoBusy = $event" />
          <p v-if="error" role="alert" class="notice">{{ error }}</p>
          <div class="actions"><button class="primary" type="submit" :disabled="photoBusy">Save car</button><button type="button" class="secondary" @click="openPanel('')">Cancel</button></div>
        </form>
      </section>
  </div>
</template>

<style scoped>
.car-record { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.roster-table { padding: 0 12px; }
.roster-table table { margin: 0; }
.roster-table table td:last-child { text-align: right; }
.roster-table .empty-state { padding: 12px; }
.roster-table .car-identity { flex-wrap: nowrap; }
.hidden-label { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
@media (max-width: 700px) {
  .roster-table thead { position: absolute; clip-path: inset(50%); }
  .roster-table tr { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 2px 8px; padding: 12px 0; border-bottom: 1px solid #d3ddde; }
  .roster-table td { border: 0; padding: 0; grid-column: 1; }
  .roster-table td:first-child { font-weight: 700; }
  .roster-table td:last-child { grid-column: 2; grid-row: 1 / 4; align-self: center; }
}
</style>

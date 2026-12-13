<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { tables, addPack, addDen, addTrack, updateTrack, createRace, setRaceSettings, type DerbyStore, type RaceSettings, type ResultMode } from '@derby-deck/domain'
import { scoringNames } from '../race-results'
import { useRows } from '../store'
import VolunteerAccess from '../components/VolunteerAccess.vue'

const props = defineProps<{ store: DerbyStore; writable: boolean; owner?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const store = props.store
const event = useRows(store, tables.events.first())
const packs = useRows(store, tables.packs)
const dens = useRows(store, tables.dens)
const tracks = useRows(store, tables.tracks)
const races = useRows(store, tables.races)
const racers = useRows(store, tables.racers)
const isDistrict = computed(() => event.value?.kind === 'district')
type Form = 'pack' | 'den' | 'race' | 'track'
const form = ref<Form | ''>('')
const editing = ref('')
const name = ref('')
const packId = ref('')
const laneCount = ref(4)
const laneIds = ref<number[]>([1,2,3,4])
const mode = ref<ResultMode>('time')
function defaults(): RaceSettings {
  return { trackId: tracks.value[0]?.id ?? null, scoring:'average', precision:3, overallAwards:3, denAwards:3, denOverrides:{}, multipleAwards:true }
}
const settings = ref(defaults())
const overrides = ref<Record<string,string | number>>({})
const message = ref('')
const error = ref('')
const formTitle = computed(() => (editing.value ? 'Edit ' : 'Add ') + form.value)
watch(laneCount, (n,old) => {
  if (!Number.isInteger(n) || n<1 || n>64) return
  laneIds.value = laneIds.value.filter(i=>i<=n)
  for (let i=old+1; i<=n; i++) if (i>0 && !laneIds.value.includes(i)) laneIds.value.push(i)
}, {flush:'sync'})
function start(which:Form,id='') {
  const race = races.value.find(r=>r.id===id)
  const track = tracks.value.find(t=>t.id===id)
  form.value = which
  editing.value = id
  name.value = race?.name ?? track?.name ?? ''
  packId.value = packs.value[0]?.id ?? ''
  mode.value = race?.mode ?? 'time'
  settings.value = race ? {trackId:race.trackId,scoring:race.scoring,precision:race.precision as 3|4,overallAwards:race.overallAwards,denAwards:race.denAwards,denOverrides:race.denOverrides,multipleAwards:race.multipleAwards} : defaults()
  overrides.value = {...settings.value.denOverrides}
  laneCount.value = track?.laneCount ?? 4
  laneIds.value = track ? [...track.activeLanes] : [1,2,3,4]
  message.value = ''
  error.value = ''
}
function save() {
  if (!props.writable) return
  try {
    if (form.value==='pack') addPack(store,name.value)
    if (form.value==='den') addDen(store,name.value,isDistrict.value ? packId.value : null)
    if (form.value==='track') {
      if (editing.value) updateTrack(store,editing.value,name.value,laneCount.value,laneIds.value)
      else addTrack(store,name.value,laneCount.value,laneIds.value)
    }
    if (form.value==='race') {
      const denOverrides = Object.fromEntries(Object.entries(overrides.value).filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)]))
      const options = {...settings.value,denOverrides}
      if (editing.value) setRaceSettings(store,editing.value,{...options,name:name.value,mode:mode.value})
      else createRace(store,name.value,mode.value,options)
    }
    message.value = name.value.trim() + ' saved.'
    form.value = ''
    error.value = ''
    emit('changed')
  } catch (e) { error.value = e instanceof Error ? e.message : 'Review the fields and save again.' }
}
function denLabel(den: typeof dens.value[number]) {
  const pack = packs.value.find(p=>p.id===den.packId)
  return pack ? pack.name + ' · ' + den.name : den.name
}
</script>
<template>
  <header class="workspace-title"><p class="muted">{{ form ? 'Event · Setup' : 'Event' }}</p><h1>{{ form ? formTitle : 'Setup' }}</h1>
    <p v-if="!form">{{ isDistrict ? packs.length + ' packs · ' : '' }}{{ dens.length }} {{ dens.length===1?'den':'dens' }} · {{ races.length }} {{ races.length===1?'race':'races' }}</p></header>
  <p v-if="message" role="status" class="success-note">{{ message }}</p>
  <form v-if="form && writable" class="card setup-form" @submit.prevent="save">
    <label :for="'new-'+form">{{ {den:'Den name',pack:'Pack name',track:'Track name',race:'Race name'}[form] }}</label>
    <input :id="'new-'+form" v-model="name" required maxlength="120" autofocus>
    <template v-if="form==='den' && isDistrict"><label for="den-pack">Pack</label><select id="den-pack" v-model="packId" required><option disabled value="">Choose a pack</option><option v-for="p in packs" :key="p.id" :value="p.id">{{ p.name }}</option></select></template>
    <template v-if="form==='track'">
      <label for="lane-count">Number of lanes</label><input id="lane-count" v-model.number="laneCount" type="number" min="1" max="64" required>
      <fieldset><legend>Lanes in use</legend><div class="field-options"><label v-for="lane in Math.max(0,Math.min(64,Math.floor(laneCount)||0))" :key="lane"><input v-model="laneIds" type="checkbox" :value="lane">Lane {{ lane }}</label></div></fieldset>
    </template>
    <template v-if="form==='race'">
      <label for="race-format">Result format</label><select id="race-format" v-model="mode"><option value="time">Elapsed time</option><option value="place">Finish place</option></select>
      <label for="race-score">Scoring method</label><select id="race-score" v-model="settings.scoring"><option v-for="(label,key) in scoringNames" :value="key" :key="key">{{ label }}</option></select>
      <label for="race-track">Track</label><select id="race-track" v-model="settings.trackId"><option :value="null">Unassigned</option><option v-for="t in tracks" :key="t.id" :value="t.id">{{ t.name }}</option></select>
      <label for="precision">Decimal places</label><select id="precision" v-model="settings.precision"><option :value="3">3</option><option :value="4">4</option></select>
      <fieldset><legend>Speed awards</legend><div class="field-grid"><label>Overall<input v-model.number="settings.overallAwards" type="number" min="0" required></label><label>Each den<input v-model.number="settings.denAwards" type="number" min="0" required></label></div>
        <details v-if="dens.length"><summary>Awards by den</summary><label v-for="d in dens" :key="d.id">{{ denLabel(d) }}<input v-model="overrides[d.id]" type="number" min="0" :placeholder="String(settings.denAwards)+' (den default)'"></label></details>
        <label class="inline-check"><input v-model="settings.multipleAwards" type="checkbox">A racer can receive more than one award</label>
      </fieldset>
    </template>
    <p v-if="error" role="alert" class="notice">{{ error }}</p><div class="actions"><button class="primary" type="submit">Save {{ form }}</button><button class="secondary" type="button" @click="form=''">Cancel</button></div>
  </form>
  <div v-else class="setup-cards">
    <section class="card"><div class="section-heading"><h2>Races</h2><button v-if="writable" class="secondary" @click="start('race')">Add race</button></div>
      <div v-if="races.length" class="table-wrap"><table><thead><tr><th>Race</th><th>Result</th><th>Scoring</th><th>Awards</th><th v-if="writable"><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="race in races" :key="race.id"><th scope="row">{{ race.name }}</th><td>{{ race.mode==='time'?'Elapsed time':'Finish place' }}</td><td>{{ scoringNames[race.scoring] }}</td><td>{{ race.overallAwards }} overall · {{ race.denAwards }} per den</td><td v-if="writable"><button class="text-button" :aria-label="'Edit '+race.name" @click="start('race',race.id)">Edit</button></td></tr></tbody></table></div><p v-else class="muted">No races added.</p>
    </section>
    <section class="card tracks-card"><div class="section-heading"><h2>Times and track</h2><button v-if="writable" class="secondary" @click="start('track')">Add track</button></div><p v-if="!tracks.length" class="muted">No tracks configured.</p><div v-for="t in tracks" :key="t.id" class="setup-row"><div><strong>{{ t.name }}</strong><p>Lanes in use · {{ t.activeLanes.join(', ') }}</p></div><button v-if="writable" class="text-button" :aria-label="'Edit '+t.name" @click="start('track',t.id)">Edit</button></div></section>
    <section class="card groups-card"><div v-if="isDistrict" class="section-heading"><h2>Packs</h2><button v-if="writable" class="secondary" @click="start('pack')">Add pack</button></div><ul v-if="isDistrict && packs.length"><li v-for="p in packs" :key="p.id">{{ p.name }}</li></ul><p v-if="isDistrict && !packs.length" class="muted">Add a pack before adding its dens.</p>
      <div class="section-heading"><h2>Dens</h2><button v-if="writable" :disabled="isDistrict && !packs.length" class="secondary" @click="start('den')">Add den</button></div><p v-if="!dens.length" class="muted">No dens added.</p><div v-for="d in dens" :key="d.id" class="setup-row"><strong>{{ denLabel(d) }}</strong><span>{{ racers.filter(r=>r.denId===d.id).length }} racers</span></div>
    </section>
    <VolunteerAccess v-if="owner" :store-id="store.storeId" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { makeFamilyPage, raceStandings, standingsData$, tables, type DerbyStore, type FamilyEntry, type FamilyFields } from '@derby-deck/domain'
import { getPublication, publishResults, withdrawResults } from '../publication'
import FamilyResults from '../components/FamilyResults.vue'
import { useRows } from '../store'
import { messageFor } from '../roster'
import '../roster.css'

const props = defineProps<{store: DerbyStore; writable: boolean; raceId?: string}>()
const data = useRows(props.store,standingsData$)
const event = useRows(props.store,tables.events.first())
const selected = ref(props.raceId || '')
const race = computed(() => data.value.races.find(row => row.id === selected.value) || data.value.races[0])
watch(() => props.raceId, id => { if (id) selected.value = id })
const initialFields = (): FamilyFields => ({place:true,number:true,photo:false,name:'none',den:false,score:false})
const fields = ref<FamilyFields>(initialFields())
const status = shallowRef<Awaited<ReturnType<typeof getPublication>>>()
const busy = ref(false)
const confirmingWithdrawal = ref(false)
const failure = ref('')
const feedback = ref('')
const revision = ref('')
const loading = ref(false)
const raceKey = computed(() => race.value?.id || '')
const entries = computed<FamilyEntry[]>(() => raceStandings(data.value,raceKey.value).rows.filter(row => row.place !== null).map(row => ({
  place:row.place,number:row.number,photo:row.photo,racer:row.racerName,den:row.denName,
  score:race.value?.mode === 'place' ? row.displayScore + (row.points === 1 ? ' point' : ' points') : row.displayScore + ' s',
})))
const preview = computed(() => makeFamilyPage(event.value?.name || 'Event',race.value?.name || 'Race',fields.value,entries.value))
const hasFields = computed(() => Object.entries(fields.value).some(([key,v]) => key === 'name' ? v !== 'none' : v === true))
const changedFields = computed(() => status.value?.fields && (Object.keys(fields.value) as (keyof FamilyFields)[]).some(key => fields.value[key] !== status.value!.fields![key]))
const changedResults = computed(() => !!status.value?.publishedAt && !!revision.value && status.value.sourceRevision !== revision.value)
const showDiff = computed(() => changedResults.value || changedFields.value)
const source = computed(() => JSON.stringify([event.value?.name,race.value?.name,race.value?.scoring,race.value?.precision,entries.value,
  data.value.heats.filter(heat => heat.raceId === raceKey.value).sort((a,b) => a.number - b.number).map(heat => [heat.id,heat.resultId,heat.conflicted])]))
watch(source, async (payload,_,onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  revision.value = ''
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload))
  if (current) revision.value = Array.from(new Uint8Array(bytes),n => n.toString(16).padStart(2,'0')).join('')
}, {immediate:true,flush:'sync'})
async function refresh(keepFields = false) {
  const id = raceKey.value
  if (!id) return
  loading.value = true
  failure.value = ''
  try {
    const next = await getPublication(props.store.storeId,id)
    if (id !== raceKey.value) return
    status.value = next
    if (!keepFields) fields.value = {...(next.fields || initialFields())}
  } catch (cause) {
    if (id === raceKey.value) { status.value = undefined; failure.value = messageFor(cause) }
  } finally { if (id === raceKey.value) loading.value = false }
}
watch(raceKey, () => {
  status.value = undefined
  fields.value = initialFields()
  confirmingWithdrawal.value = false
  feedback.value = ''
  void refresh()
}, {immediate:true})
async function commit(withdraw: boolean) {
  const id = raceKey.value
  if (!props.writable || !id || !status.value || busy.value || !race.value || !event.value) return
  busy.value = true
  failure.value = ''
  feedback.value = ''
  try {
    if (withdraw) await withdrawResults(props.store.storeId,id,status.value.version)
    else {
      if (!hasFields.value || !revision.value) throw new Error('Select the fields to publish and review the phone preview.')
      const publicationEntries = fields.value.photo ? entries.value : entries.value.map(entry => ({...entry,photo:null}))
      await publishResults(props.store.storeId,id,status.value.version,{eventName:event.value.name,raceName:race.value.name,fields:{...fields.value},entries:publicationEntries,sourceRevision:revision.value})
    }
    if (id !== raceKey.value) return
    await refresh(true)
    confirmingWithdrawal.value = false
    feedback.value = withdraw ? 'Published results withdrawn.' : 'Family results published.'
  } catch (cause) {
    if (id !== raceKey.value) return
    await refresh(true)
    failure.value = messageFor(cause)
  } finally { busy.value = false }
}
</script>

<template>
  <div class="prep-workspace">
    <div class="section-heading"><div><p class="muted">Results</p><h1>Publish</h1><p v-if="race">{{ race.name }} · {{ status?.publishedAt ? 'Published ' + new Date(status.publishedAt).toLocaleString() : status ? 'Not published' : loading ? 'Checking publication status' : 'Publication status unavailable' }}</p></div>
      <a v-if="status?.publishedAt" :href="status.url" target="_blank" rel="noopener">Family results link</a>
    </div>
    <p v-if="failure" role="alert" class="notice">{{ failure }} <button v-if="!status" class="text-button" @click="refresh(true)">Retry</button></p>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <template v-if="race">
      <div class="field pick-race"><label for="publish-race">Race</label><select id="publish-race" :value="race.id" :disabled="busy" @change="selected = ($event.target as HTMLSelectElement).value"><option v-for="item in data.races" :key="item.id" :value="item.id">{{ item.name }}</option></select></div>
      <p v-if="changedResults" class="notice" role="status">Results changed after publishing. Families see the last published results until you publish the correction.</p>
      <div class="publication-layout">
        <div class="preview-column"><h2>Phone preview</h2><div class="phone-preview" data-testid="family-preview"><FamilyResults :page="preview" /></div></div>
        <section class="card"><h2>Shown to families</h2>
          <fieldset :disabled="!writable || busy" class="publish-fields"><legend class="sr-only">Fields to publish</legend>
            <label class="inline-check"><input type="checkbox" v-model="fields.place" />Place</label>
            <label class="inline-check"><input type="checkbox" v-model="fields.number" />Car number</label>
            <label class="inline-check"><input type="checkbox" v-model="fields.photo" />Car photo</label>
            <div class="field"><label for="family-name">Racer name</label><select id="family-name" v-model="fields.name"><option value="none">Hide name</option><option value="initial">First name and last initial</option><option value="full">Full name</option></select></div>
            <label class="inline-check"><input type="checkbox" v-model="fields.den" />Den</label>
            <label class="inline-check"><input type="checkbox" v-model="fields.score" />{{ race.mode === 'time' ? 'Times' : 'Points' }}</label>
          </fieldset>
          <p v-if="!hasFields" role="status" class="notice">Select at least one field to publish.</p>
          <p v-else-if="!entries.length" class="muted">Record a heat to publish results for this race.</p>
          <div v-if="writable && !confirmingWithdrawal" class="actions">
            <button class="primary" :disabled="busy || loading || !status || !hasFields || !entries.length || !revision || (!!status.publishedAt && !showDiff)" @click="commit(false)">{{ status?.publishedAt ? 'Publish correction' : 'Publish ' + race.name + ' results' }}</button>
            <button v-if="status?.publishedAt" class="secondary" :disabled="busy" @click="confirmingWithdrawal = true">Withdraw results</button>
          </div>
          <div v-if="confirmingWithdrawal" class="notice"><p>Withdraw the family results for {{ race.name }}?</p><div class="actions"><button class="primary" :disabled="busy" @click="commit(true)">Confirm withdrawal</button><button class="secondary" :disabled="busy" @click="confirmingWithdrawal = false">Cancel</button></div></div>
        </section>
      </div>
    </template>
    <p v-else class="card">No races created. Add a race in event setup.</p>
  </div>
</template>
<style scoped>
.pick-race { max-width:360px; }
.publication-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(260px,1fr); gap:24px; align-items:start; }
.preview-column { min-width:0; }
.phone-preview { max-width:390px; margin-top:12px; background:white; border:1px solid var(--color-border-strong); border-radius:12px; overflow:hidden; min-height:300px; }
.publish-fields { display:grid; gap:3px; }
@media(max-width:760px) { .publication-layout { grid-template-columns:1fr; } }
</style>

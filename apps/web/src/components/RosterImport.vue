<script setup lang="ts">
import { computed, ref } from 'vue'
import { importRoster, previewRoster, type DerbyStore, type RosterRow } from '@derby-deck/domain'
import { readRosterFile } from '../roster-files'
import { messageFor, useRoster } from '../roster'
import CarPhoto from './CarPhoto.vue'

const props = defineProps<{ store: DerbyStore; district: boolean; writable: boolean }>()
const emit = defineEmits<{ changed: []; close: []; imported: [number] }>()
const { people } = useRoster(props.store)
const file = ref<File>()
const preview = ref<ReturnType<typeof previewRoster>>([])
const sourceRows = ref<RosterRow[]>([])
const filter = ref<'all' | 'added' | 'changed' | 'unchanged'>('all')
const statuses = ['all', 'added', 'changed', 'unchanged'] as const
const shown = computed(() => filter.value === 'all' ? preview.value : preview.value.filter(item => item.status === filter.value))
const busy = ref(false)
const error = ref('')
const counts = computed(() => {
  const summary = { added: 0, changed: 0, unchanged: 0 }
  for (const item of preview.value) summary[item.status]++
  return summary
})
const packsByRacerName = computed(() => {
  const names = new Map<string, Set<string>>()
  const add = (name: string, pack: string) => {
    const key = name.trim().toLocaleLowerCase()
    const values = names.get(key) ?? new Set<string>()
    if (pack) values.add(pack)
    names.set(key, values)
  }
  for (const racer of people.value) add(racer.name, racer.pack)
  for (const { row } of preview.value) add(row.racer, row.pack || '')
  return names
})
function notes(item: typeof preview.value[number]) {
  const details = [...item.changes]
  const packs = packsByRacerName.value.get(item.row.racer.toLocaleLowerCase())
  const other = [...(packs || [])].filter(pack => pack !== item.row.pack)
  if (other.length) details.push('Same racer name in ' + other.join(', '))
  return details.join(' · ') || '—'
}
function changeFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  filter.value = 'all'
  preview.value = []
  sourceRows.value = []
  error.value = ''
}
async function review() {
  if (!file.value || busy.value) return
  busy.value = true
  error.value = ''
  preview.value = []
  try {
    sourceRows.value = await readRosterFile(file.value)
    if (!sourceRows.value.length) throw new Error('The roster is empty. Choose a file with at least one racer and car.')
    preview.value = previewRoster(props.store, sourceRows.value)
  } catch (cause) { error.value = messageFor(cause) }
  finally { busy.value = false }
}
function apply() {
  if (!preview.value.length || !props.writable) return
  error.value = ''
  try {
    const current = previewRoster(props.store, sourceRows.value)
    if (JSON.stringify(current) !== JSON.stringify(preview.value)) {
      preview.value = current
      throw new Error('The event roster changed. Review the updated rows before confirming.')
    }
    importRoster(props.store, sourceRows.value)
    emit('changed')
    emit('imported', current.length)
  } catch (cause) { error.value = messageFor(cause) }
}
</script>

<template>
  <section class="card" aria-labelledby="import-title">
    <div class="section-heading"><h2 id="import-title">Import roster</h2><button type="button" class="text-button" @click="emit('close')">Close import</button></div>
    <form @submit.prevent="review">
      <label for="roster-file">Roster file</label>
      <input id="roster-file" type="file" accept=".csv,.json,text/csv,application/json" required :disabled="busy" @change="changeFile" />
      <p class="muted">Choose a CSV or JSON file with one row per car.</p>
      <details>
        <summary>File columns</summary>
        <p><strong>Required</strong> · {{ district ? 'pack, den, racer, car' : 'den, racer, car' }}</p>
        <p><strong>Optional</strong> · description, photo, racerKey, carKey</p>
        <p>Use the same racerKey and carKey on corrected lists to match renamed racers and cars. For a photo, include an embedded image data URL.</p>
      </details>
      <button type="submit" class="secondary" :disabled="!file || busy">{{ busy ? 'Reading roster…' : 'Review import' }}</button>
    </form>
    <p v-if="error" role="alert" class="notice">{{ error }}</p>
    <div v-if="preview.length" class="separated">
      <h3>Import preview</h3>
      <p role="status">{{ counts.added }} added · {{ counts.changed }} changed · {{ counts.unchanged }} unchanged</p>
      <p class="muted">{{ file?.name }} · {{ preview.length }} rows · {{ preview.filter(item => item.row.photo).length }} with photos</p>
      <div class="prep-tabs" aria-label="Import changes"><button v-for="item in statuses" :key="item" type="button" :aria-pressed="filter === item" @click="filter = item">{{ {all:'All',added:'Added',changed:'Changed',unchanged:'Unchanged'}[item] }}</button></div>
      <div class="prep-table-scroll" tabindex="0" role="region" aria-label="Roster import preview">
        <table><thead><tr><th>Change</th><th>Racer</th><th v-if="district">Pack</th><th>Den</th><th>Car</th><th>Notes</th></tr></thead>
        <tbody><tr v-for="(item, index) in shown" :key="index"><td>{{ {added:'Added', changed:'Changed', unchanged:'Unchanged'}[item.status] }}</td><td>{{ item.row.racer }}</td><td v-if="district">{{ item.row.pack }}</td><td>{{ item.row.den }}</td>
          <td><span class="car-identity"><CarPhoto :name="item.row.car" :photo="item.row.photo" />{{ item.row.car }}</span></td><td>{{ notes(item) }}</td></tr></tbody></table>
      </div>
      <div class="actions"><button type="button" class="primary" :disabled="!writable" @click="apply">Confirm import</button></div>
    </div>
  </section>
</template>

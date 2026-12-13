<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { events, standingsData$, tables, type DerbyStore, type ExportFormat, type ExportGroup } from '@derby-deck/domain'
import { useRows } from '../store'
import { buildResultFile, csvResults, fileFingerprint, type ExportSelection } from '../result-file'

const props=defineProps<{store:DerbyStore;writable:boolean;raceId?:string}>()
const emit=defineEmits<{changed:[]}>()
const event=useRows(props.store,tables.events.first())
const data=useRows(props.store,standingsData$)
const history=useRows(props.store,tables.resultExports.orderBy('at','desc'))
const raceId=ref(props.raceId || data.value.races[0]?.id || '')
const scope=ref<ExportGroup>('overall')
const groupId=ref<string|null>(null)
const format=ref<ExportFormat>('csv')
const busy=ref(false)
const error=ref('')
const message=ref('')
const fingerprints=ref<Record<string,string>>({})
const options=computed(()=>scope.value==='pack'?data.value.packs:data.value.dens.map(den=>{
  const pack=data.value.packs.find(p=>p.id===den.packId)
  return {id:den.id,name:pack?pack.name+' · '+den.name:den.name}
}))
const selection=computed(()=>({raceId:raceId.value,group:scope.value,groupId:groupId.value}))
const preview=computed(()=>raceId.value && event.value?buildResultFile(data.value,event.value.name,selection.value):null)
const key=(row:ExportSelection)=>JSON.stringify([row.raceId,row.group,row.groupId])
watch(scope,()=>groupId.value=null)
watch(()=>props.raceId,id=>{if(id)raceId.value=id})
watch([history,data,event],async([files,current,meet],_,onCleanup)=>{
  let active=true
  onCleanup(()=>{active=false})
  if(!meet) return
  const unique=new Map(files.map(f=>[key(f),f]))
  const hashes=await Promise.all(Array.from(unique,async([id,record])=>{
    if(!current.races.some(r=>r.id===record.raceId)) return [id,''] as const
    return [id,await fileFingerprint(buildResultFile(current,meet.name,record))] as const
  }))
  if(active) fingerprints.value=Object.fromEntries(hashes)
},{immediate:true})

async function download(spec:ExportSelection, kind:ExportFormat) {
  if(!props.writable || !event.value || busy.value) return
  busy.value=true;error.value='';message.value=''
  try {
    const file=buildResultFile(data.value,event.value.name,spec)
    const fingerprint=await fileFingerprint(file)
    const blob=kind==='csv'?csvResults(file):await (await import('../result-pdf')).pdfResults(file)
    const at=new Date().toISOString()
    const filename=[file.title.event,file.title.race,file.title.group].join(' - ').replace(/[^\p{L}\p{N} ._-]/gu,'').slice(0,150)+' - '+at.replace(/[:.]/g,'-')+'.'+kind
    props.store.commit(events.resultsExported({...spec,id:crypto.randomUUID(),format:kind,filename,at,fingerprint}))
    emit('changed')
    const url=URL.createObjectURL(blob)
    const link=document.createElement('a')
    link.href=url;link.download=filename
    document.body.appendChild(link);link.click();link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
    message.value='Download prepared.'
  } catch(cause) {error.value=cause instanceof Error?cause.message:'The file could not be created. Try exporting again.'}
  finally {busy.value=false}
}
</script>
<template>
  <header class="workspace-title"><p class="muted">Results</p><h1>Export</h1><p>{{ history.length }} {{ history.length===1?'file':'files' }} exported</p></header>
  <section v-if="data.races.length && writable" class="card">
    <h2>Export results</h2>
    <form @submit.prevent="download(selection,format)">
      <div class="field-grid">
        <div><label for="export-race">Race</label><select id="export-race" v-model="raceId" required><option v-for="r in data.races" :value="r.id" :key="r.id">{{ r.name }}</option></select></div>
        <div><label for="export-group">Group</label><select id="export-group" v-model="scope"><option value="overall">All cars</option><option value="den">By den</option><option v-if="event?.kind==='district'" value="pack">By pack</option></select></div>
        <div v-if="scope!=='overall'"><label for="export-division">{{ scope==='den'?'Den':'Pack' }}</label><select id="export-division" v-model="groupId"><option :value="null">{{ scope==='den'?'All dens':'All packs' }}</option><option v-for="o in options" :key="o.id" :value="o.id">{{ o.name }}</option></select></div>
        <div><label for="export-format">Format</label><select id="export-format" v-model="format"><option value="csv">CSV</option><option value="pdf">PDF</option></select></div>
      </div>
      <p v-if="preview?.title.status!=='Final'" class="muted">{{ preview?.title.status }} results</p>
      <button class="primary" type="submit" :disabled="!preview?.divisions.length || busy">{{ busy?'Preparing file…':'Export results' }}</button>
    </form>
  </section>
  <p v-if="!data.races.length" class="card">Add a race in event setup to export results.</p>
  <p v-if="error" class="notice" role="alert">{{ error }}</p><p v-if="message" class="success-note" role="status">{{ message }}</p>
  <section class="card exported-files"><h2>Exported files</h2>
    <div v-if="history.length" class="table-wrap"><table><thead><tr><th>File</th><th>Exported</th><th>Status</th><th v-if="writable"><span class="sr-only">Actions</span></th></tr></thead><tbody><tr v-for="record in history" :key="record.id"><td>{{ record.filename }}</td><td>{{ new Date(record.at).toLocaleString() }}</td><td>{{ !fingerprints[key(record)]?'Checking':fingerprints[key(record)]===record.fingerprint?'Up to date':'Out of date' }}</td><td v-if="writable"><button class="text-button" :disabled="busy" @click="download(record,record.format)">Export again</button></td></tr></tbody></table></div>
    <p v-else class="muted">No files exported.</p>
  </section>
</template>
<style scoped>.exported-files{margin-top:16px}.field-grid > div{min-width:140px}.field-grid select{display:block}</style>

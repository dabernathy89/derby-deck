import { computed, watch, type Ref } from 'vue'
import { events, tables, type DerbyStore } from '@derby-deck/domain'
import { useRows } from './store'

export function useResultReceipts(store:DerbyStore, enabled:Ref<boolean>, localStatus:Ref<string>) {
  const runs=useRows(store,tables.runs.select('id'))
  const acknowledgments=useRows(store,tables.resultReceipts)
  const otherDevices=computed(()=>new Set(acknowledgments.value.filter(row=>row.clientId!==store.clientId).map(row=>row.runId)))
  watch([enabled,runs,acknowledgments,localStatus],()=>{
    if(!enabled.value || !store.syncStatus().isSynced) return
    const known=new Set(acknowledgments.value.filter(row=>row.clientId===store.clientId).map(row=>row.runId))
    const missing=runs.value.filter(id=>!known.has(id)).slice(0,100)
    if (missing.length) store.commit(events.resultsReceived({clientId:store.clientId,runIds:missing}))
  }, {immediate:true,flush:'post'})
  return computed(()=>runs.value.length ? otherDevices.value.size+' of '+runs.value.length+' heat results received on another device' : '')
}

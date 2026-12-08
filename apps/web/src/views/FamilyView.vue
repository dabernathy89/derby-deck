<script setup lang="ts">
import { shallowRef, ref, watch } from 'vue'
import type { FamilyPage } from '@derby-deck/domain'
import { getFamilyPage } from '../publication'
import FamilyResults from '../components/FamilyResults.vue'

const props = defineProps<{storeId:string;raceId:string}>()
const page = shallowRef<FamilyPage>()
const message = ref('')
const loading = ref(true)
let retry = () => {}
watch(() => [props.storeId,props.raceId] as const, ([storeId,raceId],_,onCleanup) => {
  let stopped = false
  let busy = false
  let clock: ReturnType<typeof setTimeout>
  page.value = undefined
  message.value = ''
  loading.value = true
  async function refresh() {
    if (stopped || busy) return
    clearTimeout(clock)
    busy = true
    try {
      const fresh = await getFamilyPage(storeId,raceId)
      if (!stopped) { page.value = fresh; message.value = '' }
    } catch {
      if (!stopped) {
        page.value = undefined
        message.value = navigator.onLine ? 'These results are unavailable.' : 'Reconnect to view the published results.'
      }
    } finally {
      busy = false
      if (!stopped) { loading.value = false; clock = setTimeout(refresh,4000) }
    }
  }
  retry = refresh
  window.addEventListener('online',refresh)
  window.addEventListener('offline',refresh)
  onCleanup(() => {
    stopped = true
    clearTimeout(clock)
    window.removeEventListener('online',refresh)
    window.removeEventListener('offline',refresh)
  })
  void refresh()
}, {immediate:true})
</script>

<template>
  <div class="family-public"><FamilyResults v-if="page" :page="page" />
    <section v-else class="card"><h1>Family results</h1><p role="status">{{ loading ? 'Loading results…' : message }}</p><button v-if="!loading" class="secondary" @click="retry">Retry</button></section>
  </div>
</template>
<style scoped>
.family-public { min-height:100vh; max-width:600px; margin:auto; background:var(--color-surface); }
.family-public .card { border-radius:0; }
</style>

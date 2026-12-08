<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { DisplayRequestError, getScreen, openScreen } from '../displays'
import { readScreenCache, writeScreenCache, type CachedScreen } from '../display-cache'
import CarPhoto from '../components/CarPhoto.vue'

const props = defineProps<{storeId: string}>()
const device = shallowRef<CachedScreen>()
const stale = ref(false)
const invalid = ref(false)
const cacheError = ref(false)
const error = ref('')
const loading = ref(true)
const page = ref(0)
let alive = true
let busy = false
let timer: ReturnType<typeof setTimeout>
let carousel: ReturnType<typeof setInterval>
let contact: number | null = null
const frame = computed(() => device.value?.frame)
const standings = computed(() => device.value?.assignment?.content === 'standings')
const chunkSize = computed(() => standings.value ? 6 : 4)
const pageCount = computed(() => Math.max(1,Math.ceil((frame.value?.rows.length ?? 0) / chunkSize.value)))
const visible = computed(() => frame.value?.rows.slice(page.value * chunkSize.value, (page.value + 1) * chunkSize.value) ?? [])
const staleTime = computed(() => {
  const time = device.value?.updatedAt ?? contact
  return time ? 'Not updated since ' + new Date(time).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}) : 'Display offline'
})
watch([() => device.value?.assignment?.raceId, () => device.value?.assignment?.content, () => device.value?.assignment?.denId], () => { page.value = 0 })
watch(pageCount, count => { if (page.value >= count) page.value = 0 })
async function remember(screen: CachedScreen) {
  if (!alive) return
  device.value = screen
  try { await writeScreenCache(props.storeId, screen); cacheError.value = false }
  catch { cacheError.value = true }
}
async function refresh() {
  if (!alive || busy || invalid.value) return
  clearTimeout(timer)
  busy = true
  try {
    if (!device.value) {
      const seat = await openScreen(props.storeId)
      await remember({token:seat.token,code:seat.code,name:null,assignment:null,frame:null,version:'',updatedAt:null})
    }
    const current = device.value
    if (!current || !alive) return
    const result = await getScreen(props.storeId,current.token,current.version || undefined)
    if (!alive) return
    if (result.version !== current.version || result.name !== current.name || result.code !== current.code) {
      await remember({
        token:current.token,code:result.code,name:result.name,assignment:result.assignment,version:result.version,
        updatedAt:result.updatedAt,frame:result.frame === undefined ? current.frame : result.frame,
      })
    }
    contact = Date.now()
    stale.value = false
    error.value = ''
  } catch (cause) {
    stale.value = true
    if (cause instanceof DisplayRequestError && cause.status === 401 && device.value) {
      invalid.value = true
      error.value = 'This display code has expired. Get a new code to pair it.'
    } else error.value = 'Reconnect the display to receive updates.'
  } finally {
    busy = false
    loading.value = false
    if (alive && !invalid.value) timer = setTimeout(refresh,3000)
  }
}
async function start() {
  try { device.value = await readScreenCache(props.storeId) } catch { cacheError.value = true }
  if (!alive) return
  if (device.value?.frame) stale.value = true
  await refresh()
}
function newCode() {
  if (busy) return
  invalid.value = false
  device.value = undefined
  void refresh()
}
function offline() { stale.value = true }
onMounted(() => {
  void start()
  window.addEventListener('offline',offline)
  window.addEventListener('online',refresh)
  carousel = setInterval(() => { page.value = (page.value + 1) % pageCount.value },10000)
})
onScopeDispose(() => {
  alive = false
  clearTimeout(timer); clearInterval(carousel)
  window.removeEventListener('offline',offline)
  window.removeEventListener('online',refresh)
})
</script>

<template>
  <div class="tv-screen">
    <div v-if="invalid || !device?.name" class="tv-pair">
      <h1>Derby Deck</h1>
      <template v-if="device?.code && !invalid"><p>Add this display with the code</p><strong class="pair-code" data-testid="pair-code">{{ device.code.replace(/\s/g,'').replace(/^(.{3})(.+)$/,'$1 $2') }}</strong></template>
      <p v-else-if="loading" role="status">Opening display…</p>
      <template v-if="error"><p role="status">{{ error }}</p><button v-if="invalid" class="secondary" @click="newCode">Get new code</button><button v-else class="secondary" @click="refresh">Retry</button></template>
    </div>
    <template v-else>
      <template v-if="frame && device.assignment">
        <header class="tv-heading">
          <strong>{{ frame.raceName }}</strong>
          <span v-if="standings">{{ frame.group || (frame.state === 'finished' ? 'All ' + frame.totalHeats + ' heats run' : frame.finishedHeats + ' of ' + frame.totalHeats + ' heats') }}</span>
          <span v-else-if="frame.heatNumber">Heat {{ frame.heatNumber }} of {{ frame.totalHeats }}</span>
          <h1>{{ standings ? 'Standings' : 'On deck' }}</h1>
        </header>
        <div v-if="visible.length && !standings" class="tv-deck">
          <article v-for="row in visible" :key="row.lane!" class="tv-lane">
            <span class="tv-lane-number"><span class="sr-only">Lane </span>{{ row.lane }}</span>
            <CarPhoto :photo="row.photo" :name="row.car" /><strong class="tv-car-number">#{{ row.number }}</strong>
            <div><b>{{ row.racer }}</b><p>{{ [row.den,row.car].filter(Boolean).join(' · ') }}</p></div>
          </article>
        </div>
        <ol v-else-if="visible.length" class="tv-rankings">
          <li v-for="row in visible" :key="row.number"><strong class="tv-place">{{ row.place }}</strong><CarPhoto :name="row.car" :photo="row.photo" />
            <span class="tv-stand-number">#{{ row.number }}</span><div><b>{{ row.racer }}</b><small>{{ frame.group ? row.car : row.den }}</small></div>
            <span v-if="row.tie" class="tv-tie">Tie</span><strong class="tv-score">{{ row.score }}</strong></li>
        </ol>
        <p v-else class="tv-empty">{{ frame.state === 'finished' && !standings ? 'All ' + frame.totalHeats + ' heats have run' : standings ? 'No results recorded for this group' : frame.state === 'racing' ? 'No heat on deck · Final heat racing' : 'No heat on deck · Between heats' }}</p>
      </template>
      <div v-else class="tv-empty"><h1>{{ device.assignment ? 'Waiting for race information' : 'Waiting for assignment' }}</h1></div>
    </template>
    <footer><p v-if="stale" class="tv-stale" role="status">{{ staleTime }}</p><p v-else-if="cacheError" class="tv-stale">This browser could not save the display for offline reopening.</p>
      <small v-if="pageCount > 1">{{ page + 1 }} / {{ pageCount }}</small><strong v-if="device?.name" data-testid="display-name">{{ device.name }}</strong>
    </footer>
  </div>
</template>

<style scoped>
.tv-screen { min-height: 100dvh; background: var(--color-tv-bg); color: var(--color-tv-text); display: flex; flex-direction: column; }
.tv-pair { flex: 1; display: grid; align-content: center; justify-items: center; text-align: center; gap: 2vh; padding: 4vh 3vw; }
.tv-pair h1 { font-size: clamp(28px,3vw,56px); }
.tv-pair p,.tv-empty { font-size: clamp(22px,3vw,60px); }
.pair-code,.tv-lane-number,.tv-car-number,.tv-place,.tv-score,.tv-stand-number { font-family: 'Atkinson Hyperlegible Mono',monospace; font-variant-numeric: tabular-nums; }
.pair-code { padding: 0 4vw; border-radius: 12px; background: var(--color-tv-surface); font-size: clamp(40px,8vw,160px); color: var(--color-tv-accent); letter-spacing:.045em; }
.tv-heading { display:flex; align-items:center; gap:clamp(10px,1.5vw,28px); min-height:11.85vh; padding:8px 2.92vw; background:var(--color-tv-surface); }
.tv-heading strong { font-size:clamp(28px,2.92vw,60px); }
.tv-heading h1 { margin-left:auto; font-size:clamp(26px,2.3vw,48px); letter-spacing:0; }
.tv-heading span { color:var(--color-tv-muted); font-size:clamp(18px,1.9vw,40px); }
.tv-deck,.tv-rankings { padding:3.7vh 2.92vw; flex:1; display:grid; align-content:start; margin:0; gap:clamp(8px,2.22vh,24px); }
.tv-lane { display:grid; grid-template-columns:clamp(28px,3.125vw,60px) clamp(56px,7.82vw,150px) minmax(3ch,5.6ch) minmax(0,1fr); gap:clamp(12px,1.67vw,32px); align-items:center; min-height:17.2vh; padding:1.6vh 1.46vw; background:var(--color-tv-surface); border-radius:12px; font-size:clamp(32px,3.75vw,76px); }
.tv-lane-number,.tv-car-number { line-height:1.1; }
.tv-car-number { color:var(--color-tv-accent); }
.tv-lane p { color:var(--color-tv-muted); font-size:clamp(16px,1.9vw,40px); }
.tv-lane b,.tv-rankings b { display:block; font-size:clamp(20px,2.5vw,50px); line-height:1.1; overflow-wrap:anywhere; }
.tv-lane :deep(.car-photo) { --car-photo-width:clamp(56px,min(7.82vw,13.89vh),150px); aspect-ratio:1; }
.tv-screen :deep(.photo-missing) { text-align:center; font-size:clamp(14px,1.25vw,24px); background:#26464c; color:var(--color-tv-muted); }
.tv-rankings { list-style:none; }
.tv-rankings li { display:flex; align-items:center; gap:clamp(8px,1.75vw,34px); min-height:10.55vh; padding:1vh 1.46vw; background:var(--color-tv-surface); border-radius:8px; }
.tv-rankings :deep(.car-photo) { --car-photo-width:clamp(42px,min(4.7vw,8.3vh),90px); aspect-ratio:1; }
.tv-place,.tv-stand-number,.tv-score { font-size:clamp(20px,2.5vw,52px); }
.tv-place { min-width:3ch; color:var(--color-tv-accent); }
.tv-score { margin-left:auto; white-space:nowrap; }
.tv-rankings small,.tv-tie { display:block; color:var(--color-tv-muted); font-size:clamp(14px,1.6vw,32px); }
.tv-empty { flex:1; display:grid; place-items:center; text-align:center; }
.tv-empty h1 { font-size:clamp(32px,4.4vw,84px); }
footer { display:flex; gap:1em; align-items:center; justify-content:flex-end; flex-wrap:wrap; min-height:7.4vh; padding:8px 2.92vw; background:var(--color-tv-surface); color:var(--color-tv-muted); font-size:clamp(18px,1.66vw,36px); }
.tv-stale { margin-right:auto; color:var(--color-tv-warn); }
@media(max-width:700px) {
  .tv-lane { grid-template-columns:auto auto minmax(0,1fr); min-height:auto; }
  .tv-lane div { grid-column:2 / span 2; }
  .tv-rankings li,.tv-heading { flex-wrap:wrap; }
  .tv-rankings b { font-size:18px; }
}
</style>

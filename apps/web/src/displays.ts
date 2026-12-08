import { onScopeDispose, ref, watch, type Ref } from 'vue'
import type { DerbyStore, DisplayAssignment, DisplayFrame, DisplayInfo, ScreenState } from '@derby-deck/domain'

export class DisplayRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function call<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  const timeout = AbortSignal.timeout(10_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  try { response = await fetch(path, {cache:'no-store', ...options, signal}) }
  catch { throw new DisplayRequestError(0, 'Connect to update the display.') }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    const body = await response.json().catch(() => null)
    const message = body?.error || (response.status === 401 || response.redirected ? 'Sign in to update displays.' : 'Could not update the display. Try again.')
    throw new DisplayRequestError(response.status, message)
  }
  return response.json() as Promise<T>
}
const controls = (storeId:string) => '/api/events/' + encodeURIComponent(storeId) + '/displays'
const screens = (storeId:string) => '/api/screen/' + encodeURIComponent(storeId)
const encode = (method: string, payload: unknown): RequestInit => ({
  method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
})
export const listDisplays = (storeId:string) => call<{displays:DisplayInfo[];screenUrl:string}>(controls(storeId))
export const pairDisplay = (storeId:string, code:string, name:string) =>
  call<DisplayInfo>(controls(storeId) + '/pair', encode('POST',{code,name}))
export const assignDisplay = (storeId:string, display:DisplayInfo, assignment:DisplayAssignment) =>
  call<DisplayInfo>(controls(storeId) + '/' + display.id + '/assignment', encode('PUT',{version:display.assignmentVersion,assignment}))
export const openScreen = (storeId:string) => call<{token:string;code:string}>(screens(storeId) + '/open', {method:'POST'})
export const getScreen = (storeId:string, token:string, since?:string) => call<ScreenState>(
  screens(storeId) + '/state' + (since ? '?since=' + encodeURIComponent(since) : ''), {headers:{Authorization:'Bearer ' + token}})

export function useDisplayPresenter(store:DerbyStore, enabled:Ref<boolean>, revision:Ref<number|null>,
  frameFor:(assignment:DisplayAssignment)=>DisplayFrame|null) {
  const error = ref('')
  const abort = new AbortController()
  let busy = false
  async function present() {
    if (busy || !enabled.value || abort.signal.aborted || !navigator.onLine) return
    busy = true
    try {
      const { displays } = await listDisplays(store.storeId)
      let problem = ''
      for (const display of displays) {
        const current = revision.value
        if (abort.signal.aborted || !enabled.value || current === null) return
        if (!display.assignment || display.revision >= current) continue
        try {
          const frame = frameFor(display.assignment)
          if (!frame) continue
          const request = encode('PUT',{version:display.assignmentVersion, revision:current, frame})
          await call(controls(store.storeId) + '/' + display.id + '/snapshot', {...request,signal:abort.signal})
        } catch (cause) {
          problem = cause instanceof Error ? cause.message : 'Reconnect to update displays.'
        }
      }
      error.value = problem
    } catch (cause) {
      if (!abort.signal.aborted) error.value = cause instanceof Error ? cause.message : 'Reconnect to update displays.'
    } finally { busy = false }
  }
  // Assignments may change on another laptop while this station stays on the race screen.
  const poll = window.setInterval(() => { void present() }, 2000)
  watch([enabled,revision], () => { void present() }, { immediate:true,flush:'post' })
  onScopeDispose(() => { clearInterval(poll); abort.abort() })
  return {error}
}

import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { displayTooLarge, outputByteLimit } from '@derby-deck/domain'
import type { DerbyStore, DisplayAssignment, DisplayFrame, DisplayInfo, ScreenState } from '@derby-deck/domain'

export class DisplayRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function outputRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  const timeout = AbortSignal.timeout(10_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  try { response = await fetch(path, {cache:'no-store', ...options, signal}) }
  catch { throw new DisplayRequestError(0, 'Could not reach Derby Deck. Reconnect and try again.') }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    const body = await response.json().catch(() => null)
    const message = body?.error || (response.status === 401 || response.redirected ? 'Sign in to continue.' : 'The request could not be completed. Try again.')
    throw new DisplayRequestError(response.status, message)
  }
  return response.json() as Promise<T>
}
const controls = (storeId:string) => '/api/events/' + encodeURIComponent(storeId) + '/displays'
const screens = (storeId:string) => '/api/screen/' + encodeURIComponent(storeId)
export function outputBody(method:string, payload:unknown, limitMessage?:string): RequestInit {
  const body = JSON.stringify(payload)
  if (limitMessage && body.length > outputByteLimit / 3 && new Blob([body]).size > outputByteLimit) {
    throw new DisplayRequestError(413,limitMessage)
  }
  return {method, headers:{'Content-Type':'application/json'}, body}
}
export const listDisplays = (storeId:string) => outputRequest<{displays:DisplayInfo[];screenUrl:string}>(controls(storeId))
export const pairDisplay = (storeId:string, code:string, name:string) =>
  outputRequest<DisplayInfo>(controls(storeId) + '/pair', outputBody('POST',{code,name}))
export const assignDisplay = (storeId:string, display:DisplayInfo, assignment:DisplayAssignment) =>
  outputRequest<DisplayInfo>(controls(storeId) + '/' + display.id + '/assignment', outputBody('PUT',{version:display.assignmentVersion,assignment}))
export const openScreen = (storeId:string) => outputRequest<{token:string;code:string}>(screens(storeId) + '/open', {method:'POST'})
export const getScreen = (storeId:string, token:string, since?:string) => outputRequest<ScreenState>(
  screens(storeId) + '/state' + (since ? '?since=' + encodeURIComponent(since) : ''), {headers:{Authorization:'Bearer ' + token}})

export function useDisplayPresenter(store:DerbyStore, enabled:Ref<boolean>, revision:Ref<number|null>,
  frameFor:(assignment:DisplayAssignment)=>DisplayFrame|null) {
  const error = ref('')
  const abort = new AbortController()
  const rejected = new Map<string,{version:number;revision:number;message:string}>()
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
        const previous = rejected.get(display.id)
        if (previous?.version === display.assignmentVersion && previous.revision === current) { problem = previous.message; continue }
        try {
          const frame = frameFor(display.assignment)
          if (!frame) continue
          const request = outputBody('PUT',{version:display.assignmentVersion, revision:current, frame},displayTooLarge)
          await outputRequest(controls(store.storeId) + '/' + display.id + '/snapshot', {...request,signal:abort.signal})
        } catch (cause) {
          problem = display.name + ' · ' + (cause instanceof Error ? cause.message : 'Reconnect to update displays.')
          if (cause instanceof DisplayRequestError && cause.status === 413) {
            rejected.set(display.id,{version:display.assignmentVersion,revision:current,message:problem})
          }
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

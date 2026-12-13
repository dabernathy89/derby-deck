import { onScopeDispose, readonly, ref } from 'vue'
import { cachedGrant, saveGrant, validGrant, type Grant } from './permissions'

export function useSession(id?: string) {
  const grant = ref<Grant | null>(null)
  const state = ref<'checking' | 'authorized' | 'offline' | 'expired' | 'denied' | 'storage-error'>('checking')
  let disposed = false
  let checking = false

  async function refresh() {
    if (checking || disposed) return
    checking = true
    try {
      const endpoint = id ? '/api/session?storeId=' + encodeURIComponent(id) : '/api/session'
      const response = await fetch(endpoint, {
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      })
      if (disposed) return
      if (response.type === 'opaqueredirect' || response.status === 401 || response.redirected) {
        state.value = 'expired'
        return
      }
      if (response.status === 403) {
        const previous = grant.value
        grant.value = null
        if (previous) await saveGrant({ namespace: previous.namespace, role: null }, id)
        state.value = 'denied'
        return
      }
      if (!response.ok) throw new Error('Session unavailable')
      const next = await response.json() as Grant
      if (disposed) return
      if (!validGrant(next)) throw new Error('Invalid session')
      // Privileges become available to the interface after the durable write completes.
      // An explicit denial takes effect immediately, including when a metadata write fails.
      if (!next.role || (grant.value && next.namespace !== grant.value.namespace)) grant.value = null
      try {
        await saveGrant(next, id)
      } catch {
        state.value = 'storage-error'
        return
      }
      if (disposed) return
      grant.value = next
      state.value = next.role !== null || !id ? 'authorized' : 'denied'
    } catch {
      if (!disposed) state.value = 'offline'
    } finally {
      checking = false
    }
  }

  const initialized = cachedGrant(id).then(cached => {
    if (!disposed) grant.value = cached
  }).catch(() => { state.value = 'storage-error' })
  const check = () => { void initialized.then(refresh) }
  check()
  const timer = window.setInterval(check, 30_000)
  window.addEventListener('online', check)
  window.addEventListener('focus', check)
  onScopeDispose(() => {
    disposed = true
    clearInterval(timer)
    window.removeEventListener('online', check)
    window.removeEventListener('focus', check)
  })
  return { grant: readonly(grant), state: readonly(state) }
}

export const newEvent = ref<{ id: string; name: string; kind: 'pack' | 'district' | 'rehearsal' } | null>(null)

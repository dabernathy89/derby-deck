import { ref } from 'vue'

export const shellReady = ref(false)
export const shellProblem = ref(false)
export const storageAvailable = ref<boolean | null>(null)

export async function checkStorage() {
  try {
    await navigator.storage.getDirectory()
    storageAvailable.value = true
  } catch {
    storageAvailable.value = false
    return
  }

  // Eviction protection is optional. A declined request does not prevent local saves.
  try {
    const storage = navigator.storage
    const protectedStorage = await storage.persisted() || await storage.persist()
    console.debug('Browser storage persistence granted:', protectedStorage)
  } catch {
    console.debug('Browser storage persistence could not be requested.')
  }
}

export async function prepareShell() {
  void checkStorage()
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) {
    shellProblem.value = true
    return
  }
  try {
    const registration = await navigator.serviceWorker.register('/sw.js')
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      shellReady.value = !!navigator.serviceWorker.controller
    })
    await navigator.serviceWorker.ready
    shellReady.value = !!registration.active && !!navigator.serviceWorker.controller
  } catch {
    shellProblem.value = true
  }
}

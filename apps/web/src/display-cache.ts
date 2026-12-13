import type { DisplayAssignment, DisplayFrame } from '@derby-deck/domain'

export interface CachedScreen {
  token: string
  code: string | null
  name: string | null
  assignment: DisplayAssignment | null
  frame: DisplayFrame | null
  version: string
  updatedAt: number | null
}

async function database() {
  return new Promise<IDBDatabase>((resolve,reject) => {
    const request = indexedDB.open('derby-deck-display',1)
    request.onupgradeneeded = () => { request.result.createObjectStore('screens') }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function readScreenCache(storeId: string) {
  const db = await database()
  try {
    return await new Promise<CachedScreen | undefined>((resolve,reject) => {
      const request = db.transaction('screens').objectStore('screens').get(storeId)
      request.onsuccess = () => resolve(request.result as CachedScreen | undefined)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}
export async function writeScreenCache(storeId: string, screen: CachedScreen) {
  const db = await database()
  try {
    await new Promise<void>((resolve,reject) => {
      const transaction = db.transaction('screens','readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
      transaction.objectStore('screens').put(screen,storeId)
    })
  } finally { db.close() }
}

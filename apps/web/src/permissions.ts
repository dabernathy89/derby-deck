export type Grant = { operator?: string; namespace: string; role: 'operator' | 'viewer' | null }
export type Bookmark = { id: string; name: string }

export const validId = /^[a-f0-9]{32}_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const namespacePattern = /^[a-f0-9]{32}$/
const deviceFile = 'device.json'
const eventFile = (id: string) => 'name-' + id
const grantFile = (id: string, namespace: string) => `grant-${namespace}-${id}`

// These files hold device authorization and event bookmarks only. LiveStore owns all race data.
async function directory() {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('derby-deck-device', { create: true })
}
async function read<T>(file: string): Promise<T | null> {
  try {
    const entry = await (await directory()).getFileHandle(file)
    const contents = await (await entry.getFile()).text()
    return contents ? JSON.parse(contents) as T : null
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null
    throw error
  }
}
async function write(file: string, data: unknown) {
  await navigator.locks.request('derby-deck:file:' + file, async () => {
    const entry = await (await directory()).getFileHandle(file, { create: true })
    const previous = await entry.getFile()
    const encoded = JSON.stringify(data)
    if (await previous.text() === encoded) return
    const stream = await entry.createWritable()
    await stream.write(encoded)
    await stream.close()
  })
}
export function validGrant(value: Grant) {
  return namespacePattern.test(value.namespace) && [null, 'viewer', 'operator'].includes(value.role)
}
export async function cachedGrant(id?: string): Promise<Grant | null> {
  const device = await read<Grant>(deviceFile)
  if (!device || !validGrant(device)) return null
  if (!id) return device
  if (!validId.test(id)) return null
  const grant = await read<Grant>(grantFile(id, device.namespace))
  if (grant && validGrant(grant)) return grant
  return device.role === 'operator' && id.startsWith(device.namespace + '_') ? device : null
}
export async function saveGrant(grant: Grant, id?: string) {
  if (!validGrant(grant)) throw new Error('Invalid session.')
  if (!id) return write(deviceFile, grant)
  if (!validId.test(id)) return
  const device = await read<Grant>(deviceFile)
  if (device?.namespace !== grant.namespace) {
    await write(deviceFile, { namespace: grant.namespace, role: null })
  }
  await write(grantFile(id, grant.namespace), grant)
}
export async function rememberName(id: string, name: string) {
  if (validId.test(id)) await write(eventFile(id), name)
}
export async function bookmarks(namespace: string): Promise<Bookmark[]> {
  const list: Bookmark[] = []
  for await (const key of (await directory()).keys()) {
    if (!key.startsWith('name-')) continue
    const id = key.slice(5)
    const grant = await cachedGrant(id)
    if (grant?.namespace !== namespace || !grant.role) continue
    const name = await read<string>(key)
    if (name) list.push({ id, name })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name))
}

import { CfDeclare, type CfTypes } from '@livestore/sync-cf/cf-worker'
import { decodeDisplayAssignment, decodeDisplayFrame, decodePublication, makeFamilyPage, outputByteLimit, displayTooLarge, publicationTooLarge } from '@derby-deck/domain'
import { storeIdPattern, type Identity } from './auth'
import { resolveRole } from './volunteers'
import type { Env } from './handler'

function json(value: unknown, status = 200) {
  return new CfDeclare.Response(JSON.stringify(value), {status,headers:{
    'Content-Type':'application/json', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
  }})
}
const failure = (error:string, status:number) => json({error},status)
type Reply<T> = {ok:true;value:T} | {ok:false;status:number;error:string}
function result<T>(reply: Reply<T>) { return reply.ok ? json(reply.value) : failure(reply.error,reply.status) }
const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

class OutputBodyError extends Error {
  constructor(readonly status:number,message:string) { super(message) }
}
function invalidOutput(cause:unknown,message:string) {
  return cause instanceof OutputBodyError ? failure(cause.message,cause.status) : failure(message,400)
}
async function body(request: CfTypes.Request, limit: number, sizeMessage = 'The submitted fields are too large. Shorten them and try again.'): Promise<Record<string,unknown>> {
  if (Number(request.headers.get('Content-Length')) > limit) throw new OutputBodyError(413,sizeMessage)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') throw new OutputBodyError(415,'Send the request as JSON.')
  const reader = request.body?.getReader()
  if (!reader) throw new Error('Missing body')
  let size = 0
  let value = ''
  const decoder = new TextDecoder()
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > limit) { await reader.cancel(); throw new OutputBodyError(413,sizeMessage) }
      value += decoder.decode(chunk.value,{stream:true})
    }
    const object: unknown = JSON.parse(value + decoder.decode())
    if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error('Enter valid fields.')
    return object as Record<string,unknown>
  } finally { reader.releaseLock() }
}

export function publicAsset(path: string) {
  return /^\/(?:assets|fonts)\/[\w./-]+$/.test(path) ||
    /^\/(?:index\.html|sw\.js|workbox-[\w-]+\.js|manifest\.webmanifest|third-party-licenses\.md|icon-(?:192|512)\.png)$/.test(path)
}

export async function screenApi(request: CfTypes.Request, env: Env, url: URL) {
  const [, , , storeId, action, extra] = url.pathname.split('/')
  if (!storeIdPattern.test(storeId ?? '') || extra !== undefined) return failure('Invalid display link.',404)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return failure('Access denied.',403)
  const event = env.EVENT_OUTPUTS.getByName(storeId!)
  if (action === 'open' && request.method === 'POST') return result(await event.openScreen())
  if (action === 'state' && request.method === 'GET') {
    const token = /^Bearer ([0-9a-f-]{72})$/.exec(request.headers.get('Authorization') ?? '')?.[1]
    if (!token) return failure('Open a new code on this display.',401)
    return result(await event.screenState(token,url.searchParams.get('since')))
  }
  return failure('Unknown display request.',404)
}

function raceIdFromPath(segment:string | undefined) {
  if (!segment || segment.length > 1800) return null
  try {
    const id = decodeURIComponent(segment)
    return id.length <= 256 && id.trim() && !/[\u0000-\u001f]/.test(id) ? id : null
  } catch { return null }
}

export async function familyApi(request:CfTypes.Request, env:Env, url:URL) {
  const [, , , storeId, segment, extra] = url.pathname.split('/')
  const raceId = raceIdFromPath(segment)
  if (request.method !== 'GET' || !storeIdPattern.test(storeId ?? '') || !raceId || extra !== undefined) return failure('Unknown family results page.',404)
  return result(await env.EVENT_OUTPUTS.getByName(storeId!).familyPage(raceId))
}

export async function publicationAdmin(request:CfTypes.Request, env:Env, url:URL, session:Identity) {
  const [, , , storeId, , segment, extra] = url.pathname.split('/')
  const raceId = raceIdFromPath(segment)
  if (!raceId || !storeIdPattern.test(storeId ?? '') || extra !== undefined) return failure('Unknown race publication.',404)
  const role = await resolveRole(session,storeId!,env)
  if (!role || (request.method !== 'GET' && role !== 'operator')) return failure('Operator access is required to publish results.',403)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return failure('Access denied.',403)
  const event = env.EVENT_OUTPUTS.getByName(storeId!)
  const base = env.PUBLIC_HOSTNAME ? 'https://' + env.PUBLIC_HOSTNAME : url.origin
  const familyUrl = base + '/family/' + storeId + '/' + encodeURIComponent(raceId)
  try {
    let reply
    if (request.method === 'GET') reply = await event.publicationStatus(raceId)
    else if (request.method === 'PUT') {
      const input = decodePublication(await body(request,outputByteLimit,publicationTooLarge))
      const {fields} = input
      if (!(fields.place || fields.number || fields.photo || fields.name !== 'none' || fields.den || fields.score)) {
        return failure('Choose at least one field to show families.',400)
      }
      const snapshot = makeFamilyPage(input.eventName,input.raceName,fields,input.entries)
      reply = await event.publish(raceId,input.version,input.sourceRevision,snapshot)
    } else if (request.method === 'DELETE') {
      const {version} = await body(request,1024)
      if (!integer(version)) return failure('Review the current publication before withdrawing.',400)
      reply = await event.withdraw(raceId,version)
    } else return failure('Method not allowed.',405)
    return reply.ok ? json({...reply.value,url:familyUrl}) : result(reply)
  } catch (cause) {
    return invalidOutput(cause,'The family results could not be saved. Review the selected fields and try again.')
  }
}

export async function displayAdmin(request: CfTypes.Request, env: Env, url: URL, session: Identity) {
  const [, , , storeId, kind, id, action, extra] = url.pathname.split('/')
  if (kind !== 'displays' || extra !== undefined || !storeIdPattern.test(storeId ?? '')) return failure('Unknown event request.',404)
  const role = await resolveRole(session,storeId!,env)
  if (!role || (request.method !== 'GET' && role !== 'operator')) return failure('Operator access is required to change displays.',403)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return failure('Access denied.',403)
  const event = env.EVENT_OUTPUTS.getByName(storeId!)
  if (!id && request.method === 'GET') {
    const reply = await event.listDisplays()
    const base = env.PUBLIC_HOSTNAME ? 'https://' + env.PUBLIC_HOSTNAME : url.origin
    return json({displays:reply.value, screenUrl:base + '/display/' + storeId})
  }
  try {
    if (id === 'pair' && action === undefined && request.method === 'POST') {
      const {code,name} = await body(request,2000)
      if (typeof code !== 'string' || typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
        return failure('Enter the display code and a name of up to 120 characters.',400)
      }
      const compact = code.replace(/\s+/g,'').toUpperCase()
      if (!/^[2-9A-HJ-NP-Z]{6}$/.test(compact)) return failure('Enter the six characters shown on the display.',400)
      return result(await event.pairDisplay(compact,name.trim()))
    }
    if (request.method !== 'PUT' || !id || !uuid.test(id)) return failure('Unknown display request.',404)
    if (action === 'assignment') {
      const {version,assignment} = await body(request,4096)
      if (!integer(version)) return failure('Review the display assignment before saving.',400)
      return result(await event.assignDisplay(id,version,decodeDisplayAssignment(assignment)))
    }
    if (action === 'snapshot') {
      const {version,revision,frame} = await body(request,outputByteLimit,displayTooLarge)
      if (!integer(version) || !integer(revision)) return failure('Invalid display version.',400)
      return result(await event.saveFrame(id,version,revision,decodeDisplayFrame(frame)))
    }
  } catch (cause) {
    return invalidOutput(cause,'The display fields could not be saved. Review the assignment and try again.')
  }
  return failure('Unknown display request.',404)
}

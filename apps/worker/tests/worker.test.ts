import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { generateKeyPair, SignJWT, exportJWK, type JWK } from 'jose'
import { fetch as fetchWorker, type Miniflare } from 'miniflare'
import { identify } from '../src/auth'
// @ts-expect-error Shared JavaScript harness also runs directly under Node.
import { createRuntime } from '../local-runtime.mjs'

const issuer = 'https://derby-test.cloudflareaccess.com'
const audience = 'derby-deck-rehearsal'
const operator = 'operator@derby.test'
const viewer = 'viewer@derby.test'
const volunteer = 'volunteer@derby.test'
let privateKey: CryptoKey
let publicKey: JWK
let app: Miniflare
let storeId: string
async function assertion(email: string, aud = audience, expires = Math.floor(Date.now() / 1000) + 60) {
  return new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(email).setIssuer(issuer).setAudience(aud).setExpirationTime(expires).sign(privateKey)
}
async function connect(id: string, token: string) {
  return fetchWorker(new URL(`/api/sync?storeId=${id}&transport=ws`, await app.ready), {
    headers: { Upgrade: 'websocket', 'Cf-Access-Jwt-Assertion': token },
  })
}

describe('Cloudflare Access and the synchronization Worker', () => {
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256')
    privateKey = pair.privateKey
    publicKey = { ...await exportJWK(pair.publicKey), kid: 'test-key', alg: 'RS256' }
    const { namespace } = await identify(operator, Date.now() / 1000 + 60)
    storeId = `${namespace}_${crypto.randomUUID()}`
    app = await createRuntime('index.ts', {
      port: 0, bindings: {
        ACCESS_ISSUER: issuer, ACCESS_AUD: audience, CREATORS: [operator], EVENT_GRANTS: { [storeId]: { [viewer]: 'viewer' } },
        PUBLIC_HOSTNAME:'screens.derby.test',
      },
      outboundService: (request: Request) => request.url === `${issuer}/cdn-cgi/access/certs`
        ? Response.json({keys:[publicKey]}) : new Response(null, { status: 404 }),
    })
    await app.ready
  })
  afterAll(async () => { await app?.dispose() })

  it('requires a valid application assertion on the shell and private API', async () => {
    expect((await app.dispatchFetch('http://localhost/')).status).toBe(401)
    for (const jwt of [await assertion(operator, 'different-application'), await assertion(operator, audience, 1)]) {
      expect((await connect(storeId, jwt)).status).toBe(401)
    }
    const response = await app.dispatchFetch(`http://localhost/api/session?storeId=${storeId}`, {
      headers: { 'Cf-Access-Jwt-Assertion': await assertion(viewer) },
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ role: 'viewer' })
  })
  it('pairs a screen and serves only its assigned public projection across eviction', async () => {
    const display = 'https://screens.derby.test/api/screen/' + storeId
    const controls = 'https://private.derby.test/api/events/' + storeId + '/displays'
    const jwt = await assertion(operator)
    const observer = await assertion(viewer)
    const send = (url:string, method:string, data:unknown, token = jwt) => app.dispatchFetch(url,{
      method, headers:{'Content-Type':'application/json','Cf-Access-Jwt-Assertion':token},body:JSON.stringify(data),
    })
    const opened = await (await app.dispatchFetch(display + '/open',{method:'POST'})).json() as {code:string;token:string}
    const second = await (await app.dispatchFetch(display + '/open',{method:'POST'})).json() as {code:string;token:string}
    expect(opened.code).toHaveLength(6)
    expect(second.code).not.toBe(opened.code)
    const state = (token:string, suffix = '') => app.dispatchFetch(display + '/state' + suffix, {headers:{Authorization:'Bearer ' + token}})
    expect(await (await state(second.token)).json()).toMatchObject({name:null,assignment:null,frame:null})
    expect((await app.dispatchFetch('https://screens.derby.test/api/session')).status).toBe(404)
    expect((await app.dispatchFetch(controls)).status).toBe(401)
    expect((await send(controls + '/pair','POST',{code:opened.code,name:'Hall'},observer)).status).toBe(403)
    const paired = await (await send(controls + '/pair','POST',{code:opened.code,name:'Hall'})).json() as {id:string}
    const assignment = {raceId:'main',content:'on-deck',denId:null}
    const set = await send(controls + '/' + paired.id + '/assignment','PUT',{version:0,assignment})
    expect(set.status).toBe(200)
    const frame = {raceName:'Main',group:'',heatNumber:2,finishedHeats:0,totalHeats:6,state:'racing',
      rows:[{number:11,racer:'Avery',car:'Blue',den:'Wolves',photo:null,lane:1,place:null,score:null,tie:false}]}
    const snapshot = controls + '/' + paired.id + '/snapshot'
    const tooManyPhotos = await send(snapshot,'PUT',{version:1,revision:15,frame:'a'.repeat(16 * 1024 * 1024)})
    expect(tooManyPhotos.status).toBe(413)
    expect(await tooManyPhotos.text()).toContain('standings for one den')
    expect((await send(snapshot,'PUT',{version:1,revision:15,frame:{...frame,rows:[{...frame.rows[0],weightOz:4.95}]}})).status).toBe(400)
    expect((await send(snapshot,'PUT',{version:1,revision:15,frame})).status).toBe(200)
    expect((await send(snapshot,'PUT',{version:1,revision:12,frame:{...frame,raceName:'Previous'}})).status).toBe(200)
    await app.unsafeEvictDurableObject('derby-deck-local','EventOutputs',{name:storeId})
    const first = await (await state(opened.token)).json() as {name:string;version:string;frame:typeof frame}
    expect(first).toMatchObject({name:'Hall',assignment,frame})
    expect(await (await state(opened.token,'?since=' + first.version)).json()).not.toHaveProperty('frame')
    expect(await (await state(second.token)).json()).toMatchObject({name:null,frame:null})
    const changed = await send(controls + '/' + paired.id + '/assignment','PUT',{version:1,assignment:{...assignment,raceId:'outlaw'}})
    expect(changed.status).toBe(200)
    expect((await send(snapshot,'PUT',{version:1,revision:20,frame})).status).toBe(409)
    expect(await (await state(opened.token)).json()).toMatchObject({assignment:{raceId:'outlaw'},frame:null})
  })
  it('publishes only permitted family fields and withdraws the snapshot across an object restart', async () => {
    const control = 'https://private.derby.test/api/events/' + storeId + '/publications/main'
    const publicUrl = 'https://screens.derby.test/api/family/' + storeId + '/main'
    const jwt = await assertion(operator)
    const auth = {'Cf-Access-Jwt-Assertion':jwt,'Content-Type':'application/json'}
    const publish = (input:unknown, token = jwt) => app.dispatchFetch(control,{method:'PUT',
      headers:{...auth,'Cf-Access-Jwt-Assertion':token},body:JSON.stringify(input)})
    const fields = {place:true,number:false,photo:false,name:'initial',den:false,score:false}
    const entries = [{place:1,number:27,racer:'Jamie Allen Smith',den:'Den 19',photo:'data:image/jpeg;base64,YQ==',score:'3.1234'}]
    const draft = {version:0,sourceRevision:'run-one',eventName:'District',raceName:'Main',fields,entries}
    expect((await app.dispatchFetch(publicUrl)).status).toBe(404)
    expect((await publish(draft, await assertion(viewer))).status).toBe(403)
    const tooManyPhotos = await publish({...draft,entries:'a'.repeat(16 * 1024 * 1024)})
    expect(tooManyPhotos.status).toBe(413)
    expect(await tooManyPhotos.text()).toContain('Turn off car photos')
    expect((await publish(draft)).status).toBe(200)
    const page = await app.dispatchFetch(publicUrl)
    expect(page.headers.get('Cache-Control')).toBe('no-store')
    const raw = await page.text()
    expect(JSON.parse(raw).rows).toEqual([{place:1,name:'Jamie S.'}])
    for (const privateValue of ['Smith','Allen','Den 19','3.1234','image/jpeg','run-one']) expect(raw).not.toContain(privateValue)
    // An outdated browser cannot overwrite a new publication or republish a withdrawn page.
    expect((await publish(draft)).status).toBe(409)
    expect((await publish({...draft,version:1,sourceRevision:'corrected',fields:{...fields,name:'none',score:true}})).status).toBe(200)
    expect(await (await app.dispatchFetch(publicUrl)).json()).toMatchObject({rows:[{place:1,score:'3.1234'}]})
    expect((await app.dispatchFetch(control,{method:'DELETE',headers:auth,body:JSON.stringify({version:1})})).status).toBe(409)
    expect((await app.dispatchFetch(control,{method:'DELETE',headers:auth,body:JSON.stringify({version:2})})).status).toBe(200)
    await app.unsafeEvictDurableObject('derby-deck-local','EventOutputs',{name:storeId})
    expect((await app.dispatchFetch(publicUrl)).status).toBe(404)
    expect((await publish({...draft,version:2})).status).toBe(409)
    expect((await app.dispatchFetch(control.replace('private.derby.test','screens.derby.test'),{headers:auth})).status).toBe(404)
  })
  it('lets the event creator add, change and remove volunteers without a deploy', async () => {
    const list = 'https://private.derby.test/api/events/' + storeId + '/volunteers'
    const jwt = await assertion(operator)
    const send = (method:string, data?:unknown, token = jwt, suffix = '') => app.dispatchFetch(list + suffix, {
      method, headers:{'Content-Type':'application/json','Cf-Access-Jwt-Assertion':token}, body:data === undefined ? undefined : JSON.stringify(data),
    })
    const role = async (email:string) => (await (await app.dispatchFetch(`http://localhost/api/session?storeId=${storeId}`, {
      headers:{'Cf-Access-Jwt-Assertion':await assertion(email)},
    })).json() as {role:string|null}).role
    expect(await role(volunteer)).toBeNull()
    expect((await connect(storeId, await assertion(volunteer))).status).toBe(403)
    // Configured viewers and other people cannot see or change the list.
    expect((await send('GET', undefined, await assertion(viewer))).status).toBe(403)
    expect((await send('PUT', {email:volunteer,role:'operator'}, await assertion(volunteer))).status).toBe(403)
    expect((await send('PUT', {email:'not an email',role:'operator'})).status).toBe(400)
    expect((await send('PUT', {email:volunteer,role:'owner'})).status).toBe(400)
    expect((await send('PUT', {email:operator,role:'viewer'})).status).toBe(400)
    const added = await send('PUT', {email:' Volunteer@Derby.Test ',role:'operator'})
    expect(added.status).toBe(200)
    expect(await added.json()).toMatchObject({signInOpen:false,volunteers:[{email:volunteer,role:'operator',addedBy:operator}]})
    expect(await role(volunteer)).toBe('operator')
    const display = await app.dispatchFetch('https://private.derby.test/api/events/' + storeId + '/displays', {
      headers:{'Cf-Access-Jwt-Assertion':await assertion(volunteer)},
    })
    expect(display.status).toBe(200)
    // An operator added in the app keeps a configured viewer's grant from lowering them, and stronger roles win.
    expect((await send('PUT', {email:viewer,role:'operator'})).status).toBe(200)
    expect(await role(viewer)).toBe('operator')
    await app.unsafeEvictDurableObject('derby-deck-local','EventOutputs',{name:storeId})
    expect(await role(volunteer)).toBe('operator')
    const socket = await connect(storeId, await assertion(volunteer))
    expect(socket.status).toBe(101)
    const ws = socket.webSocket!
    const closed = new Promise<number>(resolve => ws.addEventListener('close', event => resolve(event.code), { once: true }))
    ws.accept()
    expect((await send('DELETE', undefined, jwt, '?email=' + encodeURIComponent(volunteer))).status).toBe(200)
    expect(await closed).toBe(1008)
    expect(await role(volunteer)).toBeNull()
    expect((await connect(storeId, await assertion(volunteer))).status).toBe(403)
    const remaining = await (await send('DELETE', undefined, jwt, '?email=' + encodeURIComponent(viewer))).json()
    expect(remaining).toMatchObject({volunteers:[]})
    expect(await role(viewer)).toBe('viewer')
  }, 45_000)
  it('enforces event membership when upgrading a WebSocket', async () => {
    const otherStore = storeId.slice(0, 33) + crypto.randomUUID()
    expect((await connect(otherStore, await assertion(viewer))).status).toBe(403)
    const session = await connect(storeId, await assertion(viewer))
    expect(session.status).toBe(101)
    session.webSocket!.accept()
    session.webSocket!.close()
  })
  it('retains SQLite history and enforces write permissions after socket hibernation', async () => {
    const owner = (await connect(storeId, await assertion(operator))).webSocket!
    const observer = (await connect(storeId, await assertion(viewer))).webSocket!
    owner.accept()
    observer.accept()
    // Exercise the provider's public WebSocket RPC using a normal, versioned race event.
    async function push(socket: typeof owner, seqNum: number, name: string, args: unknown) {
      const response = new Promise<string>(resolve => socket.addEventListener('message', event => resolve(String(event.data)), { once: true }))
      socket.send(JSON.stringify({ _tag: 'Request', id: String(seqNum), tag: 'SyncWsRpc.Push', headers: [], payload: {
        storeId, backendId: { _tag: 'None' }, batch: [{ name, args, seqNum, parentSeqNum: seqNum - 1, clientId: 'rehearsal', sessionId: 'test' }],
      } }))
      const wire = JSON.parse(await response)
      return wire.exit?._tag
    }
    try {
      expect(await push(owner, 1, 'v1.EventCreated', { id: storeId, name: 'Rehearsal' })).toBe('Success')
      await app.unsafeEvictDurableObject('derby-deck-local', 'DerbySync', { name: storeId, webSockets: 'hibernate' })
      expect(await push(observer, 2, 'v1.RacerAdded', { id: 'one', name: 'One' })).toBe('Failure')
      expect(await push(owner, 2, 'v1.RacerAdded', { id: 'one', name: 'One' })).toBe('Success')
    } finally {
      owner.close()
      observer.close()
    }
  })
  it('closes an accepted viewer connection at session expiration', async () => {
    const session = await connect(storeId, await assertion(viewer, audience, Math.floor(Date.now() / 1000) + 3))
    expect(session.status).toBe(101)
    const ws = session.webSocket!
    const closed = new Promise<number>(resolve => ws.addEventListener('close', event => resolve(event.code), { once: true }))
    ws.accept()
    expect(await closed).toBe(1008)
  }, 45_000)
})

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

import { CfDeclare, handleSyncRequest, matchSyncRequest, type CfTypes } from '@livestore/sync-cf/cf-worker'
import { roleFor, storeIdPattern, type Identity, type PolicyBindings } from './auth'
import { accessHeaders } from './permissions'

export interface Env extends PolicyBindings {
  SYNC_BACKEND: CfTypes.DurableObjectNamespace
  ASSETS: CfTypes.Fetcher
}
export type VerifyIdentity = (request: CfTypes.Request, env: Env) => Promise<Identity | null>

export function makeHandler(verifyIdentity: VerifyIdentity) {
  return {
    async fetch(request: CfTypes.Request, env: Env, ctx: CfTypes.ExecutionContext): Promise<CfTypes.Response> {
      const url = new URL(request.url)
      const session = await verifyIdentity(request, env)
      const plain = (message: string, status: number) => new CfDeclare.Response(message, { status, headers: { 'Cache-Control': 'no-store' } })
      if (!session) return plain('Sign in to continue.', 401)
      if (url.pathname === '/api/session' && request.method === 'GET') {
        const result = { operator: session.email, namespace: session.namespace, role: roleFor(session, url.searchParams.get('storeId'), env) }
        return new CfDeclare.Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
      }
      if (url.pathname === '/api/reauthorize' && request.method === 'GET') return plain('Signed in. Return to Derby Deck.', 200)
      if (url.pathname === '/api/sync') {
        if (request.method !== 'GET') return plain('Method not allowed.', 405)
        const origin = request.headers.get('Origin')
        if (origin && origin !== url.origin) return plain('Access denied.', 403)
        const params = matchSyncRequest(request)
        if (!params || params.transport !== 'ws' || !storeIdPattern.test(params.storeId)) return plain('Invalid event connection.', 400)
        const role = roleFor(session, params.storeId, env)
        if (!role) return plain('Access denied.', 403)
        // Only server-derived claims are forwarded. The DO never receives a browser identity assertion or cookie.
        const headers = new Headers(request.headers)
        headers.delete('Cf-Access-Jwt-Assertion')
        headers.delete('Cookie')
        headers.set(accessHeaders.store, params.storeId)
        headers.set(accessHeaders.role, role)
        headers.set(accessHeaders.expires, String(session.expires))
        return handleSyncRequest({
          request: new CfDeclare.Request(request, { headers }), env, ctx, searchParams: params, syncBackendBinding: 'SYNC_BACKEND',
          validatePayload: (_payload, { storeId }) => {
            if (storeId !== params.storeId || roleFor(session, storeId, env) !== role) throw new Error('Access denied.')
          },
        })
      }
      if (url.pathname.startsWith('/api/')) return plain('Unknown endpoint.', 404)
      return env.ASSETS.fetch(request)
    },
  }
}

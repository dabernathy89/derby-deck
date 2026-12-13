import { CfDeclare, handleSyncRequest, matchSyncRequest, type CfTypes } from '@livestore/sync-cf/cf-worker'
import { storeIdPattern, type Identity, type PolicyBindings } from './auth'
import { accessHeaders } from './permissions'
import { displayAdmin, familyApi, publicationAdmin, publicAsset, screenApi } from './output-routes'
import type { EventOutputs } from './outputs'
import { resolveRole, volunteerAdmin } from './volunteers'

export interface Env extends PolicyBindings {
  EVENT_OUTPUTS: DurableObjectNamespace<EventOutputs>
  PUBLIC_HOSTNAME?: string
  /** True when the Access policy lets any verified email reach the app, so volunteers added in the app can sign in. */
  SIGN_IN_OPEN?: boolean
  SYNC_BACKEND: CfTypes.DurableObjectNamespace
  ASSETS: CfTypes.Fetcher
}
export type VerifyIdentity = (request: CfTypes.Request, env: Env) => Promise<Identity | null>

export function makeHandler(verifyIdentity: VerifyIdentity, localScreens = false) {
  return {
    async fetch(request: CfTypes.Request, env: Env, ctx: CfTypes.ExecutionContext): Promise<CfTypes.Response> {
      const url = new URL(request.url)
      const plain = (message: string, status: number) => new CfDeclare.Response(message, { status, headers: { 'Cache-Control': 'no-store' } })
      const publicHost = !!env.PUBLIC_HOSTNAME && url.hostname === env.PUBLIC_HOSTNAME
      const screenPath = url.pathname.startsWith('/api/screen/')
      const familyPath = url.pathname.startsWith('/api/family/')
      if (publicHost || localScreens) {
        if (familyPath) return familyApi(request,env,url)
        if (screenPath) return screenApi(request, env, url)
        const publicPage = /^\/display\/([^/]+)$/.exec(url.pathname) ?? /^\/family\/([^/]+)\/[^/]+$/.exec(url.pathname)
        if ((publicPage && storeIdPattern.test(publicPage[1]!)) || publicAsset(url.pathname)) {
          if (request.method !== 'GET' && request.method !== 'HEAD') return plain('Method not allowed.',405)
          // Assets redirects /index.html to /. Workbox precaches the shell on the spectator hostname.
          if (publicHost && url.pathname === '/index.html') {
            return env.ASSETS.fetch(new CfDeclare.Request(new URL('/',url).href,request))
          }
          return env.ASSETS.fetch(request)
        }
        if (publicHost) return plain('Page unavailable.',404)
      }
      const session = await verifyIdentity(request, env)
      if (!session) return plain('Sign in to continue.', 401)
      if (screenPath) return screenApi(request, env, url)
      if (familyPath) return familyApi(request,env,url)
      if (/^\/api\/events\/[^/]+\/publications\//.test(url.pathname)) return publicationAdmin(request,env,url,session)
      if (/^\/api\/events\/[^/]+\/volunteers(?:\/|$)/.test(url.pathname)) return volunteerAdmin(request,env,url,session)
      if (url.pathname.startsWith('/api/events/')) return displayAdmin(request, env, url, session)
      if (url.pathname === '/api/session' && request.method === 'GET') {
        const result = { operator: session.email, namespace: session.namespace, role: await resolveRole(session, url.searchParams.get('storeId'), env) }
        return new CfDeclare.Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
      }
      if (url.pathname === '/api/reauthorize' && request.method === 'GET') return plain('Signed in. Return to Derby Deck.', 200)
      if (url.pathname === '/api/sync') {
        if (request.method !== 'GET') return plain('Method not allowed.', 405)
        const origin = request.headers.get('Origin')
        if (origin && origin !== url.origin) return plain('Access denied.', 403)
        const params = matchSyncRequest(request)
        if (!params || params.transport !== 'ws' || !storeIdPattern.test(params.storeId)) return plain('Invalid event connection.', 400)
        const role = await resolveRole(session, params.storeId, env)
        if (!role) return plain('Access denied.', 403)
        // Only server-derived claims are forwarded. The DO never receives a browser identity assertion or cookie.
        const headers = new Headers(request.headers)
        headers.delete('Cf-Access-Jwt-Assertion')
        headers.delete('Cookie')
        headers.set(accessHeaders.store, params.storeId)
        headers.set(accessHeaders.role, role)
        headers.set(accessHeaders.expires, String(session.expires))
        return handleSyncRequest({
          request: new CfDeclare.Request(request, { headers }), env: { SYNC_BACKEND:env.SYNC_BACKEND }, ctx, searchParams: params, syncBackendBinding: 'SYNC_BACKEND',
          validatePayload: async (_payload, { storeId }) => {
            if (storeId !== params.storeId || await resolveRole(session, storeId, env) !== role) throw new Error('Access denied.')
          },
        })
      }
      if (url.pathname.startsWith('/api/')) return plain('Unknown endpoint.', 404)
      return env.ASSETS.fetch(request)
    },
  }
}

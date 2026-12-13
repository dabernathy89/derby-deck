import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export interface PolicyBindings {
  ACCESS_ISSUER: string
  ACCESS_AUD: string
  CREATORS: string[]
  EVENT_GRANTS: Record<string, Record<string, Role>>
}
export type Role = 'operator' | 'viewer'
export interface Identity {
  email: string
  namespace: string
  expires: number
}
export const storeIdPattern = /^[a-f0-9]{32}_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export async function identify(email: string, expires: number): Promise<Identity> {
  email = email.trim().toLowerCase()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email))
  const namespace = Array.from(new Uint8Array(digest).subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
  return { email, expires, namespace }
}

let keyCache: { issuer: string; keys: JWTVerifyGetKey } | undefined
export async function authenticate(request: Request, env: PolicyBindings) {
  const assertion = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!assertion || !env.ACCESS_AUD || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)) return null
  if (keyCache?.issuer !== env.ACCESS_ISSUER) {
    keyCache = { issuer: env.ACCESS_ISSUER, keys: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', env.ACCESS_ISSUER)) }
  }
  try {
    const { payload } = await jwtVerify(assertion, keyCache.keys, {
      issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['sub', 'email', 'exp'],
    })
    if (typeof payload.email !== 'string' || !payload.email.trim() || !payload.exp) return null
    return identify(payload.email, payload.exp)
  } catch {
    return null
  }
}

export function roleFor(identity: Identity, storeId: string | null, env: PolicyBindings): Role | null {
  if (identity.expires <= Date.now() / 1000) return null
  const creator = env.CREATORS.includes(identity.email)
  if (storeId === null) return creator ? 'operator' : 'viewer'
  if (!storeIdPattern.test(storeId)) return null
  if (creator && storeId.startsWith(`${identity.namespace}_`)) return 'operator'
  const role = env.EVENT_GRANTS[storeId]?.[identity.email]
  return role === 'operator' || role === 'viewer' ? role : null
}

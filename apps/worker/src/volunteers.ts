import { CfDeclare, type CfTypes } from '@livestore/sync-cf/cf-worker'
import { normalizeEmail, validEmail, type VolunteerList } from '@derby-deck/domain'
import { roleFor, storeIdPattern, type Identity, type Role } from './auth'
import type { Env } from './handler'
import { renewPath } from './sync'

/**
 * Combines the deployment's configured grants with the volunteers the event's creator added in the app.
 * The stronger role wins. Volunteers added in the app are stored in the event's EventOutputs object.
 */
export async function resolveRole(identity: Identity, storeId: string | null, env: Env): Promise<Role | null> {
  const configured = roleFor(identity, storeId, env)
  if (configured === 'operator' || storeId === null || !storeIdPattern.test(storeId) || identity.expires <= Date.now() / 1000) {
    return configured
  }
  const stored = (await env.EVENT_OUTPUTS.getByName(storeId).volunteerRole(identity.email)).value
  return stored === 'operator' ? 'operator' : configured ?? stored
}

/** Only the person who created the event, in their own namespace, can change who else has access. */
export function ownsEvent(identity: Identity, storeId: string, env: Env) {
  return storeId.startsWith(`${identity.namespace}_`) && roleFor(identity, null, env) === 'operator' &&
    roleFor(identity, storeId, env) === 'operator'
}

function json(value: unknown, status = 200) {
  return new CfDeclare.Response(JSON.stringify(value), { status, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  } })
}
const failure = (error: string, status: number) => json({ error }, status)

/** A removed volunteer or a lowered role should not keep a connection that was opened with the old role. */
async function renewConnections(env: Env, storeId: string) {
  const stub = env.SYNC_BACKEND.get(env.SYNC_BACKEND.idFromName(storeId))
  await stub.fetch(new CfDeclare.Request('https://sync.internal' + renewPath, { method: 'POST' }))
}

async function readBody(request: CfTypes.Request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') throw new Error('Send the request as JSON.')
  if (Number(request.headers.get('Content-Length')) > 2048) throw new Error('The request is too large.')
  const text = await request.text()
  if (text.length > 2048) throw new Error('The request is too large.')
  const value: unknown = JSON.parse(text)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter an email address and a role.')
  return value as Record<string, unknown>
}

/** GET lists the volunteers, PUT adds or changes one, and DELETE ?email= removes one. */
export async function volunteerAdmin(request: CfTypes.Request, env: Env, url: URL, session: Identity) {
  const [, , , storeId, , extra] = url.pathname.split('/')
  if (!storeIdPattern.test(storeId ?? '') || extra !== undefined) return failure('Unknown event request.', 404)
  if (session.expires <= Date.now() / 1000) return failure('Sign in to continue.', 401)
  if (!ownsEvent(session, storeId!, env)) return failure('Only the person who created this event can change who has access.', 403)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return failure('Access denied.', 403)
  const event = env.EVENT_OUTPUTS.getByName(storeId!)
  const reply = (volunteers: VolunteerList['volunteers']) => json({ volunteers, signInOpen: env.SIGN_IN_OPEN === true } satisfies VolunteerList)
  if (request.method === 'GET') return reply((await event.listVolunteers()).value)
  if (request.method === 'DELETE') {
    const email = normalizeEmail(url.searchParams.get('email') ?? '')
    if (!validEmail(email)) return failure('Choose a volunteer to remove.', 400)
    const volunteers = (await event.removeVolunteer(email)).value
    await renewConnections(env, storeId!)
    return reply(volunteers)
  }
  if (request.method !== 'PUT') return failure('Method not allowed.', 405)
  let input: Record<string, unknown>
  try { input = await readBody(request) } catch (cause) {
    return failure(cause instanceof SyntaxError ? 'Enter an email address and a role.' : (cause as Error).message, 400)
  }
  const email = typeof input.email === 'string' ? normalizeEmail(input.email) : ''
  if (!validEmail(email)) return failure('Enter the volunteer’s full email address.', 400)
  if (input.role !== 'operator' && input.role !== 'viewer') return failure('Choose whether the volunteer can run races or only view them.', 400)
  if (email === session.email) return failure('You already run this event.', 400)
  const previous = (await event.volunteerRole(email)).value
  const saved = await event.saveVolunteer(email, input.role, session.email)
  if (!saved.ok) return failure(saved.error, saved.status)
  if (previous === 'operator' && input.role === 'viewer') await renewConnections(env, storeId!)
  return reply(saved.value)
}

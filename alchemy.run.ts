import * as Alchemy from 'alchemy'
import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Effect from 'effect/Effect'
import build from './apps/worker/build-config.json' with { type: 'json' }

function setting(key: string) {
  const value = process.env[key]?.trim()
  if (!value) throw new Error(`Set ${key} for this stage before planning or deploying.`)
  return value
}

export default Alchemy.Stack('derby-deck', {
  providers: Cloudflare.providers(), state: Cloudflare.state(),
}, Effect.gen(function* () {
  const stage = yield* Alchemy.Stage
  const retain = Alchemy.RemovalPolicy.protect(stage === 'production' || stage === 'prod')
  const hostname = setting('DERBY_HOSTNAME')
  const publicHostname = process.env.DERBY_PUBLIC_HOSTNAME?.trim().toLowerCase()
  if (publicHostname && (!/^[a-z0-9.-]+$/.test(publicHostname) || publicHostname === hostname.toLowerCase())) {
    throw new Error('Use a separate hostname for family results and displays.')
  }
  const issuer = setting('DERBY_ACCESS_ISSUER')
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) throw new Error('Use the HTTPS Cloudflare Access team origin for DERBY_ACCESS_ISSUER.')
  const creators = setting('DERBY_CREATORS').split(',').map(email => email.trim().toLowerCase()).filter(Boolean)
  const grants: Record<string, Record<string, 'operator' | 'viewer'>> = JSON.parse(process.env.DERBY_EVENT_GRANTS ?? '{}')
  const allowed = [...new Set([...creators, ...Object.values(grants).flatMap(Object.keys)])]
  // With open sign-in, anyone whose email Access verifies reaches the app shell. Each event's data still needs
  // its creator, a configured grant, or a volunteer added in the app, which is what makes in-app sharing work.
  const openSignIn = process.env.DERBY_OPEN_SIGN_IN?.trim().toLowerCase() === 'true'
  const access = yield* Cloudflare.Access.Application('RaceAccess', {
    type: 'self_hosted', domain: hostname, sessionDuration: '168h',
    policies: [{ name: 'Race personnel', decision: 'allow', include: openSignIn ? ['everyone'] : allowed.map(email => ({ email })) }],
  }).pipe(retain)
  yield* Cloudflare.Website.Vite('RaceApp', {
    ...build,
    memo: { include: ['**/*', '../worker/src/**', '../../packages/**'], lockfile: true },
    workersDev: false, domain: publicHostname ? { name:hostname, aliases:[publicHostname] } : hostname,
    assets: { runWorkerFirst: true, notFoundHandling: 'single-page-application' },
    observability: { enabled: true, traces: { enabled: true } },
    env: {
      ...(publicHostname && { PUBLIC_HOSTNAME: publicHostname }),
      EVENT_OUTPUTS: Cloudflare.DurableObject('EventOutputs', { storage: 'sqlite' }),
      SYNC_BACKEND: Cloudflare.DurableObject('DerbySync', { storage: 'sqlite' }),
      ACCESS_AUD: access.aud, ACCESS_ISSUER: issuer, CREATORS: creators, EVENT_GRANTS: grants, SIGN_IN_OPEN: openSignIn,
    },
  }).pipe(retain)
  return { app: `https://${hostname}` }
}))

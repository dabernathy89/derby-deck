// Only the loopback Miniflare runner bundles this file. Production bundles index.ts.
import { identify } from './auth'
import { makeHandler } from './handler'
export { DerbySync } from './sync'
export { EventOutputs } from './outputs'
export default makeHandler(async request => {
  const value = /(?:^|;\s*)derby-test-user=([^;]+)/.exec(request.headers.get('cookie') ?? '')?.[1] ?? 'operator'
  if (!['operator', 'viewer', 'other', 'short'].includes(value)) return null
  const email = value === 'short' ? 'operator' : value
  const expires = Math.floor(Date.now() / 1000) + (value === 'short' ? 4 : 604800)
  return identify(`${email}@derby.test`, expires)
}, true)

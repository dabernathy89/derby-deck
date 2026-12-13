import { isDerbyEvent } from '@derby-deck/domain'
import type { CallbackContext } from '@livestore/sync-cf/cf-worker'

export const accessHeaders = { store: 'x-derby-store', role: 'x-derby-role', expires: 'x-derby-expires' } as const

export function assertAccess(context: CallbackContext, write: boolean) {
  const role = context.headers?.get(accessHeaders.role)
  const expires = Number(context.headers?.get(accessHeaders.expires))
  if (context.headers?.get(accessHeaders.store) !== context.storeId ||
      !Number.isFinite(expires) || expires <= Date.now() / 1000 ||
      (role !== 'operator' && (write || role !== 'viewer'))) throw new Error('Access denied.')
}

export function validatePush(request: { batch: readonly {name: string; args: unknown}[] }, context: CallbackContext) {
  assertAccess(context, true)
  for (const { name, args } of request.batch) {
    const createsEvent = name === 'v1.EventCreated' || name === 'v2.EventCreated'
    if (!isDerbyEvent(name, args) || (createsEvent &&
      (!args || typeof args !== 'object' || !('id' in args) || args.id !== context.storeId))) {
      throw new Error('Invalid race data.')
    }
  }
}

import { makeDurableObject, type DoState } from '@livestore/sync-cf/cf-worker'
import { accessHeaders, assertAccess, validatePush } from './permissions'

export const renewPath = '/internal/renew-connections'

const Sync = makeDurableObject({
  enabledTransports: new Set(['ws']),
  storage: { _tag: 'do-sqlite' },
  forwardHeaders: Object.values(accessHeaders),
  onPull: (_request, context) => assertAccess(context, false),
  onPush: validatePush,
})

// LiveStore owns the hibernating sockets and their attachments. One alarm at the earliest session expiry
// renews all connections for this event, including viewers whose standing subscriptions receive broadcasts.
export class DerbySync extends Sync {
  private state: DoState
  constructor(state: DoState, env: {}) {
    super(state, env)
    this.state = state
    const receive = this.webSocketMessage!.bind(this)
    this.webSocketMessage = async (socket, message) => {
      const deadline = await state.storage.getAlarm()
      if (deadline !== null && deadline <= Date.now()) {
        await this.alarm()
        return
      }
      return receive(socket, message)
    }
    const accept = this.fetch!.bind(this)
    this.fetch = async request => {
      // Only the Worker can reach this object. It closes every socket after an access change so each device
      // reconnects through the Worker and is checked against the current access list.
      if (new URL(request.url).pathname === renewPath) {
        await this.alarm()
        return new Response(null, { status: 204 }) as unknown as Awaited<ReturnType<typeof accept>>
      }
      const expires = Number(request.headers.get(accessHeaders.expires)) * 1000
      if (!Number.isFinite(expires) || expires <= Date.now()) throw new Error('Session expired.')
      await state.storage.transaction(async tx => {
        const previous = await tx.getAlarm()
        if (previous === null || expires < previous) await tx.setAlarm(expires)
      })
      return accept(request)
    }
  }
  async alarm() {
    for (const socket of this.state.getWebSockets()) socket.close(1008, 'Renew session')
  }
}

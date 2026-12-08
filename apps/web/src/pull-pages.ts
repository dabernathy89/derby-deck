import { IsOfflineError, type SyncBackend } from '@livestore/common'
import { Effect } from 'effect'

// The 0.5.1 WebSocket provider subscribes to broadcasts before its SQLite history
// stream ends. Both paths can deliver the same committed events to a joining laptop.
export function contiguousPullPages(cursor: number) {
  let head = cursor
  return <Metadata>(page: SyncBackend.PullResItem<Metadata>) => {
    const batch = []
    let next = head
    for (const item of page.batch) {
      const { seqNum, parentSeqNum } = item.eventEncoded
      if (seqNum <= next) continue
      if (parentSeqNum !== next) {
        // LiveStore retries a transient pull from its last durable backend cursor.
        return Effect.fail(new IsOfflineError({ cause: new Error('Out-of-order sync page') }))
      }
      batch.push(item)
      next = seqNum
    }
    head = next
    return Effect.succeed({ batch, pageInfo: page.pageInfo })
  }
}

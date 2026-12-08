# Architecture decisions

## Event and race boundaries

One Derby event owns one LiveStore store and one corresponding SQLite-backed synchronization Durable Object. The event roster identifies each racer and each numbered physical car. Race entries refer to those cars. Each race owns its active heat and chooses elapsed times or finish places. Two rooms can record different races independently. Switching between races leaves each heat where its operator left it.

Timing receipts carry a heat ID, a stable receipt ID and results for occupied lanes. The same receipt can be delivered more than once. Commands validate input and deterministic materializers enforce race invariants during replay and rebasing. Examples include event-wide car numbers, eligible entries, one active heat per race and one counted result per heat. Each complete reading, correction and rerun keeps its own identity. Concurrent differing finishes survive rebasing and mark the heat for operator review. Selecting the counted result records who chose it and which candidates were visible. The rehearsal uses one timing operator per race as an operating convention.

## Local persistence and synchronization

Vue reads LiveStore queries and subscribes to their changes. A race action commits a versioned event on the device. The persistent web adapter writes the event log and materialized SQLite state through a local worker to origin-private storage. Device preparation requires the application shell and offline assets, including the SQLite WASM binary and both browser workers. The app checks the adapter's actual storage mode before enabling race operations. On startup, the app requests browser storage persistence when available and reports the outcome in the developer console. [Persistent storage](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist)

The app uses a thin Vue composable over the public query and subscription APIs. The available community Vue binding 0.2.3 depends on LiveStore 0.3.1. The workspace pins the LiveStore family to 0.5.1 and uses Effect 4.1.7 where required. The development build exposes the LiveStore inspector.

A synchronous commit updates the screen. “Saved on this device” follows LiveStore's session-to-leader acknowledgment on the persistent adapter. Cloud confirmation uses the backend-confirmed events stream and the connection state. The same-origin official WebSocket provider owns replication, rebasing, retry and reconnection. A disconnected station can keep recording. Opening another event changes stores. [Syncing](https://docs.livestore.dev/building-with-livestore/syncing/) · [Cloudflare provider](https://docs.livestore.dev/sync-providers/cloudflare/)

When a new station joins during a bulk import, the 0.5.1 provider can deliver the same committed events in both its history pages and its live broadcasts. The worker accepts each sequence once per pull. A missing parent asks the LiveStore leader to retry from its last durable cursor. The roster rehearsal covers stations already connected, joining during the upload and opening the event after sync.

Workbox precaches the application shell and serves offline navigation at event URLs. Authentication and sync endpoints stay outside navigation fallback. Updates wait for existing windows to close. Retain historical event definitions when evolving the schema, introduce new versions for incompatible payloads, and exercise replay against saved event histories before release. Unknown event versions fail closed so operators can update the app before working with incompatible data.

## Access and device trust

Cloudflare Access protects the private hostname. The Worker checks the signed assertion and resolves the authenticated user's role for the requested event. Configured creators generate event IDs offline using a prepared namespace and a random UUID. That namespace lets the server verify creation rights when the new event first connects. Other personnel need explicit event grants. A viewer can read a granted event and the backend rejects writes. Local creation, recording and correction can continue through a cloud session expiry. Sign-in takes place separately from the active race screen.

Derby Deck keeps device permissions and a list of previously opened events in small OPFS files. It waits for the grant to be written before enabling offline use. The event log remains the source of race records. The prepared OS account and browser profile are trusted with their cached records and offline permissions. Someone who controls that profile can read its local files. Cloud access changes take effect on the server and reach disconnected devices after reconnection. Keep shared displays off private operator profiles. Cloud grants are managed outside the event log. The development emulator uses a separate test-only Worker entry. [Cloud configuration](backend.md)

## Recovery

- **A device is unavailable.** Open the event link on an authorized replacement device. Check the recorded heats. Enter an absent result manually from the timer or rerun that heat. A previously prepared spare can reopen the records it received before connectivity was lost.
- **The cloud is unavailable.** Continue in the prepared profile. Check the local save indication before clearing the track. When the connection returns, the official provider sends pending events. An operator profile writes a receipt for each result once its local leader acknowledges the data. Device status counts receipts from other profiles separately from cloud confirmation.
- **Cloud history was replaced.** The worker configures LiveStore's backend identity mismatch policy to retain local records. Keep the original device, browser profile and event URL together. An administrator can restore the original upstream history, including its identity, then reopen the event and verify the outstanding heats on a second device. The automated test exercises this procedure using two independent emulator storage directories. If that history is unavailable, preserve the original profile for recovery and compare the recorded results before starting a replacement event.
- **Backup.** Synced results can be recovered by reopening the event against its original cloud store. For independent device backup, close the browser cleanly and preserve the complete event-bearing browser profile with the normal device backup. Preserve a copy before attempting recovery. LiveStore 0.5.1 includes an internal developer export of its SQLite event log. The user-facing app has no supported portable import of that file. A materialized table export alone omits the replication history and any information needed to reconcile pending changes. Exercise restoration on a copy before relying on an independent backup.

## Timer boundary

The timing interface and simulator live in a small TypeScript package. The UI subscribes to receipts and commits events. Materializers have no hardware or network side effects. Replaying a heat can never command a timer.

Real races store elapsed time in integer ten-thousandths of a second. Reading a rehearsal result converts its historical integer milliseconds to ticks by multiplying by ten. A race’s display precision controls rounding for scores and shared places. The original lane readings survive a change in display precision.

The built-in physical transport is a local Web Serial bridge. Timer communication can continue with the cloud offline. Other timer transports can implement the same timer contract. Native TCP equipment needs a compatible bridge or runtime.

### Track timer wire format

A prepared laptop can select the simulator or connect to a compatible USB serial timer bridge through Web Serial. The bridge uses 115200 baud and newline-delimited UTF-8 JSON. The operator initiates each test or arms a heat. The app sends, for example, `{"action":"arm","heatId":"main-3","mode":"time","lanes":[1,3]}`. A test uses `"action":"test"` and a distinct test heat ID. A test reading appears in the timer check only.

Each arm accepts one new complete reading. A repeated delivery of an earlier attempt leaves an explicitly armed rerun waiting for its new reading. Once that new result is recorded, the operator must arm another run before the app accepts further results.

The bridge returns one complete line for the armed heat, for example `{"id":"gym-01:attempt-174","heatId":"main-3","lanes":[{"lane":1,"elapsedTicks":31234},{"lane":3,"elapsedTicks":99990}]}`. One tick is 0.0001 seconds. Supply the timer's configured DNF time for a timed-out lane. In finish-place mode each occupied lane supplies its positive integer `place`. The bridge must persist a source-qualified attempt ID across redelivery; a later physical run gets a new ID. Check the actual timer's protocol and verify a finish, DNF, redelivery and cable removal with the meet's equipment before using it.

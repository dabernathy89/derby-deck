# Synchronization and access

Each event uses a separate LiveStore store and a SQLite-backed `DerbySync` Durable Object. The browser connects to `/api/sync` on the same hostname using LiveStore’s WebSocket transport. The provider handles replication, head checks, retransmission and hibernation. Each race within an event has its own recorded heats.

## Local development and tests

Run `pnpm dev` from the repository root for the built PWA and the official synchronization Worker running in Miniflare. Open `http://127.0.0.1:4173`. A second browser profile can open the same event link to rehearse synchronization. After changing source, use `pnpm build` and restart `pnpm preview`. `PORT` overrides the port. `DERBY_STATE_DIR` overrides the local emulator’s persistence directory, which defaults to `.runtime/derby-deck`. Keep this directory to preserve upstream identity across restarts.

The local entry uses the fictional `operator@derby.test` and binds to loopback. The production entry verifies signed Access assertions. `pnpm test` runs Vitest, including production-entrypoint tests that generate an RSA key and serve its public half through a test-only Access JWKS fixture. These tests need permission to bind loopback sockets. They exercise an actual workerd SQLite Durable Object, force eviction with hibernating WebSockets, verify read-only access after wake-up, and confirm that a signed-in viewer’s socket closes at session expiry.

## Cloud configuration

Use Alchemy v2 from the workspace lockfile. Configure a Cloudflare profile with access to Workers, Durable Objects, Worker assets, Zero Trust Access, the target zone, and Alchemy’s state backend. Use a distinct hostname and stage for each environment. Set these variables in the deployment shell.

| Variable | Value |
| --- | --- |
| `DERBY_HOSTNAME` | Private app hostname in the target Cloudflare zone, such as `derby-staging.example.org` |
| `DERBY_PUBLIC_HOSTNAME` | Optional separate public hostname for room displays and approved family results |
| `DERBY_ACCESS_ISSUER` | The team origin, such as `https://example.cloudflareaccess.com` |
| `DERBY_CREATORS` | Comma-separated emails allowed to create events |
| `DERBY_EVENT_GRANTS` | Optional JSON object of event-specific email roles |
| `DERBY_OPEN_SIGN_IN` | Optional. Set to `true` to let any email that Access verifies reach the app, so volunteers added in the app can sign in without a deploy |

For example, an event’s entry in `DERBY_EVENT_GRANTS` may look like this. Use the full event ID from its URL and lowercase email addresses.

```json
{
  "25587c7421bbafed4cdccd36f8c8d12c_a43279a2-5b6c-437b-8896-64af2e845480": {
    "volunteer@example.org": "operator",
    "judge@example.org": "viewer"
  }
}
```

An event's creator can also add volunteers from **Event setup → Volunteers** without a deploy. Each volunteer gets a role for that event only, either running races or viewing. The Worker stores this list in the event's `EventOutputs` object and combines it with `DERBY_EVENT_GRANTS`, and the stronger role wins. Only the creator can see or change the list. Removing a volunteer or lowering their role closes the event's open connections, so every device reconnects and is checked against the new list.

By default, the Access application allows only the emails in `DERBY_CREATORS` and `DERBY_EVENT_GRANTS`, so a volunteer added in the app also needs a deploy before they can sign in. With `DERBY_OPEN_SIGN_IN=true`, the Access policy includes everyone that your Access identity providers can verify, such as anyone who receives a one-time PIN by email. Those people can load the app shell, but each event's records still need the creator, a configured grant or a volunteer entry. Only `DERBY_CREATORS` can create events.

Preview changes with `pnpm exec alchemy plan --stage staging`. Deploy the reviewed staging plan with `pnpm exec alchemy deploy --stage staging`. Production requires separate approval. The stack sets removal protection for the Worker and its Access application in the `production` and `prod` stages. Retain the stack name, stage, Worker and Durable Object class names across updates. Each determines the identity of a persistent resource.

Alchemy provisions a seven-day hostname-based Access application with explicit email rules. The app audience, hostname and backend binding come from that stack. The `workers.dev` URL and version preview URLs are disabled. The Vite integration builds the PWA and the Worker at the same origin. The Worker handles requests ahead of the assets service and validates signed assertions on the private hostname. The optional public hostname serves the spectator shell and projection endpoints. A production deployment must verify the real Access redirect, cookies, WebSocket handshake and reauthentication with the intended identity provider.

## Event access and offline operation

`GET /api/session` returns an opaque namespace derived from the verified, normalized email and whether the identity may create events. An authorized device can create an ID in this namespace while offline. An ID combines the namespace with a random UUID. The server grants the creator access to events in that namespace when it later sees the authenticated identity. Other people require an explicit grant for the individual event. `GET /api/session?storeId=…` reports that role. Store identifiers can be shared as event links.

The Worker checks the signed assertion’s issuer, audience and expiry against the application and Access public keys. It derives the store, role and expiration metadata sent to the Durable Object. Client assertions and cookies are stripped before forwarding. The official provider’s handshake, pull and push hooks enforce the selected store and permissions. Each push checks its events against the versioned domain schemas and verifies the event-creation ID. The race materializers enforce state-dependent invariants during replay. An authorized operator can submit a semantically inapplicable event that projects no change. A future need to reject such events before appending would require a server-side projection checked atomically at admission.

Pull and push operations check expiry on the Durable Object clock. An alarm at the earliest connected session expiry closes the event’s existing sockets, including viewers with standing subscriptions. The browser reconnects through Access. Active sessions reconnect automatically when their Access session is still valid. A volunteer can renew an expired session in a separate tab. The browser retains pending events while reauthentication is needed. A change to `DERBY_CREATORS` or `DERBY_EVENT_GRANTS` takes effect on a fresh handshake. A volunteer change made in the app closes open connections right away. Event sharing and authentication are private to race personnel. Room displays use a separate SQLite-backed `EventOutputs` Durable Object for each event. A TV opens the display URL, then a volunteer pairs its six-character code and assigns its content. The TV stores its own secret in its browser. The server stores a digest of that secret and serves that display's sanitized frame. The operator app updates assigned displays from confirmed event revisions, including while it is on a race screen. A stale revision or superseded assignment cannot replace a more recent frame. Disconnected screens retain their last frame locally. Set `DERBY_PUBLIC_HOSTNAME` for spectator links accessible without the private Access session.

Family publication is a separate operator action. The Worker checks the event grant, builds rows from the selected fields, and stores that projection in the event's output object. Publishing a correction replaces the prior snapshot. Withdrawing deletes the stored rows and returns a 404 at the family URL. Changes to standings and award confirmation leave the last publication in place until the organizer publishes again. Family API responses set `Cache-Control: no-store`.

A display frame or family publication can contain up to 16 MiB of JSON. For a photo-heavy district race, assigning standings by den reduces the size of a display frame. Turning off car photos reduces the family publication upload. The production PWA rehearsal imported a 4.38 MB file with 180 racers, 180 cars and photos across 12 packs. A fresh browser profile received all records and nearly four million characters of normalized photo data through the official sync provider.

Sources include [LiveStore’s Cloudflare provider](https://docs.livestore.dev/sync-providers/cloudflare/), [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), [Alchemy’s Vite integration](https://alchemy.run/cloudflare/frontend/vite/), and [Alchemy’s Access resources](https://alchemy.run/cloudflare/security/access/).

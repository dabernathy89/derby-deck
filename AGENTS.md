# Derby Deck

Use plain, neutral, functional interface language. Name the action, object or state. Use these rules for delegated work and review interface copy before finishing.

## Workspace

Derby Deck uses strict TypeScript, pnpm, Vue 3 Composition API, PrimeVue, Vue Router, Vite and an installable Workbox PWA. Use Vue for transient state. Race data lives in LiveStore. Keep the existing DerbyNet reference application and its data separate. Derby Deck is MIT licensed. Record provenance and retain required notices when reusing any external code.

- `apps/web` contains the race operator interface and persistent browser adapter.
- `packages/domain` defines versioned facts, SQLite materializers, queries and race commands.
- `packages/timing` defines the hardware-independent timer contract and test simulator.
- `apps/worker` authenticates requests and serves the official Cloudflare sync provider. The local emulator is for development and tests.
- `alchemy.run.ts` defines cloud infrastructure. Use Alchemy v2 for provisioning. Obtain approval before a production deployment.

## LiveStore

Consult the documentation shipped in `node_modules/@livestore/livestore/docs` whenever looking up LiveStore behavior. The published 0.5.1 tarball in this workspace omits that directory. For this release, consult the versioned official documentation and check the installed package's `src` and type declarations in the consuming workspace. Keep official LiveStore packages pinned together and check Effect, Vue, and Vite compatibility whenever updating. [Agent guidance](https://docs.livestore.dev/building-with-livestore/rules-for-ai-agents/) · [Documentation index](https://docs.livestore.dev/llms.txt) · [Changelog](https://docs.livestore.dev/changelog/)

Use one persistent store per Derby event. Share its cars and racers across races. A race owns its entries, active heat and results. Generate identifiers and timestamps before committing events. Keep materializers deterministic and side-effect free. Record corrections as subsequent facts. Deduplicate physical timer deliveries using the source's attempt/result identity. Replay must never trigger timing hardware. Use query subscriptions to update Vue. [Events](https://docs.livestore.dev/building-with-livestore/events/) · [Vue integration](https://docs.livestore.dev/framework-integrations/vue-integration/)

Use the persistent OPFS adapter, the official WebSocket sync provider and SQLite-backed Durable Objects. Keep race management available offline and keep pending local data on disconnect, session expiry or an upstream identity mismatch. Let LiveStore own replication and retries. Check the installed persistence acknowledgment API before promising that data is saved. [Syncing](https://docs.livestore.dev/building-with-livestore/syncing/) · [Offline operation](https://docs.livestore.dev/patterns/offline/) · [Cloudflare provider](https://docs.livestore.dev/sync-providers/cloudflare/) · [Production checklist](https://docs.livestore.dev/building-with-livestore/production-checklist/)

## Authorization and verification

Protect the private deployment with hostname-based Cloudflare Access. Check identity, per-event read/write grants and event payloads on the server. Keep spectator publication separate from the private log. Keep cached offline grants local to the prepared browser profile. Load fonts, worker modules and WASM locally. Let volunteers finish an active session before applying a PWA update.

Use the pinned runtime and the commands in README.md. Test the production build, real browser persistence, independent browser contexts and the official sync backend. Keep production resources outside automated tests. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [Alchemy v2](https://alchemy.run/) · [PWA](https://vite-pwa-org.netlify.app/guide/) · [Playwright contexts](https://playwright.dev/docs/api/class-browsercontext)

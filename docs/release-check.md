# Verify the Alchemy build locally

Run these commands from the workspace root using the project's Node and pnpm versions.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
node tests/release/check.mjs
```

The check uses the production Worker entry, compatibility flags and Vite root from [the shared build configuration](../apps/worker/build-config.json). It builds in a temporary directory and runs the resulting client assets and Worker modules together in Miniflare. The two Chromium sessions use separate local event stores.

The test verifies four behaviors.

1. The production Worker denies an unsigned session request.
2. The first station creates an event and records Main's first heat. The second station sees the result through the authenticated WebSocket connection.
3. The second station records Outlaw's first heat. The first station sees it.
4. The first station reopens the event offline and reads its recorded heat.

The test generates an RSA key and short-lived Access assertion for its local gateway. Browser installation can require internet access. The rehearsal itself uses loopback connections, a local signing-key endpoint and temporary SQLite storage. It removes its build directory after completion.

The check runs the production build child shipped in Alchemy Cloudflare `2.0.0-beta.87`. Its V8 build message is a private package interface. Review the launcher when upgrading Alchemy. The lockfile pins Vite, LiveStore, Playwright and Miniflare. Miniflare exercises its supported workerd compatibility date, `2026-07-30`. A hosted staging rehearsal is still needed to verify the configured deployment date, Cloudflare Access login and cookie handling, hostname restrictions, and Cloudflare-managed Durable Object behavior.

## Reopen an MVP event after an offline upgrade

```sh
pnpm build
pnpm test:upgrade
```

The upgrade check requires Git history containing `a1fee0a`, Git, tar and the same Chromium installation. It extracts the MVP commit into a temporary directory, installs its frozen dependencies and builds its PWA there. It reads the current build from `apps/web/dist`. An uncached MVP dependency can require registry access.

On the MVP, one Chromium profile shares a Main finish with the local sync backend, then saves an Outlaw finish with the backend stopped. A second profile verifies that only Main reached the backend. The first profile loads the updated shell online and releases any old service worker clients. With the network disconnected and the backend stopped, it reopens the old event and checks every lane against the original results. After reconnection, the second profile must receive the missing Outlaw finish. The check removes both the temporary SQLite state and the original laptop profile when it finishes.

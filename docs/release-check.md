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

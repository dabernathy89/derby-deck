# Derby Deck

Derby Deck is a local-first Pinewood Derby race manager for pack and district meets. Volunteers can register cars, run multiple races, manage spectator displays, confirm awards and publish results. Each race has its own entries, scoring rules and active heat. A physical car keeps its number across the event.

## Run Derby Deck

Use Node 22.22.3 or later in the Node 22 series, or Node 24.11.1 or later, with pnpm 10.34.9. These match `engines` in `package.json`. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Derby Deck on this computer](http://127.0.0.1:4173). This command builds the installable app and starts the Cloudflare Worker and SQLite-backed Durable Objects in a loopback emulator. The emulator supplies a development identity. Its event history is under `.runtime/derby-deck`. Use the same URL and browser profile each time so the browser can find its local files. Once built, you can also start it with `node apps/worker/dev.mjs`.

For a meet, choose **Pack** or **District** on the Events page. Create the event, then use **Setup** for races, tracks, packs and dens. Use **Roster** for registration and imports, **Check-in** for numbers, weight and photos, and **Entries** for each race’s field.

Roster files can be CSV or JSON. Each row names a den, racer and car, plus a pack for a district meet. Use the same `racerKey` and `carKey` in revised files to match renamed records. Review the proposed changes before confirming the import.

For a real race, assign its track in **Setup** and select the lanes in use. Choose the race from the navigation, generate its schedule, review it and start racing. The screen shows the current heat, the heat on deck and the latest recorded finish. The timer control offers a local simulator and a USB serial bridge. You can enter a whole result by hand, compare a correction, or select a run in the heat record. Open the header sync indicator to check local save, sharing and receipts from other devices.

Use **Standings** to review an overall or den place and open the car’s heat record. In **Displays**, open the display link on the TV, pair its code and name it, then choose a race and either **On deck** or **Standings**. Keep a connected operator workspace open to share changes to the displays.

In **Awards**, confirm the eligible groups for the announcer. **Export** creates CSV and PDF files, including offline. **Publish** previews the fields families will see on a phone. Publish explicitly to share a race, publish again to share a correction, or withdraw the family page.

### Run the sample rehearsal

1. Open the app while the emulator is running. Wait for **Ready to race offline**. Select **Rehearsal with sample cars** as the event type.
2. Name and create an event. Main and Outlaw start with their own heat. Sam's car #12 appears in both races. Lee uses a different car in each.
3. Copy the event URL and open it in a separate browser profile while connected. Both stations can see the same event.
4. Stop the emulator or disconnect the operating device. Record Main's finish with the simulator. Switch to Outlaw and enter places manually. The second race can also be run by the second station.
5. Wait for the local save indication, close the app and reopen the same event offline. Both heats and their results are retained.
6. Restart the emulator with `pnpm preview` or reconnect the device. Leave the event open and check the results in the second profile. If a primary device dies with a missing result, enter that heat manually or rerun it.

A prepared operator can also create an entirely new event offline. The private cloud deployment uses Cloudflare Access. Preparing a new device or opening another organizer's event for the first time requires authorization.

## Development and checks

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Build and serve the app and sync backend on loopback. |
| `pnpm build` | Type-check and build the production PWA, service worker, workers and local assets. |
| `pnpm preview` | Serve the current build with the same local sync backend. |
| `pnpm typecheck` | Check all TypeScript workspaces, infrastructure and tests. |
| `pnpm test` | Run domain, timer and authorization tests. |
| `pnpm exec playwright install chromium` | Install the browser for the rehearsal tests. |
| `pnpm test:e2e` | Build and run browser rehearsals with temporary local Worker state. |
| `pnpm test:release` | Exercise the Alchemy production bundle locally with signed test assertions. |
| `pnpm test:upgrade` | Upgrade an MVP browser profile containing a pending offline result and share it with a second laptop. |

For UI development, start the backend with `pnpm preview` on its default port 4173 after the first build, then run `pnpm --filter @derby-deck/web dev` in a second terminal. Open the URL printed by Vite. Use the production build for offline rehearsals. The Vite development server includes LiveStore developer tools.

## Project references

- [Architecture and recovery](docs/architecture.md)
- [Cloud configuration and deployment](docs/backend.md)
- [Local release check](docs/release-check.md)
- [Race-day workflows and worked scoring examples](docs/race-day-verification.md)
- [Feature roadmap](docs/roadmap.md)
- [Development conventions](AGENTS.md)

Derby Deck is licensed under the [MIT license](LICENSE).

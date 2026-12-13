# Race-day workflows

The implementation starts at `a1fee0a` and uses the [second-draft stories](post-mvp-user-stories.md). The MVP supplied the persistent event store, shared numbered cars, separate race state, manual and simulated finishes, corrections, offline reopening and the official sync backend.

The **Derby Deck PWA** Penpot file supplies the layout and navigation. Pages 00 and 01 define the design philosophy, responsive layouts, keyboard and status treatment, component states, colors, type and spacing. The workflow pages map to the following checks.

| Stories | Penpot boards | Volunteer workflow exercised |
| --- | --- | --- |
| P1–P5 | Page 02, P1.1 through P5.3 | Start an empty district event, add packs, dens, races and a track, import and correct a roster, check in two cars for one racer, enter one physical car in two races and withdraw it from one. Open the shared entries on another laptop. |
| T1–T6 | Page 03, T1.1 through T6.4 | Schedule each car once per enabled lane, review late changes, use the simulator, enter four-decimal times, compare corrections and select a rerun. Run Main and Outlaw concurrently, switch races, lose a finish in transit, enter it on a spare and reconcile both readings. |
| S1 | Page 05, S1.1 through S1.5 | Inspect provisional and final places, filter by den, follow a car to its recorded and superseded runs, and change scoring precision. |
| D1–D3 | Page 04, D1.1 through D3.2 | Pair two browser profiles by code and name. Assign a race and content independently, finish a heat, then disconnect a display and inspect its last update. |
| F1–F3 | Page 05, F1.1 through F3.3 | Confirm a tied award group, open the announcer list, export a den’s CSV and PDF offline, correct a result and regenerate stale files. Review the phone preview, publish, check the public response, publish a correction and withdraw it. |

The production browser tests live in [tests/e2e](../tests/e2e). The [signed release check](release-check.md) runs the Alchemy bundle locally. Real MVP browser storage was also exercised by recording a finish offline with the old build, upgrading the same profile, reopening its event offline and transferring the pending result to another profile after reconnection.

The [district race rehearsal](../tests/e2e/district-race.spec.ts) enters 96 cars from four packs and 12 dens into a four-lane race. It verifies all 384 lane assignments, records 96 simulated finishes, reviews an eight-car den, confirms its awards and checks them on a fresh profile. The district recorder’s pack CSV contains the 24 expected racers and all four heats per car. A separate roster transfer exercises 240 cars with profiles connected before, during and after import.

On December 8, 2026 the frozen install, TypeScript checks and production build passed with Node 24.23.0 and pnpm 10.34.9. Vitest passed 41 tests and Playwright passed all 22 production-browser rehearsals. The signed Alchemy release check and the stored-profile upgrade check both passed against local backends.

## Worked examples and decisions

- **Check-in.** P1.1 illustrates den numbering blocks. P4 assigns the next free event-wide number. Registration and import leave the number empty. A clerk can select a different available number. If two disconnected stations issue the same physical label, reconnection keeps one assignment, preserves the other inspection and identifies the two cars for relabeling.
- **Roster identity.** Matching uses pack and den context, so the same name in two packs stays distinct. Supplying a stable `racerKey` and `carKey` lets the reviewer match corrected names across imports.
- **Timing.** One tick is 0.0001 seconds. An existing MVP reading of 3213 milliseconds becomes 32130 ticks and can display as 3.2130 seconds.
- **Place-based scoring.** On a four-lane track, finishes of 1, 2, 1 and 3 average 1.75 and display 13 points. Dropping the slowest displays 11 points. Taking the best heat displays 4 points. With only one heat, the drop-slowest method uses its placing provisionally and shows zero retained points.
- **Precision.** Times of 9.9990, 3.2260, 3.2190 and 3.2130 average 4.91425. The scorer sees 4.914 at three decimals or 4.9143 at four. At three decimals, 3.0251 and 3.0254 share a place. Within a tie the list orders racers by surname.
- **Awards.** Three award slots and standings of 1, 2, 2, 4 produce four awards labeled 1, 2 (tie), 2 (tie), 3. The one-award-per-racer option applies within a race. Confirming a group reserves its recipients before the next group is confirmed. A changed result requires affected groups to be reviewed again.
- **Audience and roles.** A paired display receives its assigned race’s car numbers, car names, car photos, racer names and dens, with lane or ranking details for the selected view. Operators can download private reports with full racer names. The event operator grant covers award confirmation and family publication, so one volunteer can perform both jobs.
- **Family publication.** F3.1 illustrates a phone preview with photos, abbreviated names and dens selected. New publications start with place and car number. The organizer can also allow a car photo, den, score or racer name, including first name with last initial. Confirming awards and publishing a snapshot require separate actions. Pending corrections stay private until published.

## Equipment and operating limits

The check-in, race, standings and publication layouts were exercised on phone, tablet and race-laptop viewports. The spectator layout was checked at 1920 × 1080. The phone workflows include keyboard selection, menu dismissal, focus restoration and publication.

Browser tests use the simulator. A physical bridge must implement the [track timer protocol](architecture.md#track-timer-wire-format). Test the actual starting gate, lane order, DNF reading, repeated delivery and cable removal with the meet’s equipment. Camera uploads and shared photo persistence were exercised in Chromium. The actual device camera and TV browser still need an equipment rehearsal.

Pairing, publication and live display updates require connectivity. Keep a connected operator workspace open for live display updates. Each display or family snapshot accepts up to 16 MiB. The app identifies oversized projections and offers actions to reduce them. See [backend configuration and district workload](backend.md) for the separate public hostname and test size.

PDF files use the bundled report font for offline printing. When that font lacks a character in a name, the exporter identifies the affected text. The UTF-8 CSV option preserves the original spelling.

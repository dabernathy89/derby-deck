# Derby Deck roadmap

The [post-MVP user stories](post-mvp-user-stories.md) describe the volunteer workflows and open decisions for milestones 2 through 5.

| Milestone | Race-day outcome | Acceptance example |
| --- | --- | --- |
| 1. Offline rehearsal | A volunteer prepares a sample event, records simulated or manual results in two independent races and can reopen it offline. | The same numbered car appears in both races. Main uses elapsed times and Outlaw uses places. Finishing one heat leaves the other race's active heat alone. After reconnecting, an authorized second device sees the results. |
| 2. Race preparation | Volunteers import or enter actual racers and cars, check them in and choose entries for each race. | One Scout can enter different cars in Main and Outlaw. Each car has a unique number throughout the event. A district organizer can group entries by pack and division. |
| 3. Track operation | Operators generate and stage lane assignments, connect a physical timer, handle missed finishes, reruns, ties and corrections, and resume a paused race. | Two tracks can run different races at once. On one track, Main can pause for Outlaw and then resume with its next heat. A replacement operator can enter a missing result or rerun the affected heat. |
| 4. Standings and displays | The organizer selects scoring rules and shows the appropriate race information to spectators. | A volunteer chooses a race and selects “Next heat” or “Standings” on a display. Agree on tie, DNF and dropped-run policies before implementing scoring. |
| 5. Results and district use | Organizers export final results and publish permitted spectator information. | A public results link exposes only fields approved for publication. Rehearse representative district rosters and simultaneous tracks before using them at a meet. |

All race-management milestones use the same local-first event log and synchronization path. Local timing hardware communicates directly with the race device. Public results use a separate, sanitized projection. Prioritize milestone details with pack and district volunteers after the first rehearsal.

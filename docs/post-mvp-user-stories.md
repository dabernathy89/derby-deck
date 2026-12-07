# Derby Deck post-MVP user stories (first draft)

## Race day at a glance

| When | What volunteers do | Ready to move on when… |
| --- | --- | --- |
| Before the doors open | Set up the event, races and tracks. Prepare the race laptops and spare. | Each operator can open the right event offline and identify the race they will run. |
| Registration and check-in | Enter or import the roster. Match each arriving car to its number and confirm its race entries. | The starter has an entry list for each race. The clerk knows which cars still need a decision. |
| At the track | Review the heat schedule, call cars to staging, load the lanes and record each finish. | The operator can account for every occupied lane or identify the heat that needs attention. |
| Between heats and during breaks | Resolve missing results, correct mistakes, switch races or hand over to a spare laptop. | The next operator knows which heat to resume and which result counts. |
| While racing | Show the next call to staging or the standings on the intended display. | A volunteer can verify the race and content spectators actually see in each room. |
| Before and after awards | Settle outstanding results, confirm placings, export the official list and publish the approved information. | The announcer, district recorder and families each receive the results intended for them. |

The rehearsal demonstrated shared numbered cars, separate active heats, simulated and manual finishes, corrections, offline reopening and results reaching a second station after reconnection. These stories use those behaviors as a starting point. Role names below describe jobs a volunteer might combine at a pack meet. [Rehearsal guide](../README.md) · [Browser rehearsal scenarios](../tests/e2e/rehearsal.spec.ts)

## Release 1 · Prepare the event and hand entries to the starter

### P1 · Set up the event and races

Before registration, the organizer needs to name the event, its races and the tracks in use so volunteers know where each car will run and what finish to record.

- A new meet starts with an empty roster. The organizer can set up Main alone, add Outlaw, and identify whether they share a track or use different tracks.
- Each race states what makes a complete finish. For example, Main can require elapsed time for each occupied lane and Outlaw can require finish order. The organizer can check both choices before handing the races over.

### P2 · Prepare the race laptops and spare

Before leaving reliable internet access, the lead operator needs to check each laptop with the person who will use it so a change of device at the track is possible.

- On each laptop, the volunteer opens the named event, confirms permission to record, disconnects and reopens it in the same browser profile. They can identify the races and records available there.
- If the device needs a connection, the volunteer knows to connect and open the event. If it cannot save results, they know to use another laptop. A prepared organizer can also create a new event offline and share it with the spare once connected.

### P3 · Register a racer and their cars

When a family arrives at a pack meet, the registration clerk needs to find or add the racer and identify each physical car so the starter can call it by number all day.

- The clerk can add a second car to the same racer and read back both numbers and car descriptions to the family.
- If a proposed number is in use, the clerk sees the car and racer already using it. They can select that car if it is the same one, or assign the arriving car an unused event number before accepting it.

### P4 · Import and reconcile pack rosters

When rosters arrive before a meet, the district registrar needs to bring them into one event and resolve ambiguous rows while the submitting pack can still answer questions.

- Before accepting a list, the registrar sees the racers, cars, pack and division it would add or match. Two Scouts with the same name in different packs remain distinguishable.
- If two packs submit number 12 for different cars, the registrar sees both records and can resolve or set aside the affected row. Accepted rows and rows still needing attention are counted separately.
- Submitting a corrected list shows existing matches and proposed changes. Importing the same pack list twice yields one entry on the roster for each physical car, with its original event number.

### P5 · Check in the car in front of the clerk

At the inspection table, the clerk needs to match the physical car to the roster and record its check-in status so the staging crew knows which cars are present and ready.

- Searching by car number or racer identifies the car, its owner and, at district, its pack and division. The clerk can check in one of a racer's two cars and see that the second is still expected.
- A car held for a check has a visible reason. When it comes back, a second volunteer can find it, see what needs attention and record the decision. The clerk can list expected cars that have yet to arrive.

### P6 · Confirm entries for each race

Before giving the roster to the starter, the entries volunteer needs to confirm exactly which cars may run in each race so a checked-in car reaches the correct starting line.

- The volunteer can enter car 12 in both Main and Outlaw with the same number, or enter two different cars owned by one racer in different races. Each race lists each entered car once.
- For a selected race, the volunteer can distinguish entered cars, cars awaiting an eligibility decision and withdrawals. After withdrawing car 12 from Outlaw, the volunteer can find it on Main's entry list and tell the family where to take it.
- A district registrar can review entries by pack and division, resolve a misclassification and confirm the resulting race counts with the starter. The pack and district decide their own eligibility rules.

## Release 2 · Run a race and recover interrupted heats

### T1 · Review the heat schedule

Once entries are ready, the starter needs to generate and review the plan for one race on its track so staging knows which cars to call and how often each will run.

- Before releasing the schedule to staging, the starter can check heat order, runs per car, physical lane assignments and empty lanes against the race entries and usable lanes.
- Before accepting a change for a late arrival, withdrawal or closed lane, the starter can see which upcoming heats would change. Completed results retain their original cars and lanes.

### T2 · Call and stage a heat

As cars come to the track, the staging volunteer needs to distinguish the heat at the gate from the one being called so the right cars go into the right lanes.

- The volunteer can call the race, track, heat and car numbers aloud, then verify each occupied or empty lane against the physical gate before release.
- If car 12 is missing or is at the other track, the volunteer can hold the affected heat, identify which car is needed and see where to resume. When both stations' current assignments are available, the volunteer can see both calls for car 12.

### T3 · Record a finish from the track timer

Before releasing the gate and again at the finish, the timing operator needs to verify the timer belongs to this track and check its readings so the correct heat gets the result.

- Before loading cars, a test run identifies which physical lanes report from this timer. If it disconnects at the gate, the operator sees which track needs attention and can reconnect and retest before releasing the cars.
- On a complete finish the operator can read the time or place beside each lane and car and see when the result is saved on this device. Two deliveries of the same reading produce one recorded finish. A late reading identifies the run it came from.

### T4 · Resolve a missing finish

When cars cross the line and a reading is missing, the timing operator needs to identify the gap while the cars and finish judge are still at the track.

- If only lane 2 is missing, the operator sees its car number, the readings received for the other lanes and what the race still requires. A heat with no readings is also identifiable. An empty lane needs no result.
- If the timer still shows the required time, the operator can enter it manually. For an order-only race, the judge can supply the observed places. The operator can review the complete result by lane before saving.
- If nobody has the required evidence, the operator can hold the heat for a ruling or arrange a rerun. A lane with a missing reading stays unresolved until the judge determines what happened.

### T5 · Correct a result or rerun the heat

When a judge finds a transposed time or calls for another run, the results volunteer needs to choose between correcting the record and bringing cars back to the gate so everyone can trace the ruling.

- For a correction, the volunteer can find the race and heat by car number, compare the recorded and proposed values by lane and confirm the change. If another operator already changed it, the volunteer sees the current result before deciding again.
- For a rerun, the starter can identify the original heat, the affected cars and lanes under the meet's ruling, and the attempt to stage. After the decision, the record shows both attempts and which lane results count. A rerun gives no car an extra scored run.

### T6 · Run two tracks or switch races at lunch

When two crews are working or one track changes races, the track lead needs to identify who is running which race and what was left at the gate so each crew can continue from the right heat.

- With both tracks running heat 3, the Track 1 operator can finish Main heat 3 and call Main heat 4. The Track 2 operator can still record Outlaw heat 3 against its own cars and lanes.
- On one track, the operator can pause Main, see its last recorded result and any unfinished heat, run Outlaw, then return to that unfinished heat or the next scheduled Main heat. Resuming shows the lane assignments before the operator starts the timer.

### T7 · Keep recording when the connection drops

When the internet drops mid-race, the timing operator needs to know whether the finish is safe on this laptop and whether anyone else can see it before clearing the track.

- The prepared laptop can run the local timer, accept manual results and continue to the next heat offline. The operator can distinguish saving, saved on this device and waiting to share. Reopening the event offline shows the saved heat.
- When the connection returns, the operator can confirm the shared result on a second station without entering it again. If sign-in is needed, the operator can finish the active heat and sign in while keeping the local record.

### T8 · Take over on a replacement laptop

When the primary laptop fails after cars have run, the relief operator needs to compare the track crew's account with the spare's records so a heat is neither skipped nor counted twice.

- On the prepared spare, the operator can reopen the event offline and identify the last result it received. They can compare the race, heat and lane assignments on hand with the starter's record before entering anything. A device opening this event for the first time requires a connection and event access.
- If the finish is present, the operator continues from it. If it is absent, they can enter the verified result manually or rerun the affected heat under the race rules. They can identify the next heat after either recovery.
- If the original laptop later supplies a different result, the results volunteer can compare the attempts and confirm which one counts. Standings use one accepted result for each scored run.

## Release 3 · Call cars and show standings on the intended displays

### S1 · Check how the race is scored

Before the first heat, and again when someone asks about a placing, the scorer needs to confirm how the race ranks cars and trace a place to the runs that produced it.

- The scorer can select the agreed scoring rule for each race and see which runs count. Given known finishes, the scorer can check the calculated order against their own tally.
- During racing, standings show which heats have counted and are marked provisional. The scorer can trace a car's place to accepted results, see the effect of a correction or excluded run, and identify a tie that still needs a ruling.

### D1 · Identify the physical display

While setting up the room, the display volunteer needs to match each destination to a real screen so a change intended for staging reaches the people waiting with cars.

- Standing at the finish-line TV, the volunteer can match an identifying name or signal on that TV to the destination they control, even with a second TV connected.
- Before changing anything, the volunteer can check the destination, event, race and content currently shown, or see that the display is unassigned or its current content is unknown.

### D2 · Put Next heat on the staging display

When the crew is ready to call cars, the display volunteer needs to choose the staging display, race and **Next heat** so families know which numbered car to bring to which track.

- With Main heat 3 running and heat 4 being called, the volunteer can preview Main heat 4, its track, car numbers and assigned lanes, then verify those details on the staging display. When the crew calls heat 5, the same display shows the new lineup.
- When Main pauses or has no further heat to call, spectators can see that state. The operator can look up Outlaw while spectators see Main paused, then deliberately assign the staging display to Outlaw for lunch and verify the change.

### D3 · Put Standings on the audience display

During the meet, the display volunteer needs to choose an audience display, race and **Standings** so families know whose placings they are reading and whether racing is complete.

- While the staging TV shows Main's next heat, the awards-room TV can show Outlaw standings. When an Outlaw result changes a placing, the volunteer can verify the revised order on that TV, along with its race, any selected division and whether the placings are provisional or final.
- The volunteer can open the spectator view on the awards TV using only spectator access and check the fields against those approved for the room. The TV offers spectators a read-only view of those standings.

### D4 · Verify what spectators can see after a change

When someone reports the wrong race on a projector, the display volunteer needs to compare the intended assignment to the actual picture so they know what to fix.

- If the awards TV loses its connection while showing Outlaw, a request to show Main is distinguishable from confirmation that Main is visible. The volunteer can identify the last confirmed content and check the physical TV when its state is unknown.
- A spectator view that stops receiving updates identifies its last update. On reconnecting the awards TV, the volunteer can verify its race, content and latest heat or standings against the operator's record.

## Release 4 · Confirm awards and deliver final results

### F1 · Confirm the results for awards

Before reading names, the race lead needs to review outstanding rulings and confirm placings for the right group so the announcer has an official list.

- The lead can account for scheduled heats, including finishes recorded while a track was offline. Missing results, pending reruns and unresolved ties identify the heats or cars to review with the crew.
- After the rulings are recorded, the lead can confirm the placings for each award group. The announcer can distinguish final placings for that race or division from provisional standings in another race still running.

### F2 · Hand off the official results

After awards are confirmed, the pack lead or district recorder needs a usable copy for the people keeping meet records so they can match each placing to the correct car and group.

- The volunteer can choose the race and, where applicable, division or pack, inspect the included fields and export the confirmed results. The recipient can identify the event, race, group and final placings from the copy.
- A district recorder can check two same-name racers against event car numbers and packs. If an authorized correction changes a final placing, the recorder can identify which copy needs replacing and produce the revised results.

### F3 · Publish the results families may see

When the organizer approves sharing, the publication volunteer needs to verify the audience, race and allowed fields before releasing a results link.

- Before releasing a link, the volunteer can inspect exactly what a family would see for the selected race and group, including which racer details are visible and whether the results are final. Confirming placings and publishing them are separate decisions.
- The volunteer can open the shared link as a spectator and confirm the approved results without access to the private event. They can verify what the link shows after an approved correction or withdrawal of publication.

## Assumptions to review

- One volunteer records finishes for a given race at a time, as in the rehearsal. A relief operator takes over that job when a laptop fails.
- For the first UI review, **Next heat** means the heat being called to staging. A display stays with its assigned race until a volunteer changes it. The two TVs above are a review scenario. A pack can use one projector.
- The draft uses provisional and final standings and assumes someone confirms results before awards. Who can make a ruling, confirm results or publish them is open.

## Questions for the pack and district, in priority order

1. **How do you build the schedule at each meet?** How many runs and lanes does each car get? Are there qualifying rounds or finals? What may the starter change for a late arrival, closed lane or car called to both tracks? This sets the schedule review and the next call to staging (T1, T2, T6, D2).
2. **What makes a car ready and eligible for each race?** Which checks, pack or division details, qualifications and exceptions matter, and who can clear a hold? A sample pack roster and district submission would help settle what clerks must match at import and check-in (P3–P6, T1).
3. **What can the finish judge do with a missing or disputed reading?** What evidence is sufficient for manual entry, who may declare a non-finish or order a rerun, which cars run again, and which readings stand? These decisions change the choices at the track and on a replacement laptop (T3–T5, T8, S1).
4. **How do you score and settle ties?** For each race, which times or places count, are any runs dropped, how are non-finishes scored, and how do you settle equal finishes or tied award places? Which groups receive separate awards? These answers define the race rules the scorer confirms and what makes standings final (P1, T4, S1, D3, F1–F2).
5. **What should each physical display do during a normal heat and a break?** Where are the screens and their volunteers, when do you call the next group, and should a screen follow a track through lunch or stay with its race? These answers determine how volunteers assign, identify and verify the displays (T2, T6, D1–D4).
6. **Who receives which results, and when?** Which fields may appear in the room, in the district handoff and on a public link? Who approves final results, publication, corrections and removal, and what file does the district need? This sets the spectator preview, awards handoff and publication decisions (D2–D4, F1–F3).

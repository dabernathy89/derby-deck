# Derby Deck post-MVP user stories (second draft)

## Race day at a glance

| When | What volunteers do | Ready to move on when… |
| --- | --- | --- |
| Before the meet | Set up the event, its dens and its races. Enter or import the roster with car photos. | Every expected racer and car is on the roster with a den. |
| Check-in | Find each arriving car, give it its event number, record its weight and photo, and enter it in races. | Each race has its list of entered cars. |
| At the track | Review the heat schedule, see which heat is on deck, record each finish and fix mistakes. | Every heat in the race has a result. |
| While racing | Show the on-deck heat or the standings for a chosen race on each display. | Each display shows the race and content chosen for it. |
| Before and after awards | Review standings by den, confirm awards, export results and publish what families may see. | The announcer, the district and families each have the results intended for them. |

The rehearsal demonstrated shared numbered cars, separate active heats, simulated and manual finishes, corrections, offline reopening and results reaching a second station after reconnection. These stories build on those behaviors. Role names describe jobs one volunteer might combine at a pack meet. [Rehearsal guide](../README.md) · [Browser rehearsal scenarios](../tests/e2e/rehearsal.spec.ts)

## Decisions that shape every story

- **Races are what volunteers run.** An event can have any number of races, for example Main and Outlaw, or one race per den. Each race runs on one track at a time, so the race day interface shows race names rather than track names. Tracks appear only when the physical equipment matters, for example a timer connection or the number of lanes.
- **Dens group cars for standings and awards.** Every racer belongs to a den. At a district meet, a racer also belongs to a pack. Dens don't change the schedule yet, but standings and awards can be shown for each den.
- **Car numbers are assigned at check-in.** Registration and roster imports record racers and their cars without numbers. The check-in clerk gives each arriving car the next free event number, so packs never submit numbers and numbers can't conflict.
- **Check-in doesn't decide eligibility.** Any car that arrives can be checked in. Each race decides which cars it accepts. A car that doesn't meet Main's standards can still run in a race such as Outlaw.
- **Photos identify cars.** A car can have a photo, taken at registration or check-in. The photo appears wherever volunteers need to recognize the car: check-in, entries, on deck, heat results and standings. A description is optional and supplements the photo.
- **Every laptop continues from the latest shared state.** Any operator laptop that has opened the event can record results offline and picks up where another laptop left off once it has synced. No handoff step is needed. If a result is missing, the operator enters it manually.
- **Results come in whole.** A heat either receives a complete result from the timer or none. Operators enter or correct a heat's result by hand. Derby Deck never starts a rerun by itself.
- **Scoring follows DerbyNet.** Each race scores cars by elapsed time or by finish place, using one of three methods: average of all heats, average after dropping each car's slowest heat, or the single fastest heat. In a place-based race, a place counts like a time (1st = 1, 2nd = 2), and standings show it as points: on a 4-lane track, 1st place earns 4 points. Lower scores rank higher. A car that doesn't finish gets the timer's did-not-finish time, for example 9.999 seconds, and that time counts in its score.
- **Equal scores share a place.** Scores are compared at the precision the race displays, for example 3 decimal places. Cars with equal scores share the place, and the following places are skipped: a tie for 3rd is followed by 5th. There is no tiebreak heat or ruling. Tied cars are listed in alphabetical order by last name.
- **Displays show the latest data.** A display shows the race and content assigned to it and updates by itself. It doesn't make announcements or ask anyone to confirm what it shows.

## Release 1 · Prepare the event and check in cars

### P1 · Set up the event, dens and races

Before the meet, the organizer needs to name the event, list its dens and create its races so volunteers can register racers and enter cars.

- A new event starts with an empty roster. The organizer can add the pack's dens, or at a district meet, its packs and their dens.
- The organizer can create any number of races and set each race's result format (elapsed time or finish place) and scoring method. The race list shows each race's name, result format and scoring method.
- The organizer can set the number of speed awards for each race overall and for each den, with a different number for a particular den if needed, and choose whether a racer can receive more than one award.
- The organizer can choose whether times show 3 or 4 decimal places. Ties are judged at that precision.
- The organizer can set the number of lanes on each track, and which lanes are in use, for the schedule.

### P2 · Register racers and their cars

Before or during check-in, the registration clerk needs to add each racer with their den and cars so the cars can be checked in and entered in races.

- The clerk can find an existing racer or add a new one with their den. They can add a second car to the same racer.
- Each car can have a name, an optional description and a photo. The clerk can take the photo with the device camera or upload one.
- Registration doesn't assign car numbers.

### P3 · Import rosters

When rosters arrive before a district meet, the registrar needs to bring each pack's list into one event without creating duplicate racers.

- Before accepting a list, the registrar sees the racers and cars it would add, with their pack and den. Two Scouts with the same name in different packs stay distinguishable.
- Importing a corrected or repeated list matches existing racers and cars instead of adding them again. The registrar sees which rows would be added, changed or left unchanged.
- An imported list may include car photos. Cars without photos can get one at check-in.

### P4 · Check in a car and assign its number

At the check-in table, the clerk needs to find the arriving car, give it its event number and record its inspection details.

- The clerk can search by racer name or car name and see the racer, den, pack (at district) and car photo.
- Checking in a car assigns the next free event number. The clerk can choose a different free number. A number already in use shows the car and racer that have it.
- The clerk can record the car's weight and take or replace its photo. The weight field shows its unit (oz) as a label that isn't part of the editable value.
- The clerk can see which of a racer's cars are checked in and which are still expected, and list all cars not yet checked in.

### P5 · Enter cars in races

At check-in or before a race's schedule is made, the entries volunteer needs to confirm which cars run in each race.

- The volunteer can enter one car in several races with the same number, or enter two cars of one racer in different races. Each race lists each entered car once.
- For a selected race, the volunteer can see entered cars, checked-in cars not yet entered and withdrawn cars, with each car's photo, number, racer and den.
- After withdrawing car 12 from one race, the volunteer can still find it in the other races it is entered in.
- A district registrar can review a race's entries grouped by pack and den.

## Release 2 · Run a race

### T1 · Generate and review the heat schedule

Once entries are ready, the race operator needs to generate the heat schedule for a race so the crew knows which cars run in which heat and lane.

- For the MVP, every entered car runs once in each lane in use. The operator can review heat order and the lane assignments for each car before racing starts. Other schedule types, such as those DerbyNet offers, can come later.
- When a car is added to or withdrawn from a race after racing starts, the operator sees which upcoming heats would change, or which new heats would be added, before accepting the change. Heats that have already run keep their results.

### T2 · See the heat on deck

As each heat finishes, the race crew needs to see which heat is on deck so the right cars are ready for the next run.

- The race screen shows the current heat and the heat on deck with car numbers, photos and lanes. Cars are already checked in and managed by race volunteers, so the crew doesn't need to mark cars as present.

### T3 · Record a finish from the timer

When the cars cross the line, the race operator needs the timer's result recorded against the right heat.

- Before racing, a test run shows which lanes report from this track's timer. If the timer disconnects, the race screen says so and names the track.
- When the timer reports a result, the operator sees each lane's car and time or place and whether the result is saved on this laptop. Two deliveries of the same reading produce one recorded finish.

### T4 · Enter or correct a result by hand

When the timer reports nothing for a heat, or a judge finds a mistake, the race operator needs to enter the result or correct it so the race record is complete and traceable.

- If a heat has no result, the operator can enter each lane's time or place by hand.
- The operator can correct a recorded result by comparing the recorded and new values for each lane. The heat record shows the original and corrected results, who made the change and when. If another operator changed the result first, the operator sees the current result before saving.
- The operator can choose to run a heat again. The record keeps both runs and shows which one counts.

### T5 · Run several races

When a pack switches races at lunch, or a district runs races on two tracks at once, each operator needs to run their race without affecting the others.

- An operator chooses a race from the event's race list. The race screen always shows which race is being run.
- Two operators on different laptops can run different races at the same time. Recording a heat in one race doesn't change another race's current heat.
- When an operator switches back to a race, the race continues with its next heat that has not run.

### T6 · Keep recording offline and on another laptop

When the internet drops or a laptop fails, the race operator needs to keep recording and continue on another laptop without retyping results.

- A laptop that has opened the event can run the timer, accept manual results and move to the next heat offline. The operator can see whether results are saved on this laptop and whether they have been shared.
- Another laptop that has opened the event continues from the latest shared results. If the last heat's result never reached it, the operator enters that result by hand.
- If two laptops record different results for the same heat, the heat is marked so the operator can choose which result counts.
- If sign-in is needed to share results, the operator can keep recording, and pending results stay on the laptop.

## Release 3 · Standings and spectator displays

### S1 · Check the standings for a race and den

During racing and before awards, the scorer needs to see how cars rank in a race overall and within each den, and trace a place to the heats that produced it.

- Standings for a race can be shown for all cars or for one den. They show how many heats have run and are marked provisional until every heat has a result.
- The scorer can open a car's standing and see each of its heat results, including corrected results and runs that don't count.
- Standings until every heat has run use the heats each car has run so far.
- The race's result format and scoring method are set when the race is created. Changing the scoring method recalculates the standings.

### D1 · Add and identify displays

While setting up, the display volunteer needs to add each TV or projector and tell them apart.

- Opening the display link on a TV shows a short code. The volunteer adds the display by entering that code and giving it a name, such as “Gym projector”.
- Each display shows its name in a corner so volunteers can match it to the operator list.
- The display list shows each display's name, assigned race and content, and whether it is connected.

### D2 · Choose what a display shows

During the meet, the display volunteer needs to choose a race and **On deck** or **Standings** for each display.

- The volunteer chooses a race from the event's race list and the content to show. Standings can show all cars or one den.
- The display updates by itself when a new heat is on deck or a result changes the standings.
- Each display stays on its race until someone changes it. Two displays can show different races, or the same race with different content.
- When a race has no heat on deck, the display says the race is between heats or finished.

### D3 · Know when a display is out of date

When a display loses its connection, spectators and volunteers need to know the picture may be out of date.

- A display that stops receiving updates shows the time of its last update.
- The display list shows when each display last connected.

## Release 4 · Awards and results

### F1 · Confirm awards by den

Before awards, the organizer needs to confirm the places for each award group so the announcer reads an official list.

- Award groups can be a race overall or a race within one den. The organizer sees which groups still have heats without results.
- Cars that share an awarded place each receive that award, labeled as a tie, and the tie uses one award place. For example, with 3 awards and a tie for 2nd, four cars receive awards.
- If a racer can receive only one award, an award they have already won passes to the next car in that group.
- The organizer confirms each group when its places are settled. The announcer view lists confirmed places for each group and shows which groups aren't confirmed yet.

### F2 · Export results

After awards, the pack lead or district recorder needs a copy of the results for their records.

- The volunteer can export a race's results for all cars, by den, or at district by pack. The file shows the event, race, group, places, car numbers, racer names and times.
- If a correction changes a result after export, the volunteer can see which exported files are out of date and export them again.

### F3 · Publish results for families

When the organizer approves sharing, the publication volunteer needs to publish the results families may see.

- Before publishing, the volunteer previews the family results page for each race as it will appear on a phone. Confirming awards and publishing results are separate steps.
- The family page shows only the fields the organizer allows. The volunteer can publish a correction or withdraw published results.

## Assumptions to review

- One operator records results for a given race at a time.
- **On deck** means the next heat to run after the current heat.
- Displays use a web link opened in a browser on the TV or a connected computer.

## Questions for the pack and district, in priority order

1. **Who receives which results, and when?** Which fields may appear on room displays, in exported files and on the family page? Who confirms awards and approves publication? (D2, F1–F3)
2. **Which other schedule types do you need after the MVP?** For example, DerbyNet's schedule options or separate rounds for each den (T1).

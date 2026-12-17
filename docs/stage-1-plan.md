# Stage 1 plan: Taksówka w Starachowicach

Agreed with the owner on 2026-12-16 after a kill / fix / pivot review. v2 (WebGPU graphics rebuild) is archived: it was slower than v1, lagged on phones and did not change how driving feels. Stage 1 builds on v1 on the `v3` branch, served at `/v3/`.

## Decisions

- **Purpose:** local pride and fun first. Money only if it takes off.
- **Player:** Starachowice locals, on phones. Phone performance is a hard requirement.
- **Tech:** stay on the browser, TypeScript and Three.js. The ceiling is the phone, not the stack.
- **Look:** "faithful, not fancy". Real colours and shapes, like Lelewela. No expensive shading.
- **Game:** a taxi job in the real town. Voiced residents ask to go to real places. Fares, tips, złoty, cars to buy.
- **Competition:** asynchronous first (route leaderboards, "Taksówkarz tygodnia", ghost cars, "Pobij mnie" links). Live rivals come in stage 2.
- **Driving feel:** the agent builds a `?tune` slider panel and 3 presets. The owner and friends tune it on phones. Agents never change driving numbers without the owner's approval.
- **Cars:** a CC0 low-poly pack (Kenney or Quaternius), recoloured. A custom Maluch later, as an unlock.
- **Multiplayer:** kept as it is. Reachable from a "Graj ze znajomymi" button. Security fixes and private rooms are parked.
- **Measurement:** an anonymous, cookie-less counter on the Cloudflare relay.
- **Budget:** no fixed cap. Every expensive step states its cost first. Spending grows only after a gate passes.

## Step 0: taxi demo (now)

A minimal demo for the owner to judge the direction. Not polished.

- The yellow taxi is parked next to where v1 spawns you (Wysockiego), marked on the radar and the map. Getting in starts the jobs; getting out cancels the ride. The start menu is v1's, so the game is unchanged for anyone who ignores the taxi.
- A resident waves you down and names a real place. 3–5 destinations, an arrow, a timer.
- On arrival: fare plus a speed tip, a voiced thank-you, a złoty counter. Then the next passenger.
- Out on purpose: new cars, tuning panel, shop, saving, leaderboards, analytics, phone optimisation. Driving stays as it is.

**Gate:** the owner and 2–3 friends play on phones. "Do I want one more ride?" Yes → stage 1a. Lukewarm → try an equally small "Kurs dnia" demo (one route a day, town leaderboard). No → stop.

## Stage 1a: friends test (after a yes)

Phone check on real devices (under 10 s to drive, 30+ fps), CC0 cars, tuning panel and presets, a shop with 3 cars, saving, the analytics counter. Fix the v1 bug where a car wedged against traffic or parked cars can move neither forward nor reverse (the owner approves the fix, as it touches driving).

### Car shop (agreed 2026-12-16)

- **What you buy:** better taxis. The sedan taxi is free. For sale: city car 300 zł (tighter turns), SUV 900 zł (heavy, stable), sports car 2500 zł (fastest). All are taxi-yellow with the TAXI sign. Faster cars earn bigger speed tips.
- **The SUV has no driving numbers yet.** Start it between the sedan and the pickup; the owner sets the final numbers with `?tune`.
- **Where:** a "Komis" at the real car mechanic Auto Tech on Jelenia (51.02991, 21.06046; game point about [908, -279], OSM building 489610855). It is shown on the radar and the map. The Komis is also the garage: you choose which owned taxi waits at the start spot.
- **How players find it:** a hint after the first paid ride, and a goal line on the taxi screen ("Do miejskiego: 240 / 300 zł").
- **Saving:** złoty and owned cars in the browser (`localStorage`), one save per site so `/` and `/v3/` do not share.
- **Multiplayer:** each player's world has its own parked cars, so nobody can take your taxi. Other players see your real model, yellow with the TAXI sign.

**Built (stage 1a).** The save lives in `src/save.ts`, under a key that includes the deploy base. `?cash=3000` sets the złoty for testing and is removed from the address; it is dev-only since stage 1b PR 1 (see "Stage 1b design"). The Komis geometry is derived from the building's wall facing the nearest street (`src/komis.ts`), and its panel is `src/shop.ts`. Kup also selects the car, and Kup or Wybierz parks it in front of the Komis straight away, no reload; after a reload the chosen taxi waits at Wysockiego again (positions are not saved). Other players learn your car from `carModel` and `taxi` on the `pose` message; older clients ignore both, and a missing `carModel` means a sedan.

### Phone controls (agreed 2026-12-16)

One stick for walking and driving was "very annoying" on phones. In a car, steering moves to a strip on the left thumb and gas, brake and handbrake to buttons on the right. The camera zooms out with speed. Buttons carry words and show only when useful. See `docs/phone-controls.md`.

### Kamil's shop (after the car shop)

- **Errand rides:** a passenger asks you to stop at Kamil's on Lelewela, buy something and deliver it. Bigger fare.
- **Pocket boosts** bought from Kamil, used when you choose, pocket holds 3: Kawa (double speed tips for the next 3 rides), Drożdżówka (softer timer for one ride).
- Kamil's permission is already on the pre-launch list; building this for the private friends test is fine.

**Built.** Kamil's shop panel opens on foot with E beside him (`src/kamilShop.ts`); the pocket and the running boosts are in `src/pocket.ts`; rules and prices are in `src/boosts.ts` and `src/fares.ts`; the save carries `pocket`, `kawa` (rides left), `bun` and `shopHinted`.

- **Prices:** Kawa 14 zł, Drożdżówka 5 zł. The price is what the boost earns back: at today's fares (a short ride pays 11–20 zł, the long ride to Lubianka about 80 zł; a tip is at most 60% of the fare) a driver finishing at three quarters of the par time earns about 5 zł of extra tip per ride from Kawa, so 14 zł is back within 3 rides, and about 5 zł once from Drożdżówka. Dearer boosts would not pay back. Both are constants in `src/boosts.ts`.
- **Boosts change tips and par time only.** Kawa doubles a tip that exists; Drożdżówka makes the par time 1.5 times longer. A boost counts when a ride is paid, so one used mid-ride counts for that ride. A running boost is not used up by a second one: the item stays in the pocket.
- **Errand rides:** about 1 in 4 rides, never the first of a session, only when pickup and destination are more than 100 m from Kamil's stop. Fare is 1.5 times a normal ride of the same length. Par is the route through the stop plus 8 s for the stop. The stop is on Lelewela street (Kamil stands on a footway 16 m from it); stopping there for a second buys the item. The player fronts the item's price (up to what they have) and the passenger pays it back at the drop-off; stopping the taxi mid-ride refunds it.
- **Test shortcut:** `?errand` makes every errand-eligible ride an errand.
- **Voices:** Kamil's shop lines are `shop` in `src/actors.ts` and are voiced like his others. The errand request is text only, like the other passenger lines.

**Gate:** 3 of 5 friends come back by themselves on 3+ different days within a week.

## Stage 1b: local launch

Leaderboards, ghosts, "Pobij mnie" links, the pre-launch list, then posts in 2–3 Starachowice Facebook groups.

**Gate (2 weeks after posting):** 300+ players, 15%+ return on another day, median session 5+ minutes. Pass → stage 2 (live rivals, private rooms, Maluch, more jobs). Fail → stop, or move to a fictional town.

**Order changed on 2026-12-17.** The owner decided to build 1b competition now, before the friends test. The friends test (gate under Stage 1a) therefore runs with leaderboards included. Both gates stay; the 1b gate moves later and is measured by the counter below.

### Stage 1b design: Kurs dnia (agreed 2026-12-17)

Settled in a design session with the owner. Smallest version that makes people come back; each line below is a decision, not an option.

**What is ranked**
- **Kurs dnia:** one route a day, the same for everyone. The day runs midnight to midnight, Warsaw time. The server's clock decides the day and rejects a run for any other route.
- **Route:** always starts at Wysockiego (`estateStart`). The destination rotates by date through 7 routes (a weekly rhythm, short on weekdays, long at the weekend; changed from "5 taxi places" by the owner on 2026-12-17, because Wysockiego is the start and Lelewela is only 145 m away). The route comes from the date alone; the server picks nothing.
- **Run:** the player is placed in their chosen taxi at the start with a 3-2-1 countdown. No passenger, no fare, no tip, no złoty. Unlimited tries; the best time counts. Traffic is random (`Math.random` in `src/traffic.ts`), so retries even out luck.
- **Cars:** one board for all cars, with the car shown next to each time. Faster cars win, which gives the shop a reason to exist. Boosts (Kawa, Drożdżówka) change tips and par only, so they can never change a ranked time.
- **Board:** today's top 10, the player's own row, and yesterday's winner on one line. One row per player per day.
- **Parked:** weekly "Taksówkarz tygodnia", all-time board, per-car boards, live rivals.

**Piotr, the way in**
- A new NPC, Piotr, sits on a bench in front of the building next to Kamil's shop on Lelewela (`bench` per stair in `src/lelewela.ts`, the two nearest Kamil are about 9 m away, one on each side). PR 2 put him on the east one (the owner's map pin) and the owner confirmed it.
- He is the only place to start a Kurs dnia (E to talk, like Kamil). He is marked on the radar and the map and gets a first-visit hint. There is no start-menu shortcut: his bench is about 145 m from the spawn. If the counter shows many first visitors never start a run, add a shortcut later.
- A "Pobij mnie" link skips Piotr and goes straight to the countdown.
- **Personality:** a young, car-obsessed lad. He knows everything about mechanics and loves any car, but he is not clever and speaks rough, broken Polish with no schooling: wrong words for parts, sentences that trail off. He is invented, not based on a real person. Catchphrases from the owner: "Panie kochany", "na chłopski rozum", "Faceta to musi być czuć", "A iiidź Pan". The owner may remember more before PR 2. Piotr reads out yesterday's winner and the player's best.
- **Voice:** voiced now with the current pipeline (`docs/voices.md`: a new `CAST` entry and a new `people` entry in `src/actors.ts`; "iiidź" needs a spoken form in `SAY`). He joins the pre-launch re-voice list.

**Server (Cloudflare, same Worker as the relay)**
- **Where:** a second Durable Object (`Board`) with SQLite storage in the existing Worker. KV is slow to update and wrong for a live ranking; D1 is a separate database for no gain.
- **Cost:** $0. The free plan has SQLite Durable Objects with 100,000 requests a day, 100,000 database writes a day and 10 ms CPU per request (checked 2026-12-17). 300 players a day is about 5% of the request limit, and the path check takes about 1 ms. If a spike passes the limit, the paid plan is about $5 a month. Multiplayer messages already count on the same Worker.
- **Existing relay:** one Durable Object `Room`, one room per path (`/v1`, `/v2`), origin allowlist (the live GitHub Pages site, localhost, `null`), client ids made by the client and trusted. The board endpoints are plain HTTP on the same Worker with the same origin allowlist. The origin check is a speed bump, not security.
- **Identity:** no accounts. The first finished run creates a random player id kept in `localStorage` next to the save. Clearing browser data makes a new player. The board has one row per id per day.
- **Names:** typed by the player, no filter (owner's decision; the risk of a rude name in a Facebook-group launch is accepted). Names go through the existing `cleanName` (control characters stripped, 16 characters) and are always shown as plain text, never as HTML. One way for the owner to delete a row by hand (a Worker command).
- **Cheat check:** the client records its path at 4 samples a second (x, z, heading) and sends it with the claimed car and time. The server checks: the path starts at the start spot and ends in the destination zone; speed between samples never passes the claimed car's top speed; the duration equals the claimed time. A full replay is not possible (random traffic, driving runs in the browser). A forged plausible path can still get through; the ghost makes an absurd one visible. Removing `?cash` stops honest players stumbling on a free sports car; it is not security, because `localStorage` can be edited.
- **Limits:** a path over about 8 KB is rejected, and submissions have a rate limit per player id.
- **Failure:** if a submit fails, the run stays in the save and is retried the next time the game opens, the same day. The game itself never depends on the server.
- **Retention:** each player's best path per day, and the board rows, are kept 7 days, then deleted. A path is about 3 KB (4 samples a second over about 90 s), so about 1 MB a day at 300 players.
- **`?cash`:** works in dev builds only (`import.meta.env.DEV`). `?errand` stays: it cannot change a Kurs dnia time.

**Ghosts and "Pobij mnie"**
- **Ghost:** you race the player just above your best time. At #1 you race your own previous best. With no time yet, no ghost on the first run.
- **Link:** `/v3/?beat=<short run id>`. The id names the sharer's best run of that day. It holds no personal data, only a nickname and a time. It works for 7 days. The friend plays that route with that ghost and a banner "Pobij Kasię: 1:12,4", and finishes with "Wygrałeś o 2,3 s" or "Brakło 0,8 s". The friend's time goes on the board only if that route is today's route.
- **Sharing on a phone:** the Web Share API (the phone's own sheet: Messenger, Facebook, SMS, WhatsApp). On desktop, "Kopiuj link".
- **Preview:** one fixed card ("Pobij mnie na Kursie dnia"). A per-link picture needs the Worker to serve HTML; not in the first version.

**Counter (anonymous, no cookies, no id ever sent)**
- The device keeps three small flags in `localStorage`: first-seen day, whether its return was already reported, last-visit day. No identifier.
- **new:** one ping per device, ever, on first load. The sum is "players" (gate: 300+).
- **return:** one ping per device, ever, the first time it comes back on a later day. return ÷ new is the return rate (gate: 15%+).
- **visit:** one ping per device per day, for players per day.
- **session:** active seconds on the page (hidden time excluded), sent when the page is hidden or closed. The server keeps a histogram in 10-second buckets, which gives the median (gate: 5+ minutes). **Session rules (settled in PR 1, tested in `src/counter.test.ts`):** the clock runs only while the page is visible, and at most 15 s counts between two clock reads, so a laptop asleep with the tab open does not log hours. A phone may never run code again once a page is hidden, so a report goes out at every hide, not only at the end. Hidden for up to 5 minutes (Messenger, a call, a lock screen) does not end the session: when the player hides again, the new report carries the earlier length (`was`) and the server moves the session from the old bucket to the new one, so it is counted once. Hidden for longer than 5 minutes ends it; the next show starts a new session from zero. Under 3 seconds of play is not a session. Dev servers never ping the live relay, and a browser with `localStorage` blocked sends no new / return / visit pings (it could not be told from a new player), only sessions.
- The server stores only sums. Clearing browser data or using private mode counts as a new player; accepted.

**Built (PR 1, server).** The code is `src/kurs.ts` (route table, day, path codec, cheat check; imported by the game and the Worker), `src/counts.ts` and `src/counter.ts` (counter), `relay/src/board.ts` (the `Board` Durable Object's storage and HTTP) and `relay/README.md` (endpoints, deploy, the owner's commands). What PR 2 and 3 need to know:
- **Routes:** `routeOn(day)` is the date's day number modulo the length of the table in `src/kurs.ts`: 7 routes, so each falls on a fixed weekday. Road distance from the start: Thursday Galaktyka 2 (620 m), Friday Zapora (1.6 km, the dam bus stop), Saturday Lubianka (2.4 km), Sunday Brzeg zalewu (2.1 km, a road end 20 m from the lake), Monday Kościół MBNP (300 m), Tuesday Poczta Polska (470 m), Wednesday Smugowa (1.1 km). The owner asked for short, medium and long routes, lakeside ones included, and nothing too short (Lelewela, 145 m, is left out). Every end was checked against the game's collision and road graph (`kurs.test.ts`). The names and spots are a first pick for the owner to review. Append new routes only; inserting or reordering changes which route a date gets. A run is accepted for today's route, or for yesterday's in the first 10 minutes after midnight (filed under yesterday).
- **What the client sends** to `POST /board/submit`: `{ player, name, car, route, ms, path }`. `player` is the random id (8–40 characters of `A-Za-z0-9_-`, for example `crypto.randomUUID()`); `car` is a taxi id (`sedan`, `city`, `suv`, `sports`); `route` is the route id; `ms` is the whole-millisecond time. `path` comes from `encodePath` in `src/kurs.ts`: samples at 0, 250, 500 ... ms from "go", plus one last sample at the finish instant. The server checks that the last gap contains `ms`.
- **Run mode must follow the checks:** start within 5 m of Wysockiego, finish within 7.5 m of the destination (the in-game zone is 6.5 m), and never move faster than the car's top speed between samples. `unstick()` in `src/car.ts` teleports the car, which the speed check rejects, so the run mode must not call it (offer a restart instead). A run longer than about 5 minutes does not fit the 8 KB limit.
- **Submit only a new best** (the server keeps the best anyway); on 429 wait `Retry-After`; on 422 `wrong-route` the day changed, so drop the run. The row keeps one id per player per day, so a `?beat=` link follows the sharer's current best.
- **Not built:** a per-IP limit (carrier networks share addresses, so it would punish launch-day players) and any name filter.

**Built (PR 2, game).** Pure rules, all tested: `src/kursRun.ts` (countdown, clock, 4 Hz path recorder, exact finish crossing), `src/kursSubmit.ts` (saved record, submit and retry rules, reply classes), `src/kursBoard.ts` (what the offer and result screens show). The DOM and three.js layer is `src/kursMode.ts`, the fetches are `src/kursNet.ts`, and Piotr's bench is `src/piotr.ts`. What PR 3 needs to know:
- **Piotr** sits on the east bench `[1268.4, -939.7]` of Lelewela 3a (the owner confirmed it; the west bench is `[1255.9, -934]`, one line in `piotr.ts`). He is `people` index 9 (`seated`), placed on the real seat, left out of walker chat and knocks, and a walker may not take his half of the bench. Voice index 9 follows `CAST`.
- **Voiced lines are generic.** His greetings, and his reaction lines under `kurs` (`record`, `slower`, `podium`), are fixed text so they can be pre-rendered. Yesterday's winner and the player's best are shown as text, because a name cannot be pre-voiced.
- **The run** uses simulated game time (the clamped frame steps), so the path does not depend on frame rate. The car is held on the line during the 3-2-1; `unstick()` is ignored in a run and **Backspace restarts** it. The player gets the selected taxi at `START`. `?errand` and boosts do not apply, and no złoty change. A run past 5 minutes ends with a message.
- **Saved record** lives in `localStorage` under `starachowice:kurs:<base>`: random player id, name, today's best, a pending run to retry (same day only), and `hinted`. Only a new best is sent. A `?tune` run is shown, never stored or sent.
- **Dev guard:** a plain `npm run dev` never calls the live board; set `VITE_RELAY_URL` (see `relay/README.md`) to test against a local Worker. A DEV-only `window.__car` and `car.debugTo` exist for browser tests and are tree-shaken from the build.
- **Not built:** ghosts, `?beat=` and the share button (built in PR 3, below).

**Built (PR 3, ghosts and Pobij mnie).** Pure rules, all tested: `src/ghost.ts` (parse a stored run, the pose at any moment, whose run to race, the margin text) and `src/kursBeat.ts` (the `?beat=` parsing, the share link, the banner and the messages). The game layer is in `src/kursMode.ts` (`summon`, `moveGhost`, `link`, the share button), the fetch is `getRun` in `src/kursNet.ts`, and the see-through car is `remoteCar(..., ghost)` in `src/car.ts`. No change to `relay/` was needed: board rows already carry the run id, and `GET /board/run/<id>` returns the name, car, time, route and path. What to know:
- **Whose ghost:** the player just above the player's best today; at #1 their own best (the row on the board, so the run before this one). With no time yet, none. The board shows only the top ten and the player's own row, so a player ranked below 11th races #10, the nearest run the board shows. An exact "the one just above" for them needs a field on `GET /board` (a server change, not made).
- **Sync:** the ghost follows the run clock (`KursRun.ms`, simulated time), interpolating the 4 Hz samples; it appears at "go", stays 2 s at the finish, and never collides, casts a shadow, or touches the run or the recorded path. Wheel spin and steering come from the path's own speed and turn. The run is fetched when a try begins (cached by run id and time) and may arrive during the 3-2-1 or later; a late ghost joins at the right place.
- **Link:** `<base>?beat=<run id>` (`beatLink` uses the page address and `BASE_URL`). The ids are the server's 8–32 lowercase letters and digits; anything else is a "bad link". A friend sees the start panel as usual, then goes straight to the countdown on the run's route (no Piotr), with the banner "Pobij Kasię: 1:12,4" in the HUD. A plain first name ending in -a is put in the accusative; any other name reads "Pobij gracza <name>: …". The address is cleaned of `beat` once the game starts. An expired, unknown, bad or unreachable link shows a message and leaves a normal start. A plain dev server (no local relay) says the challenge does not work in that build.
- **Tries after a challenge:** "Jeszcze raz" and "Od nowa" keep racing the same run; leaving (Zamknij, Zakończ, Piotr) ends the challenge.
- **The friend's time:** goes on the board only when the route is today's route (`routeId()`); then it is stored and sent like any run. Otherwise the result says it does not count, shows no board, and stores and sends nothing. A run older than a day has the same route as today only when it is exactly 7 days old.
- **Result:** one line under the time, "Wygrałeś o 2,3 s" or "Brakło 0,8 s" (tenths, never 0,0; equal times are "Remis!"), and "Duch: <name> • <time>" under it. It shows for every ghost, not only for a link.
- **Share:** a button on the result screen once the board has the player's own row (`board.me.id`). On a touch screen with the Web Share API it opens the phone's share sheet (`title`, `text` "Pobij mnie na Kursie dnia", `url`); elsewhere it reads "Kopiuj link" and copies, or prints the link to copy by hand. The preview card is fixed: `og:title` "Pobij mnie na Kursie dnia" and a one-line description in `index.html`, no picture.
- **Names** from the server are cleaned again and shown with `textContent` only. A DEV-only `window.__kurs` (the Kurs dnia handle, tree-shaken from the build) opens Piotr's offer for scripted tests.

**PRs** (one thread and one named worktree each; only one has open questions at a time)
1. **Server, about 1–2 hours of agent time.** The `Board` Durable Object, the submit endpoint with the path checks, the board read, the counter endpoints and client pings, the rate limit, the delete-a-row command, `?cash` dev-only. Testable with `curl` alone. The owner deploys with their own Cloudflare login.
2. **Kurs dnia in the game, about 3 hours.** Piotr (bench, personality, voice, radar and map marker, first-visit hint), the run (countdown, start and finish zones, daily route by date, 4 Hz path recording), the result screen with the board, name entry and submit, retry on next open.
3. **Ghosts and Pobij mnie, about 1–2 hours.** Ghost playback of the player above you, `?beat=` links, the Web Share button and the result banner.

Order: 1, then 2, then 3. Cost in money is $0 apart from the owner's time; voice rendering runs locally.

## Pre-launch list (before any public post)

- Kamil is based on a real person: ask him for permission. If he says no, rename him, move him off the exact address and tone down the lisp.
- Re-voice the 9 characters with consenting locals (friends, family). Today's voices are clones of LibriVox readers.
- Remove the 12 hot-linked radio streams.
- Replace the Lelewela shop-sign photo (`src/lelewela-3a.webp`) with a drawn version.
- Rename real brands (Żabka, Carrefour, Rossmann and others) to fictional ones. Streets, buildings and landmarks stay.
- Add a credits screen (OSM, car pack, voices).
- Decide on the public multiplayer room: anyone from the post can join, and the relay trusts client IDs.
- Re-voice Piotr with a consenting local, together with the other 9 characters.
- Rude names: the board has no name filter (accepted on 2026-12-17). Re-check this before the first post; the owner can delete a row by hand.
- Add one line about the anonymous counter to the credits screen (what it counts, that it stores no id).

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

**Built (stage 1a).** The save lives in `src/save.ts`, under a key that includes the deploy base. `?cash=3000` sets the złoty for testing and is removed from the address; take it out before leaderboards exist. The Komis geometry is derived from the building's wall facing the nearest street (`src/komis.ts`), and its panel is `src/shop.ts`. Kup also selects the car, and Kup or Wybierz parks it in front of the Komis straight away, no reload; after a reload the chosen taxi waits at Wysockiego again (positions are not saved). Other players learn your car from `carModel` and `taxi` on the `pose` message; older clients ignore both, and a missing `carModel` means a sedan.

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

## Pre-launch list (before any public post)

- Kamil is based on a real person: ask him for permission. If he says no, rename him, move him off the exact address and tone down the lisp.
- Re-voice the 9 characters with consenting locals (friends, family). Today's voices are clones of LibriVox readers.
- Remove the 12 hot-linked radio streams.
- Replace the Lelewela shop-sign photo (`src/lelewela-3a.webp`) with a drawn version.
- Rename real brands (Żabka, Carrefour, Rossmann and others) to fictional ones. Streets, buildings and landmarks stay.
- Add a credits screen (OSM, car pack, voices).
- Decide on the public multiplayer room: anyone from the post can join, and the relay trusts client IDs.

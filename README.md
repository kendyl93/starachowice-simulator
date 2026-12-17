# Starachowice

**Play it here: https://kendyl93.github.io/starachowice-simulator/**

This is an early, evolving project. The current scope covers Osiedle Południe and Zalew Lubianka; more of the city will be added over time. Graphics, animations and sound are rough and not a final look — expect visible placeholders and rough edges. It'll get better step by step.

Play at https://kendyl93.github.io/starachowice-simulator/ in a browser with WebGL 2. No API keys are required for single player. For development use Node 22.12+ and run `npm ci` followed by `npm run dev`. Run `npm run build` to type-check and produce the static site in `dist/`.

Move with WASD, drag the mouse to look around, hold Shift to sprint or boost, jump with Space, and press E to summon or dismount the scooter. Walk up to a parked car ("E — wsiądź") and press E to drive it: W accelerates, S brakes and then reverses, A and D steer, Space is the handbrake, and E gets you out beside it. The car stays where you leave it. On touch screens the stick steers and works the pedals, the E button gets in and out, and the jump button is the handbrake. Approach a resident and press F. Passers-by walk the OSM footways and sidewalks, wait at the kerb for cars, sit on estate benches and stop for a chat when you are close enough to hear. M opens the map with separate lake and estate views and six quick-travel stops; H opens the controls; Esc pauses or closes a dialog.

You start on ul. Piotra Wysockiego. The blue 2.63 km route follows the street network via al. św. Jana Pawła II, Żytnia, Południowa and Wagnera to the upper pier. The G markers indicate food stops. To race pani Krysia directly, press M and choose **Molo**. The course descends the stairs to the lower marina. Fast travel and getting into cars are disabled during the race.

OSM supplies building footprints, the reservoir outline, streets, paths, parking areas and piers. The block models use floor counts and addresses where available. Elevations, façade details, landscaping and seasonal food stalls are interpretations, not a surveyed replica. The map covers the reservoir and the Południe area, not the entire city.

**M → Lelewela** takes you to number 3. The four custom blocks follow OSM footprints and 12 staircase nodes. Roof runs, garage approaches, lawns and parking rows were compared with [GUGiK orthophotography](https://www.geoportal.gov.pl/pl/dane/ortofotomapa-orto/) and the [Wanacja cooperative’s maintenance report](https://wanacja.pl/wp-content/uploads/2021/10/Sprawozdanie-za-2020.pdf). The [local gallery](https://wanacja.pl/?page_id=18) informed the architectural style; current paint, exact window patterns and individual garage assignments are estimates.

**Multiplayer.** Pick **Graj z innymi** on the start screen, enter a name (1–16 characters) and press **Dołącz**. Everyone who does lands in one shared room and sees the others walking, riding the scooter or driving, with their names above their heads. The radar shows each one as an arrow in their jacket colour pointing where they face, pinned to the rim when they are out of range so you can head towards them; the map (M) adds their names. **Tab** (or the **Online** counter) shows who is there, who hosts, what they are doing and how far away: hold Tab to peek, tap it to keep the list open, Esc closes it, and **Wycisz** hides one player's chat for you only. **T** opens the chat: Enter sends, Esc cancels, up to 200 characters and one message per second; messages also appear above the sender's head. Every player connects to a small relay (a Cloudflare Worker in `relay/`) over one WebSocket, so it works on any network, mobile data included. Multiplayer needs an internet connection. The first window in the room is the host and answers newcomers with the player list; if it leaves or goes silent for 15 seconds, the next one takes over. Pedestrians, traffic, buses and their small talk are shared: one window, the *world keeper*, runs them around every player and sends a snapshot ten times a second, and the others draw those snapshots. The host keeps the world while its tab is in front; when the keeper leaves or hides its tab, the next player carries on from the last snapshot. Knocking people over with your car and what residents say to you in the F dialog reach everyone too. If joining takes longer than 8 seconds the game continues in single player, and **Graj sam** is unchanged. Add `?local` to the address (`.../starachowice-simulator/?local`) to play between windows of the same browser without any network, which helps when testing on one machine without the relay.

Sound starts on first input; on an iPhone that has to be a tap, and the speaker button blinks until then. Every resident has their own voice, and pedestrians speak with the voice of the resident they are modelled on. Lines are pre-rendered MP3s in `src/voices/`, made with [Chatterbox Multilingual](https://github.com/resemble-ai/chatterbox) (MIT) cloning public-domain LibriVox readers from [Multilingual LibriSpeech](https://huggingface.co/datasets/facebook/multilingual_librispeech) (CC BY 4.0). After editing dialogue, run `scripts/voices/render.py` (setup in its header) to render the new lines; until then they borrow the recording of the other voice of the same sex, or an installed Polish system voice. Voices are panned towards the speaker with a faint street echo. Web Audio generates fresh rolling and wind noise, brief motor sound under acceleration, an engine whose pitch follows the revs when you drive, and wheel impacts on the pier. Use the speaker button to mute.

Visual references: [City of Starachowice, Port Lubianka](https://starachowice.eu/pl/dla-mieszkanca/inwestycje-miejskie/inwestycje/artykuly/port-lubianka.html), [Architektura i Biznes, the two-level pier and pavilions](https://www.architekturaibiznes.pl/odnowiony-zalew-lubianka,32750.html) and [Diocese of Radom, MBNP church](https://diecezja.radom.pl/starachowice-parafia-pw-mb-nieustajacej-pomocy/). No reference photos are embedded.

## Map data

`src/lubianka.json` is derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `npm run map` refreshes that snapshot from the OpenStreetMap API. This is optional: the game itself makes no external map requests. After refreshing, run `node scripts/check-map.mjs` and verify resident and travel locations in-game.

## Credits

- **Cars:** [Car Kit](https://kenney.nl/assets/car-kit) by [Kenney](https://www.kenney.nl), [CC0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain). Six of its models are baked into `src/cars.glb` by `scripts/cars/build.mjs`; the pack's licence text is kept in `src/cars-license.txt`.
- **Map data:** © OpenStreetMap contributors, see above.

## Relay

`relay/` is the multiplayer relay: one Cloudflare Worker with one Durable Object holding the room. It runs on Cloudflare's free plan.

- Run it locally: `cd relay && npm install && npm run dev`, then start the game with `VITE_RELAY_URL=ws://localhost:8787/v1 npm run dev`.
- Deploy it: `cd relay && npx wrangler login && npm run deploy`. If the address it prints changes, update `RELAY` in `src/relayRoom.ts`.
- Allowed page origins are listed in `allowed` in `relay/src/index.ts`; add new ones there if the game moves.
- The same Worker also holds the Kurs dnia board and the anonymous counter (the `Board` Durable Object). Secrets, endpoints and the owner's delete-a-row command are in `relay/README.md`.

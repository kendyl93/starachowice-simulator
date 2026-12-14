# Starachowice

**Play it here: https://kendyl93.github.io/starachowice-simulator/**

This is an early, evolving project. The current scope covers Osiedle Południe and Zalew Lubianka; more of the city will be added over time. Graphics, animations and sound are rough and not a final look — expect visible placeholders and rough edges. It'll get better step by step.

Open `Lubianka.html` directly in a desktop browser with WebGL 2. No server, network connection or API keys are required. For development use Node 22.12+ and run `npm ci` followed by `npm run dev`. Run `npm run build` to type-check and produce the static site in `dist/`, then `node scripts/offline.mjs` to regenerate the standalone game.

Move with WASD, drag the mouse to look around, hold Shift to sprint or boost, jump with Space, and press E to summon or dismount the scooter. Walk up to a parked car ("E — wsiądź") and press E to drive it: W accelerates, S brakes and then reverses, A and D steer, Space is the handbrake, and E gets you out beside it. The car stays where you leave it. On touch screens the stick steers and works the pedals, the E button gets in and out, and the jump button is the handbrake. Approach a resident and press F. Passers-by walk the OSM footways and sidewalks, wait at the kerb for cars, sit on estate benches and stop for a chat when you are close enough to hear. M opens the map with separate lake and estate views and six quick-travel stops; H opens the controls; Esc pauses or closes a dialog.

You start on ul. Piotra Wysockiego. The blue 2.63 km route follows the street network via al. św. Jana Pawła II, Żytnia, Południowa and Wagnera to the upper pier. The G markers indicate food stops. To race pani Krysia directly, press M and choose **Molo**. The course descends the stairs to the lower marina. Fast travel and getting into cars are disabled during the race.

OSM supplies building footprints, the reservoir outline, streets, paths, parking areas and piers. The block models use floor counts and addresses where available. Elevations, façade details, landscaping and seasonal food stalls are interpretations, not a surveyed replica. The map covers the reservoir and the Południe area, not the entire city.

**M → Lelewela** takes you to number 3. The four custom blocks follow OSM footprints and 12 staircase nodes. Roof runs, garage approaches, lawns and parking rows were compared with [GUGiK orthophotography](https://www.geoportal.gov.pl/pl/dane/ortofotomapa-orto/) and the [Wanacja cooperative’s maintenance report](https://wanacja.pl/wp-content/uploads/2021/10/Sprawozdanie-za-2020.pdf). The [local gallery](https://wanacja.pl/?page_id=18) informed the architectural style; current paint, exact window patterns and individual garage assignments are estimates.

Sound starts on first input. The game plays local synthetic Polish voice clips for eight residents, with an installed Polish system voice as a fallback for new lines. `src/voices.ts` contains the generated dialogue, not voice models. Sources: [Piper Polish voices](https://huggingface.co/rhasspy/piper-voices/tree/main/pl/pl_PL) (gosia-medium and darkman-medium). Web Audio generates fresh rolling and wind noise, brief motor sound under acceleration, an engine whose pitch follows the revs when you drive, and wheel impacts on the pier. Use the speaker button to mute.

Visual references: [City of Starachowice, Port Lubianka](https://starachowice.eu/pl/dla-mieszkanca/inwestycje-miejskie/inwestycje/artykuly/port-lubianka.html), [Architektura i Biznes, the two-level pier and pavilions](https://www.architekturaibiznes.pl/odnowiony-zalew-lubianka,32750.html) and [Diocese of Radom, MBNP church](https://diecezja.radom.pl/starachowice-parafia-pw-mb-nieustajacej-pomocy/). No reference photos are embedded.

## Map data

`src/lubianka.json` is derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `npm run map` refreshes that snapshot from the OpenStreetMap API. This is optional: the game itself makes no external map requests. After refreshing, run `node scripts/check-map.mjs` and verify resident and travel locations in-game.

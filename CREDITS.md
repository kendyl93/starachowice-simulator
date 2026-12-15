# Credits

Third-party assets used in Lubianka v2, their authors and licences.

## Car models

| Type | Model | Author | Licence | Source |
| --- | --- | --- | --- | --- |
| City car | Car | Quaternius | CC0 | https://poly.pizza/m/unqqkULtRU |
| Hatchback | Car Hatchback | Kay Lousberg | CC0 | https://poly.pizza/m/BG0KAhmGDt |
| Estate | Stationwagon | Kay Lousberg | CC0 | https://poly.pizza/m/vTTTjDoxhV |
| SUV | SUV | Quaternius | CC0 | https://poly.pizza/m/xsMtZhBkxL |
| Van | Generic Van | PuKkBuMXDD | CC-BY 3.0 | https://poly.pizza/m/BbRojf2v3H |

The van model is licensed CC-BY 3.0 and requires attribution: "Generic Van" by
[PuKkBuMXDD](https://poly.pizza/u/PuKkBuMXDD), licensed under
[CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/). The other four models are CC0
(public domain) and need no attribution, but are credited above for completeness.

All five were reprocessed (rescaled, wheel nodes renamed and recentred, materials retargeted,
and for the hatchback and estate, glass/headlight/taillight meshes authored — see
`scripts/cars/build.mjs`) before being committed under `public/models/cars/`.

## Engine audio (D4)

Three recorded engine characters (`public/audio/engines/<character>/`), each cut into a few
rpm-step loops by `scripts/engine-audio.mjs` from one CC0 source recording. The script records the
exact cut points; this table records the sources.

| Character                            | Recording                                     | Author     | Licence | Source                                                 |
| ------------------------------------ | --------------------------------------------- | ---------- | ------- | ------------------------------------------------------ |
| Petrol (city car, hatchback, estate) | "Renault 19 underhood acceleration"           | lovretta   | CC0     | https://freesound.org/people/lovretta/sounds/141240/   |
| Diesel (small SUV)                   | "Diesel engine starting revving and stopping" | chlund     | CC0     | https://freesound.org/people/chlund/sounds/500193/     |
| Van                                  | "R03-29-Large Truck Constant Engine" (idle)   | craigsmith | CC0     | https://freesound.org/people/craigsmith/sounds/487151/ |
| Van                                  | "R20-30-Truck Drives in Low Gear" (loaded)    | craigsmith | CC0     | https://freesound.org/people/craigsmith/sounds/487162/ |

No CC0 off-throttle (overrun/coast-down) recording was found for any of the three characters — real
ones exist, but only under CC-BY or CC-BY-NC, which the engine brief ruled out. Every `*-off.m4a`
file is therefore the matching `*-on.m4a` clip with the throttle-open edge taken off it by
processing (lower level, a low-pass over the top end), not a second recording — see
`scripts/engine-audio.mjs`.

Candidates considered but not used, kept here in case the licence bar ever relaxes or a cleaner
source turns up: OpenGameArt's CC0 ["racing car engine sound loops"](https://opengameart.org/content/racing-car-engine-sound-loops)
(a single pitch-shifted loop, not a real multi-rpm recording); Freesound CC0
["Car Starting and Accelerating"](https://freesound.org/people/jackthemurray/sounds/433584/) by
jackthemurray (petrol, supplementary); Freesound CC0
["Car Arriving and Parking"](https://freesound.org/people/ahriik/sounds/508901/) by ahriik
(idle-only SUV, no rev range); Freesound CC0 ["Motor Loop"](https://freesound.org/s/325808/) by
soundjoao (van, reported not to loop cleanly).

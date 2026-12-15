# Credits

Third-party assets used in Lubianka v2, their authors and licences. (Q21: this becomes a credits
screen in-game once J1 ships it.)

## Terrain (R5)

- Elevation: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018. https://registry.opendata.aws/copernicus-dem/
- Land use, forest cover and building footprints: © OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright

## Street props (R6)

- Street Lamp 01 — Josh Dean, CC0, https://polyhaven.com/a/street_lamp_01
- Painted Wooden Bench — Kirill Sannikov, CC0, https://polyhaven.com/a/painted_wooden_bench
- Metal Trash Can — GurJas Studios, CC0, https://polyhaven.com/a/metal_trash_can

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

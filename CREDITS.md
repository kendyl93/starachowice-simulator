# Credits

Third-party assets used in the game, their authors and licences. (Q21: this becomes a credits
screen in-game once J1 ships it.) Everything under "Surface textures" and "Map data" below is CC0
or ODbL with no attribution legally required, but it's listed here for traceability.

## Surface textures (R3)

All from [ambientCG](https://ambientcg.com), CC0 1.0. Downloaded at 1K-JPG by
`scripts/fetch-textures.mjs`, re-encoded to KTX2 at 512/1K/2K by `scripts/encode-textures.mjs`;
only the KTX2 output is committed, under `public/textures/`.

| Used for | ambientCG asset | Source |
| --- | --- | --- |
| Asphalt (roads) | Asphalt031 | https://ambientcg.com/a/Asphalt031 |
| Worn asphalt (blended into roads) | Asphalt026C | https://ambientcg.com/a/Asphalt026C |
| Concrete slabs (footpaths) | Concrete047A | https://ambientcg.com/a/Concrete047A |
| Paving blocks (cycle paths) | PavingStones128 | https://ambientcg.com/a/PavingStones128 |
| Kerb / paving stone (parking aprons) | Concrete030 | https://ambientcg.com/a/Concrete030 |
| Grass (ground) | Grass005 | https://ambientcg.com/a/Grass005 |
| Dirt (blended into ground) | Ground109 | https://ambientcg.com/a/Ground109 |
| Plaster 1 (walls) | Plaster001 | https://ambientcg.com/a/Plaster001 |
| Plaster 2 (walls) | Plaster002 | https://ambientcg.com/a/Plaster002 |
| Plaster 3 (walls) | Plaster007 | https://ambientcg.com/a/Plaster007 |
| Roof sheet (sheds, garages) | CorrugatedSteel009 | https://ambientcg.com/a/CorrugatedSteel009 |
| Roof tile (houses) | RoofingTiles013A | https://ambientcg.com/a/RoofingTiles013A |

## Map data

OSM supplies building footprints, the reservoir outline, streets, paths, parking areas and piers
(© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright).

## Voices

Chatterbox Multilingual (MIT, https://github.com/resemble-ai/chatterbox), cloning public-domain
LibriVox readers from Multilingual LibriSpeech (CC BY 4.0,
https://huggingface.co/datasets/facebook/multilingual_librispeech).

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

# Credits

Third-party assets used in the game. Everything below is CC0 (public domain) — no attribution is
legally required, but it's listed here for traceability and so the eventual in-game credits screen
(`docs/v2-spec.md`, "Credits") has a source to pull from.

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

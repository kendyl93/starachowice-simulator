# Lubianka v2 spec

The plan for v2 of the game, agreed in a grilling session on 2026-12-15. It is the source of truth for every v2 PR. Numbers in brackets (Q5) point to the decision in that session.

**Goal.** The game should look polished and mature object by object, with the Slow Roads car as the benchmark, and driving should feel like a real car. It stays on Three.js r187. No engine rewrite, and no Google Photorealistic 3D Tiles.

## Visuals

| Area | Decision |
| --- | --- |
| Model sources (Q2) | Vehicles and a short list of hero props become glTF models. Buildings and streets stay built in code, with bevels, window frames and sills, so the Street View playbook still applies. |
| Cars (Q3) | Five unbranded everyday types: city car (Fabia or Yaris type), hatchback (Golf or Astra type), estate (Octavia or Passat kombi type), small SUV (Duster or Tucson type), delivery van (Transit or Sprinter type). The pickup and sports car are retired. Each type keeps its own feel through `carKinds`. |
| Car models (Q4) | Free CC0 or CC-BY models (Sketchfab, Poly Pizza). Each one needs 4 separate wheel nodes, separate glass and light meshes, no logos, and 15–30k triangles plus a lower-detail version for distant traffic. Every import gets our shared paint, glass, chrome, rubber and light materials, so cars from different sources look like one set. Authors are listed on a credits screen. |
| Light (Q9, Q10) | One fixed golden hour, done very well. Real-time GTAO, cascaded shadow maps that reach across the town, and an environment map captured from the sky for reflections, plus per-vertex AO baked at load time for static geometry (also the low-end fallback for GTAO). No lightmaps. |
| Post-processing | AgX tone mapping, GTAO, bloom and anti-aliasing. No screen-space reflections and no depth of field. The lake keeps a planar reflection, ported to TSL. |
| Vegetation (Q11) | Procedurally generated trees in the style of ez-tree: real branch geometry and leaf cards, with presets for pine, birch, linden, oak and maple. Billboard impostors at distance, and wind-animated instanced grass near the camera. |
| Street props (Q11) | CC0 glTF models: street lamps, benches, bus shelters, bins, fences. The list can grow per street through the playbook. |
| Terrain (Q12) | Real elevation from the Copernicus DEM (30 m, attribution required) as a backdrop 3–5 km out, not drivable, covered in impostor forest and fields, with a low-detail silhouette of the real town. The playable area stays flat. |
| Surfaces (Q16) | 10–14 CC0 PBR texture sets from ambientCG and Poly Haven (asphalt, worn asphalt, concrete slabs, paving blocks, kerb, grass, dirt, 2–3 plasters, roof sheet, roof tile). They are applied in world space or triplanar, so code-built geometry needs no UVs, compressed as KTX2, and tinted by the per-street colour tables. Decals come in a later PR: road markings, manhole covers, oil stains, puddle marks, kerb wear. |
| Characters (Q13) | They stay built in code (`actors.ts`) and get better materials: soft shading, fabric roughness, skin tones. Whether to move to rigged glTF people is decided from screenshots after the cars, light and world ship. |

## Driving

| Area | Decision |
| --- | --- |
| Physics (Q5) | Sim-lite in custom code, replacing the kinematic `drive()` in `car.ts`: a planar rigid body with mass, inertia and yaw rate; simplified tyre grip curves per wheel; weight transfer under braking and cornering; an engine torque curve and a real gearbox; spring-damper suspension for pitch and roll. Collision stays on the 2D grid (`canMove`). No physics library. |
| Input (Q6) | Keyboard with assists: steering that eases in and narrows at speed, ABS, traction control, and a stability assist that can be switched off. Gamepad through the Gamepad API: analog steering, triggers for throttle and brake, rumble where the browser supports it, lighter assists by default. |
| Cameras (Q7) | A chase cam with spring lag, looking into corners, FOV that widens with speed, and small shake from bumps and shifts. A bonnet cam. A cockpit cam only if the chosen models happen to have usable interiors. |
| Sound (Q8) | Recorded engine loops for 3 engine characters (small petrol, diesel, van), on-throttle and off-throttle at several rpm steps, blended in real time; Freesound CC0. Tyre squeal, wind, road roar and suspension thumps stay synthesised, driven by the physics. Traffic reuses the loops, quieter. |
| AI traffic (Q17) | AI cars stay kinematic, with faked body roll and dive that match the player car. When the player hits one, it takes a short scripted shove and rejoins its path. Physics on contact is a later PR, only if crashes feel fake. |
| Multiplayer | Other players' cars show the type they are driving (today every remote car is the sedan). |

## Platform

| Area | Decision |
| --- | --- |
| Renderer (Q19) | `WebGPURenderer` and TSL, falling back to the WebGL2 backend. The custom sky `ShaderMaterial` and the `Water` addon's `onBeforeCompile` hook do not run under `WebGPURenderer`, so both are ported to TSL first. |
| Presets (Q14) | Low, Medium, High and Ultra, picked automatically by a short GPU benchmark on first load and changeable in settings. Low turns off GTAO, bloom and cascaded shadows, keeps vertex AO, and keeps grass short range. |
| Distribution (Q15) | GitHub Pages only. Assets stream in by priority (town first, then trees, terrain and audio) and are cached by the browser. `Lubianka.html` and `scripts/offline.mjs` are removed, and the README changes to match. |
| UI (Q18) | A restrained HUD (speed, gear and a rev bar that fade out when nothing changes), a cinematic mode that hides all UI, and smooth fades getting in and out of cars ship with the driving work. A redesign of the start, settings and loading screens ships last; the loading screen shows the town while assets stream. |
| Credits | One credits screen covers models, textures, audio, DEM and OpenStreetMap attribution. |

## Branching and deployment (Q20)

- `v2` is a long-lived branch created from `main`. Every v2 PR targets `v2`, not `main`.
- `main` stays live at `https://kendyl93.github.io/starachowice-simulator/`, and `v2` goes live at `https://kendyl93.github.io/starachowice-simulator/v2/`. One workflow builds both branches on a push to either one and serves them from one Pages site. The Vite `base` is set per build.
- The relay gets a `/v2` path, mapped to a separate `lubianka-v2` room, because v1 and v2 players cannot share a room.
- `main` is merged into `v2` regularly, so fixes and street remodels carry over.
- When v2 is done, it merges into `main`, and v1 is kept as a frozen build at `/v1/`.
- Each PR gets its own thread and worktree (`.worktrees/v2-<slug>`). Threads are titled `v2 · <job> · <detail>`.

## Performance

- **Targets (Q14).** Medium: 60 fps at 1080p on a MacBook Air M1 or similar. Low: 30 fps on a mid-range phone (iPhone 13 or Pixel 7 class). These targets change if the test devices differ.
- **Frame budget.** At Medium, 16.6 ms per frame: the graphics card gets at most 12 ms and TypeScript at most 4 ms. At Low, 33 ms.
- **Frame rate.**
  - Vegetation uses instancing, with impostors for distant trees and draw distance set by preset.
  - GTAO runs at half resolution.
  - Lower presets use fewer shadow cascades.
  - The pixel-ratio cap stays.
  - Static geometry stays merged per cell.
  - Texture sizes are set per preset.
- **Stutter.**
  - All shaders compile in advance during loading (`renderer.compileAsync`).
  - KTX2 and Meshopt decode in workers, and assets stream by distance before they come into view.
  - Hot paths such as the physics step allocate no new arrays or objects per frame.
- **Dynamic resolution.** If the frame rate drops below target, the render resolution drops a little until it recovers.
- **Baseline first.** R1 measures how v1 performs today on the fixed route, so every later PR is compared against real numbers.
- **Hard rule.** A PR that misses its budget does not merge into `v2`. It is fixed, or its feature moves to a higher preset.
- **Dev overlay.** Dev builds show frame time and draw-call count.
- **Known risk.** Trees and grass on phones. R4 is where Low may have to cut density.

## Quality checks (Q21)

Every PR is checked three ways before it merges:

1. **Reference shots.** 8 fixed camera spots: the lake, Lelewela, Południe, the main road, a forest edge and three more. A dev-only route renders them on both v1 and v2, and every visual PR attaches before-and-after images.
2. **Frame-rate run.** The frame rate at Medium on the target device, measured on a fixed drive route through the busiest street, must stay at or above target. Low is checked on a phone.
3. **Driving numbers.** A scripted test of the 0–100 km/h time, stopping distance from 50 km/h and steady cornering, compared against real values for each car type. For example, a Golf-class car takes about 10 s to reach 100 km/h.

## PR breakdown

All PRs target `v2`. After P0, the rendering track (R) and the driving track (D) run in parallel.

| PR | Track | Content | Depends on |
| --- | --- | --- | --- |
| P0 | setup | Deploy both versions from one workflow (`/` from `main`, `/v2/` from `v2`), set the Vite `base` from an env variable, add the relay `/v2` room | — |
| R1 | render | WebGPU foundation: `WebGPURenderer` with WebGL2 fallback, TSL sky and water, AgX, presets and benchmark, dynamic resolution, dev overlay, the reference-shot and frame-rate routes, v1 baseline numbers. It should look the same as v1. | P0 |
| R2 | render | Lighting: cascaded shadows, GTAO, vertex AO, sky environment map, bloom, an end to flat shading, bevels | R1 |
| R3 | render | Surfaces: PBR texture sets in KTX2, streaming loader, colour-table tints | R1 |
| R4 | render | Procedural trees, impostors, wind-animated grass | R2 |
| R5 | render | Terrain backdrop from the DEM | R2 |
| R6 | render | Street props in glTF | R3 |
| R7 | render | Decals | R3 |
| R8 | render | Materials pass for the characters | R2 |
| D1 | drive | Move input into `input.ts`; gamepad support; assists | P0 |
| D2 | drive | Sim-lite physics core, per-type parameters, driving-number tests | D1 |
| D3 | drive | Chase cam and bonnet cam | D2 |
| D4 | drive | Recorded engine loops with synthesised tyre, wind and road layers; traffic reuse | D2 |
| D5 | drive | HUD, cinematic mode, get-in/out fades | D2 |
| J1 | joint | The 5 glTF cars: shared materials, low-detail versions, rig, traffic swap, remote car type, credits screen | R2, D2 |
| Later | — | Start, settings and loading redesign; AI physics on contact; rigged characters (decided from screenshots); remove `Lubianka.html`; merge `v2` into `main` and freeze v1 at `/v1/` | J1 |

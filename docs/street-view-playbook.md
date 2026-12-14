# Street View playbook

How to remodel one street of the game so it matches the real place, using Google Street View as a **reference**. The worked example is ul. Lelewela (`src/lelewela.ts`, commits `8db0ee2` and `ef1d4b0`).

## Hard rules

- **Reference only.** Street View pixels never enter the game, the repo, a commit, or a published page. Look, then model by hand with colours and shapes. Keep screenshots in a scratch folder outside the repo and delete them when done.
- **Protected items** stay byte-identical unless the user names them. Before you start, ask the user what they want kept on this street, and list it. On Lelewela that was the 3a shop: `shopEntrance()`, `src/lelewela-3a.webp`, and the people in `src/actors.ts`.
- **One street per branch**, in its own worktree.

## Coordinates

Game x points east; z points south (north is negative z).

```
lon = 21.0475 + x / 70160
lat = 51.0274 - z / 111250
```

Street View URL for a spot, facing `H` degrees (0 = north, 90 = east):

```
https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=LAT,LON&heading=H&pitch=10&fov=70
```

On the consent page click **Rechazar todo** / **Reject all**, then wait about 5 s for the panorama. Note the capture date shown in the corner (Lelewela: Sept 2024). Put that date in your hand-off, since shops and paint change.

## Steps

### 1. Pick reference spots

Choose 6–9 spots along the street. Include both ends, every entrance cluster, and one spot looking at the opposite side. Record each as `x, z, heading`.

Done when every building face the player can walk past appears in at least one spot.

### 2. Capture the references

Open each spot and take a screenshot. The screenshot tool writes only inside the workspace root. Save there, then move the file to scratch at once.

Done when there is one image per spot in scratch and `git status` shows no image files.

### 3. Add a matching camera (temporary)

Add a dev-only hook behind `import.meta.env.DEV` that does four things:
- teleports to `x, z, heading`;
- hides the player;
- raises the eye by 0.9 m;
- sets fov 70.

This gives the same framing as Street View. Then build a baseline: `git archive` the start commit into scratch, add the same hook, and run it on a second Vite port. This gives "before" shots and frame rates taken the same way.

Done when, for every spot, you hold a before shot that lines up with its Street View frame.

### 4. Model in this order

After each layer, run `npx tsc --noEmit` and take one shot at the spot that layer affects most.

1. **Paint and roof band.** Make a per-segment or per-staircase colour table (see `Block` in `src/lelewela.ts`). Add a dark fascia band under the eaves and a plinth colour.
2. **Entrances.** Doors, porches, canopies, garage doors, steps.
3. **Ground.** Paving, kerbs, driveways, lawns.
4. **Plants and street furniture.** The real tree species (willow, thuja, spruce, plum), hedges, lamps and their real height, benches, kiosks.
5. **Annexes and the opposite side.** Sheds, garages, and the buildings across the road.

Done when each spot's after shot matches its Street View frame in colour, massing and the main objects. Write every remaining difference down as a guess (step 6).

### 5. Verify in play

- Remove the camera hook. `grep -rn "import.meta.env.DEV" src` returns nothing new.
- Walk, ride the scooter, and drive along the whole street. Nothing blocks the way where the real street is open, and nothing floats.
- Measure the frame rate at three spots on the street and at the same spots on `main`, with the tab in front. This branch must not be lower.
- Run `npm run build`. Then regenerate the standalone file with `node scripts/offline.mjs` and commit it last, on its own.

Done when all four checks pass.

### 6. Hand off

Report:
- before/after pairs, one per spot;
- frame rates before and after;
- the protected items, confirmed unchanged (`git diff <start> -- <files>` is empty);
- a list of **guesses**: everything you could not see in Street View (backs of buildings, roof colours, hidden yards) and what you chose.

## What worked on Lelewela

- A per-staircase table of tones did more for the likeness than any new geometry.
- A dark fascia band under the roof edge, and wall slabs flush with the façade instead of raised panels.
- Reusing `src/art.ts` helpers (`box`, `rod`, `beam`, `group`, `surface`) and instancing repeated things with `batch()`. This kept the frame rate equal to `main`.
- Grey gable ends, pale yellow instead of saturated yellow, and lamps at their real height.

## Pitfalls

- **Fov mismatch.** The game camera and Street View must both be at 70, or every proportion looks wrong.
- **Background tabs throttle `requestAnimationFrame`.** Bring the tab to the front before you measure frame rate or test driving.
- **The first 2–3 s after a reload** are slow while shaders compile. Ignore them.
- **Shared dev servers.** Other threads run Vite too. Stop only your own: `lsof -ti :<your-port> | xargs kill`.
- **OSM footprints are offset 2–5 m** from the real buildings, in varying directions. Trust Street View and the GUGiK orthophoto for placement, not OSM.

# Driving

## Where the numbers live

- Shared handling: `src/handling.ts`. `defaults` is the agreed feel, `handling` is the live copy `drive()` reads.
- Per-car values (`top`, `pull`, `lock`, `grip`): `carKinds` in `src/traffic.ts`. The `topSpeed`, `pull`, `lock` and `grip` entries in `handling` multiply them.
- `src/handling.test.ts` pins both tables. A failing test there means someone changed driving numbers. Only the owner approves that.

## SUV (provisional)

The SUV taxi bought at the Komis has no tuned numbers yet. Its `carKinds` entry (`top` 26.5, `pull` 5.2, `lock` 0.54, `grip` 0.93) is the midpoint of the sedan and the pickup, so it drives heavy and stable. The owner replaces it with numbers from `?tune`. Parked SUVs around town drive with the same entry.

`carKinds` holds every car the player can drive. `roadKinds` is its first four entries, the ones AI traffic, the parked rows and the network know: the network sends a kind as an index into `roadKinds` and puts buses after it, so a car only the player drives goes after those four.

## Tuning panel

Open the game with `?tune` at the end of the address. The panel code is a separate chunk loaded only then, so the normal game pays nothing. It has two kinds of slider. The "Auto" ones change one car's own `carKinds` values (pick the car with the buttons; opening the panel while driving starts on that car) and apply at once, even mid-drive. The rest change the shared values in `handling`, which multiply every car's own values. Reset puts both back. "Kopiuj ustawienia" copies both, including all five cars' values, so the owner can send them for `carKinds`. A, B and C are blind-test presets (grippy, drifty, heavy) and never apply unless chosen. Presets are data in `src/tuning.ts`.

## Wedged car

The player's car keeps a margin round walls and traffic, wider than the one traffic keeps for itself: traffic may pass a car at 1.6 m between centres, the player's margin needs about 2.2 m. A traffic car that stops alongside at the closer gap leaves the player's body "inside" it, and every candidate move fails, forward and back.

`drive()` therefore tries the normal margin first. Only when the car's own position already breaks that margin does it accept moves that merely avoid touching (`margin` 0 in `canMove`). `unstick()` is the fallback: it moves a slow car to the nearest street spot with room.

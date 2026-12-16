# Phone controls

Agreed with the owner on 2026-12-16. The old touch layout had one round stick for everything. In a car the thumb had to go up for gas, so it could no longer reach the left edge to steer. Keyboard play is unchanged.

## Driving a car

- **Left thumb:** a wide steering strip at the bottom-left. The thumb only slides sideways. The centre is straight, and letting go straightens the wheel. It reuses today's easing from `setStick` in `src/main.ts` (dead zone 0.12, squared), so a thumb position gives the same steering input as before.
- **Right thumb:** a big **Gas** in the bottom-right corner, **Hamulec** above it (brake, and reverse when stopped, like S on the keyboard), and a smaller **Ręczny** (handbrake) above that. Gas is full while held and coasts on release, like W on the keyboard. There is no half-throttle.
- **Other buttons:** **Wysiądź** sits well away from the pedals, so it is not hit by accident. **Radio** is small. **Ustaw na drodze** shows only when the car is stuck (as now). **Skok** and **Rozmawiaj** are hidden in a car.
- **Camera:** it sits close at a standstill and backs away smoothly with speed. It swings behind the car faster in turns. A swipe still looks around, and the camera returns behind the car about 2 s after the finger lifts.

## On foot and on the scooter

- **Stick:** unchanged, a fixed round stick in the same bottom-left corner. It becomes the steering strip when you get into a car and comes back when you get out. The swap is automatic.
- **Buttons:** **Skok** is always there. **Wsiądź**, **Hulajnoga**, **Wejdź do Komisu** and **Rozmawiaj** show only when you stand near that thing, with words instead of E and F.

## Everywhere

- **Orientation:** portrait and landscape both work. Nothing is forced, because iPhones cannot be locked to landscape. A one-time hint says "Obróć telefon poziomo, jeździ się wygodniej" the first time the player drives.
- **Hints:** keyboard-letter hints ("E Wsiądź", "F Rozmawiaj") are hidden on phones.
- **Overlaps:** check portrait (390×844) and landscape (844×390) so that nothing covers the strip or pedals. Other panels (taxi box, shop panel, map, start menu) stay as they are. If a panel overlaps, move it only as far as needed.
- **Multi-touch:** steering and pedals are separate pointers, so both thumbs work together.

## Out of scope

- Any driving number (`src/handling.ts`, `carKinds`).
- Tilt steering, auto-gas, half-throttle, a floating walking stick.
- A full phone pass over the other panels. Revisit after the friends test.

## Driving-feel check

Only the mapping from thumb to input changes. Steering uses the same curve. Gas is the same value the keyboard sends. The one visible difference: no partial gas on the stick. The owner should drive it on a phone before approving. If friends miss half-throttle, add a pedal strip where thumb height sets the gas.

## Touches the Kamil's shop thread

None planned. The pocket-item HUD stays where it is. The new controls sit in the bottom corners, and the check above should confirm the pocket HUD does not overlap them once both branches meet.

## As built

- **Phone only.** The camera changes, the held pedals and the "Ustaw na drodze" rule apply only when `pointer: coarse`. Desktop keeps the fixed distance, the instant swing back and the button at every standstill. To give the camera to desktop too, drop the `touch` checks around it in `src/main.ts`.
- **Camera numbers.** Distance runs 7.6 m at a standstill (the old value) to 13.6 m at about 94 km/h. The aim point above the car rises with speed, by 2.4 m in landscape and 0.7 m in portrait, so the car sits lower and more road shows ahead; portrait gets less because the steering strip sits under the car. The swing back is 2.6 per second, plus up to 2.2 with full steering lock, and starts 1.6 s after the last swipe.
- **Pedals follow the finger.** A thumb can roll from Gaz to Hamulec without lifting; a pedal is held by whichever finger is over it, a finger between two pedals keeps its last one, and the brake beats the gas. When the last finger leaves the screen, everything is let go.
- **No selection.** On phones the touch layer, canvas and page have no text selection, no long-press menu and no tap highlight; inputs keep selection.
- **Ustaw na drodze on phones** appears after the car has pushed against something for about a second (the `car.stuck()` state) and stays until the car moves. The design said "only when stuck"; before this the button showed at every standstill.
- **Rotate hint** is stored under `starachowice:rotate-hint:<base>` and shows only in portrait.

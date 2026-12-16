// The owner tuned these on a phone with ?tune (2026-12-16). Change them only with their approval.
export const defaults = {
  topSpeed: 1.31,
  pull: 1.78,
  lock: 0.94,
  grip: 0.45,
  reverseSpeed: 8.5,
  reversePull: 7.8,
  brake: 14,
  handbrake: 15.3,
  coastDrag: 0.25,
  airDrag: 0.0006,
  steerRate: 6,
  steerFade: 90,
  gripStanding: 9,
  gripLoss: 2.6,
  gripHandbrake: 1.6,
  slideScrub: 2.5,
}
export type Handling = typeof defaults
export const handling: Handling = { ...defaults }

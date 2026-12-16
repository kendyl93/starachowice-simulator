export const defaults = {
  topSpeed: 1,
  pull: 1,
  lock: 1,
  grip: 1,
  reverseSpeed: 5.5,
  reversePull: 3.2,
  brake: 10,
  handbrake: 7,
  coastDrag: 0.45,
  airDrag: 0.0016,
  steerRate: 2.4,
  steerFade: 60,
  gripStanding: 11,
  gripLoss: 6,
  gripHandbrake: 1.6,
  slideScrub: 0.8,
}
export type Handling = typeof defaults
export const handling: Handling = { ...defaults }

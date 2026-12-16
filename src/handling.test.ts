import { describe, expect, it } from 'vitest'
import { defaults, handling } from './handling'
import { carKinds } from './traffic'

describe('driving numbers', () => {
  it('shared handling is the agreed default', () => {
    expect(defaults).toEqual({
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
    })
  })
  it('the live values start from the defaults', () => {
    expect(handling).toEqual(defaults)
  })
  it('each car kind keeps its own top speed, pull, steering lock and grip', () => {
    expect(carKinds.map(({ top, pull, lock, grip }) => ({ top, pull, lock, grip }))).toEqual([
      { top: 29, pull: 5.8, lock: 0.6, grip: 1 },
      { top: 24, pull: 4.6, lock: 0.48, grip: 0.85 },
      { top: 23, pull: 5.6, lock: 0.72, grip: 1.15 },
      { top: 48, pull: 11.1, lock: 0.77, grip: 0.61 },
      { top: 26.5, pull: 5.2, lock: 0.54, grip: 0.93 },
    ])
  })
})

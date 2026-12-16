import { describe, expect, it } from 'vitest'
import { defaults, handling } from './handling'
import { carKinds } from './traffic'

describe('driving numbers', () => {
  it('shared handling is the agreed default', () => {
    expect(defaults).toEqual({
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
      { top: 41, pull: 9.5, lock: 0.5, grip: 1.2 },
    ])
  })
})

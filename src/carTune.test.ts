import * as T from 'three'
import { describe, expect, it } from 'vitest'
import { cars, parkCar } from './car'
import { models } from './carModels'
import { elevation, type Point } from './geo'
import { carKinds } from './traffic'

const audio = { car() {}, thud() {} } as unknown as Parameters<typeof cars>[1]
const at: Point = [1000, -500]

// A kind's numbers are read every frame, so ?tune can change them while the car is being driven.
describe('per-car tuning', () => {
  it('a bigger steering lock turns the sports car more, mid-drive', () => {
    parkCar(at, 0, 0x497aa0, models.coupe)
    const car = cars(new T.Scene(), audio)
    car.enter(car.near(at, elevation(at))!)
    for (let t = 0; t < 2; t += 1 / 60) car.drive(1 / 60, 1, 0, false)
    const sports = carKinds.find((k) => k.model === models.coupe)!
    const turned = (lock: number) => {
      sports.lock = lock
      const from = car.yaw()
      for (let t = 0; t < 0.5; t += 1 / 60) car.drive(1 / 60, 0, 1, false)
      return Math.abs(car.yaw() - from)
    }
    const original = sports.lock
    const low = turned(0.3),
      high = turned(1.2)
    sports.lock = original
    expect(high).toBeGreaterThan(low)
  })
})

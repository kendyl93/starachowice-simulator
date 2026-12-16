import * as T from 'three'
import { describe, expect, it } from 'vitest'
import { cars, parkCar } from './car'
import { distance, elevation, map, movers, offset, type Point } from './geo'

const audio = { car() {}, thud() {} } as unknown as Parameters<typeof cars>[1]
const HALF_W = 0.92,
  HALF_L = 2.12

function setup(at: Point, yaw: number) {
  parkCar(at, yaw, 0x497aa0)
  const car = cars(new T.Scene(), audio)
  const spot = car.near(at, elevation(at))!
  car.enter(spot)
  return car
}
function run(car: ReturnType<typeof cars>, seconds: number, gas: number, steer = 0) {
  const from = car.at()
  for (let t = 0; t < seconds; t += 1 / 60) car.drive(1 / 60, gas, steer, false)
  const to = car.at()
  return Math.hypot(to[0] - from[0], to[1] - from[1])
}
function neighbour(centre: Point, yaw: number, right: number, forward: number) {
  const at = offset(centre, yaw, right, forward)
  const mover = ([x, z]: Point, _thrown: boolean, margin = 1) => {
    const dx = x - at[0],
      dz = z - at[1],
      s = Math.sin(yaw),
      k = Math.cos(yaw)
    return (
      Math.abs(-dx * s - dz * k) < HALF_L + 0.3 * margin && Math.abs(dx * k - dz * s) < HALF_W + 0.3 * margin
    )
  }
  movers.push(mover)
  return () => movers.splice(movers.indexOf(mover), 1)
}

describe('wedged car', () => {
  it('drives normally with nothing beside it', () => {
    const car = setup([700, 150], 0)
    expect(run(car, 2, 1)).toBeGreaterThan(2)
  })
  it('unstick puts a car buried in traffic back on the nearest street', () => {
    const road = map.roads.find((r) => r.kind === 'residential' && r.p.length > 3)!
    const at = road.p[Math.floor(road.p.length / 2)]
    const car = setup(offset(at, 0, 5, 0), 0)
    const leave = neighbour(offset(at, 0, 5, 0), 0, 0, 0)
    const moved = car.unstick()
    leave()
    expect(moved).toBe(true)
    expect(distance(car.at(), at)).toBeLessThan(30)
  })
  it('backs out when a traffic car sits alongside at the 1.7 m gap traffic itself allows', () => {
    const start: Point = [600, 200]
    const car = setup(start, 0)
    const leave = neighbour(start, 0, 1.7, 0)
    const reverse = run(car, 2, -1)
    const forward = run(car, 2, 1)
    leave()
    expect(reverse + forward).toBeGreaterThan(2)
  })
})

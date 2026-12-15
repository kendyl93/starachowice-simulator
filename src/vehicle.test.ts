// Driving-number tests for the pure physics module. Figures are real approximations for each
// type's class, not exact models, so tolerances stay generous — this is an arcade bicycle model
// (ported from the v1 game's own car.ts `drive()`), not a physically validated simulation.
import { describe, expect, it } from 'vitest'
import { createVehicleState, stepVehicle, VEHICLE_TYPES, type VehicleParams } from './vehicle'

const FRAME = 1 / 60
const KMH = 1 / 3.6

function run(
  state: ReturnType<typeof createVehicleState>,
  params: VehicleParams,
  input: Parameters<typeof stepVehicle>[2],
  seconds: number,
) {
  for (let t = 0; t < seconds; t += FRAME) stepVehicle(state, params, input, FRAME)
}

// Time to reach a fraction of the car's own top speed (s), full throttle, no steer. The model's
// own accel formula is asymptotic — it never quite reaches topSpeed itself — so a fraction short
// of it is the meaningful target, not "0-100" against an arbitrary absolute number.
function timeToFraction(params: VehicleParams, fraction: number) {
  const s = createVehicleState()
  const input = { gas: 1, steer: 0, handbrake: false, stability: true }
  const target = params.topSpeed * fraction
  for (let t = 0; t < 30; t += FRAME) {
    stepVehicle(s, params, input, FRAME)
    if (s.vx >= target) return t
  }
  return Infinity
}

// From 50 km/h, full brake. Returns stopping distance in metres.
function stoppingDistanceFrom50(params: VehicleParams) {
  const s = createVehicleState()
  const cruise = { gas: 0.5, steer: 0, handbrake: false, stability: true }
  const target = 50 * KMH
  for (let t = 0; t < 30 && s.vx < target; t += FRAME) stepVehicle(s, params, cruise, FRAME)
  expect(s.vx).toBeGreaterThanOrEqual(target * 0.9) // sanity: the cruise phase actually got there
  const brake = { gas: -1, steer: 0, handbrake: false, stability: true }
  let distance = 0
  for (let t = 0; t < 15 && s.vx > 0.05; t += FRAME) {
    stepVehicle(s, params, brake, FRAME)
    distance += Math.max(0, s.vx) * FRAME
  }
  return distance
}

describe('driving numbers', () => {
  for (const [name, params] of Object.entries(VEHICLE_TYPES) as [string, VehicleParams][]) {
    it(`${name}: reaches 80% of its own top speed within 20 s`, () => {
      expect(timeToFraction(params, 0.8)).toBeLessThan(20)
    })

    it(`${name}: stops from 50 km/h within 6-12 m`, () => {
      const d = stoppingDistanceFrom50(params)
      expect(d).toBeGreaterThan(6)
      expect(d).toBeLessThan(12)
    })

    it(`${name}: steady cornering at 70 km/h holds real lateral g, not a speed-collapsed trickle`, () => {
      const s = createVehicleState()
      s.vx = 70 * KMH
      const input = { gas: 0.5, steer: 1, handbrake: false, stability: true }
      run(s, params, input, 4)
      const before = s.yawRate
      stepVehicle(s, params, input, FRAME)
      const ay = Math.abs(s.vx * (s.yawRate + before) * 0.5) / 9.81
      expect(ay).toBeGreaterThan(0.4)
      expect(ay).toBeLessThan(2)
    })
  }

  it('does not spin out or go non-finite under full steer at 70 km/h', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 70 * KMH
    const input = { gas: 0.3, steer: 1, handbrake: false, stability: true }
    run(s, params, input, 5)
    const bodySlip = Math.atan2(s.vy, Math.max(0.1, Math.abs(s.vx)))
    expect(Math.abs(bodySlip)).toBeLessThan(0.5)
    expect(Number.isFinite(s.yawRate)).toBe(true)
    expect(Number.isFinite(s.vx)).toBe(true)
  })

  it('reverses from a stop', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    run(s, params, { gas: -1, steer: 0, handbrake: false, stability: true }, 2)
    expect(s.vx).toBeLessThan(0)
    expect(s.gear).toBe(0)
  })
})

describe('handbrake turn', () => {
  const bodySlip = (s: ReturnType<typeof createVehicleState>) =>
    Math.atan2(s.vy, Math.max(0.1, Math.abs(s.vx)))

  it('produces a real, bounded slide — not an instant 90° snap, not nothing', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 60 * KMH
    const input = { gas: 0.2, steer: 1, handbrake: true, stability: false }
    let maxSlipDeg = 0,
      maxAy = 0
    for (let t = 0; t < 1; t += FRAME) {
      stepVehicle(s, params, input, FRAME)
      maxSlipDeg = Math.max(maxSlipDeg, (Math.abs(bodySlip(s)) * 180) / Math.PI)
      maxAy = Math.max(maxAy, Math.abs(s.prevAy) / 9.81)
    }
    expect(maxSlipDeg).toBeGreaterThan(5)
    expect(maxSlipDeg).toBeLessThan(45)
    expect(maxAy).toBeLessThan(2)
  })

  it('rotates the car meaningfully over 2 s, not suppressed to near-zero', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 60 * KMH
    run(s, params, { gas: 0.2, steer: 1, handbrake: true, stability: false }, 2)
    expect(Math.abs((s.yaw * 180) / Math.PI)).toBeGreaterThan(20)
  })

  it('recovers once the handbrake and steer are released', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 60 * KMH
    run(s, params, { gas: 0.2, steer: 1, handbrake: true, stability: false }, 1)
    const midSlip = Math.abs(bodySlip(s))
    run(s, params, { gas: 0.3, steer: 0, handbrake: false, stability: false }, 2)
    expect(Math.abs(bodySlip(s))).toBeLessThan(midSlip)
  })
})

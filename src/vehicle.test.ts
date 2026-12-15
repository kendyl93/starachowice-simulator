// Driving-number tests for the pure physics module (spec "Quality checks" §3). Figures are real
// approximations for each type's class, not exact models, so tolerances stay generous.
import { describe, expect, it } from 'vitest'
import {
  createVehicleState,
  stepVehicle,
  VEHICLE_TYPES,
  type VehicleParams,
  type VehicleState,
} from './vehicle'

const FRAME = 1 / 60
const KMH = 1 / 3.6

function run(
  state: VehicleState,
  params: VehicleParams,
  input: Parameters<typeof stepVehicle>[2],
  seconds: number,
) {
  for (let t = 0; t < seconds; t += FRAME) stepVehicle(state, params, input, FRAME)
}

// Accelerate from rest to a target speed (m/s), full throttle, no steer. Returns the time taken,
// or Infinity if it never gets there within the cap.
function timeTo100kmh(params: VehicleParams) {
  const s = createVehicleState()
  const input = { gas: 1, steer: 0, handbrake: false, stability: true }
  const target = 100 * KMH
  for (let t = 0; t < 30; t += FRAME) {
    stepVehicle(s, params, input, FRAME)
    if (s.vx >= target) return t
  }
  return Infinity
}

// From 50 km/h, full brake with ABS (always on). Returns stopping distance in metres.
function stoppingDistanceFrom50(params: VehicleParams) {
  const s = createVehicleState()
  const cruise = { gas: 0.5, steer: 0, handbrake: false, stability: true }
  const target = 50 * KMH
  for (let t = 0; t < 30 && s.vx < target; t += FRAME) stepVehicle(s, params, cruise, FRAME)
  expect(s.vx).toBeGreaterThanOrEqual(target * 0.98) // sanity: the cruise phase actually got there
  const brake = { gas: -1, steer: 0, handbrake: false, stability: true }
  let distance = 0
  for (let t = 0; t < 15 && s.vx > 0.05; t += FRAME) {
    stepVehicle(s, params, brake, FRAME)
    distance += Math.max(0, s.vx) * FRAME
  }
  return distance
}

// Steady-state cornering at speed (m/s), full steer: lateral g once yaw rate has settled.
function steadyLateralG(params: VehicleParams, speedMs: number) {
  const s = createVehicleState()
  s.vx = speedMs
  const input = { gas: 0.25, steer: 1, handbrake: false, stability: true }
  run(s, params, input, 6) // settle into the steady turn
  const before = s.yawRate
  stepVehicle(s, params, input, FRAME)
  const ay = Math.abs(s.vx * (s.yawRate + before) * 0.5)
  return ay / 9.81
}

describe('driving numbers', () => {
  type Target = { accel: number; stop: [number, number]; grip: number }
  const targets: Record<keyof typeof VEHICLE_TYPES, Target> = {
    cityCar: { accel: 11, stop: [10, 12], grip: 0.85 },
    hatchback: { accel: 9.5, stop: [10, 12], grip: 0.85 },
    estate: { accel: 9, stop: [10, 12], grip: 0.85 },
    suv: { accel: 11, stop: [12, 14], grip: 0.8 },
    van: { accel: 15, stop: [12, 14], grip: 0.7 },
  }

  for (const [name, target] of Object.entries(targets) as [keyof typeof VEHICLE_TYPES, Target][]) {
    const params = VEHICLE_TYPES[name]

    it(`${name}: 0-100 km/h in about ${target.accel}s`, () => {
      const t = timeTo100kmh(params)
      expect(t).toBeGreaterThan(target.accel * 0.75)
      expect(t).toBeLessThan(target.accel * 1.25)
    })

    it(`${name}: stops from 50 km/h within ${target.stop[0]}-${target.stop[1]} m (ABS, dry)`, () => {
      const d = stoppingDistanceFrom50(params)
      expect(d).toBeGreaterThan(target.stop[0] * 0.75)
      expect(d).toBeLessThan(target.stop[1] * 1.3)
    })

    it(`${name}: steady cornering grip around ${target.grip} g`, () => {
      const g = steadyLateralG(params, 70 * KMH)
      expect(g).toBeGreaterThan(target.grip * 0.75)
      expect(g).toBeLessThan(target.grip * 1.2)
    })
  }

  it('does not spin out under full keyboard steer at 70 km/h with stability on', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 70 * KMH
    const input = { gas: 0.3, steer: 1, handbrake: false, stability: true }
    run(s, params, input, 5)
    // A spin-out shows as the body slip angle blowing past the tyres' own range, or the car
    // stalling to a near-stop while still cranking the wheel. Neither should happen here.
    const bodySlip = Math.atan2(s.vy, Math.max(0.1, Math.abs(s.vx)))
    expect(Math.abs(bodySlip)).toBeLessThan(0.5)
    expect(s.vx).toBeGreaterThan(5 * KMH)
    expect(Number.isFinite(s.yawRate)).toBe(true)
  })
})

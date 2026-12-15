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

// Driving-feel targets (D2b, spec "Driving" §Input): steering stays grip-limited instead of
// collapsing at speed, and a handbrake slide is progressive and catchable rather than an instant
// spin. See docs/v2-spec.md and the PR body for the Slow Roads reference notes these come from.
describe('driving feel', () => {
  const bodySlip = (s: VehicleState) => Math.atan2(s.vy, Math.max(0.1, Math.abs(s.vx)))

  it.each([50, 100])('full steer at %i km/h holds 0.7-0.9 g, not a speed-collapsed trickle', (speedKmh) => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = speedKmh * KMH
    // A light cruise throttle, not a hard launch: this is steady-state cornering grip, the same
    // thing steadyLateralG() above measures, just at the two speeds the parent thread's diagnosis
    // table used (in place of its broken 56/96 km/h readings of 0.30g and 0.33g).
    const input = { gas: 0.5, steer: 1, handbrake: false, stability: true }
    run(s, params, input, 3)
    const before = s.yawRate
    stepVehicle(s, params, input, FRAME)
    const ay = Math.abs(s.vx * (s.yawRate + before) * 0.5) / 9.81
    expect(ay).toBeGreaterThan(0.7)
    expect(ay).toBeLessThan(0.9)
  })

  it('handbrake + full steer at 60 km/h slides 25-60° in 2 s without a >150° spin or >1.5 g', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    s.vx = 60 * KMH
    const input = { gas: 0.2, steer: 1, handbrake: true, stability: false }
    let maxAy = 0
    for (let t = 0; t < 2; t += FRAME) {
      stepVehicle(s, params, input, FRAME)
      maxAy = Math.max(maxAy, Math.abs(s.prevAy) / 9.81)
    }
    const slipDeg = (Math.abs(bodySlip(s)) * 180) / Math.PI
    const yawDeg = (Math.abs(s.yaw) * 180) / Math.PI
    expect(slipDeg).toBeGreaterThan(25)
    expect(slipDeg).toBeLessThan(60)
    expect(yawDeg).toBeLessThan(150)
    expect(maxAy).toBeLessThan(1.5)
  })

  it('countersteer with stability on recovers a moderate slide to <10° within ~2 s', () => {
    const params = VEHICLE_TYPES.hatchback
    const s = createVehicleState()
    // Start mid-slide directly (20° body slip, a moderate established yaw rate) rather than
    // chaining off the handbrake test above, so this isolates the recovery dynamics from exactly
    // how severe a slide the handbrake happened to build.
    const slip0 = (20 * Math.PI) / 180
    const speed = 60 * KMH
    s.vx = speed * Math.cos(slip0)
    s.vy = speed * Math.sin(slip0)
    s.yawRate = -0.4
    for (let t = 0; t < 2; t += FRAME) {
      // A driver eases a correction in proportionally and backs it off as the slide arrests,
      // same as any other steering input — not a constant full-lock countersteer held blind.
      const counterSteer = Math.max(-1, Math.min(1, -bodySlip(s) * 3))
      stepVehicle(s, params, { gas: 0.2, steer: counterSteer, handbrake: false, stability: true }, FRAME)
    }
    expect((Math.abs(bodySlip(s)) * 180) / Math.PI).toBeLessThan(10)
  })
})

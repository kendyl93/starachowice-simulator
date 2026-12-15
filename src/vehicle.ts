// Arcade vehicle physics, ported from the v1 game's own `drive()` (src/car.ts on `main`): a
// single-track bicycle model, not a 4-wheel tyre simulation. The front wheel steers at a lock that
// narrows with speed; the car's direction of travel (its body-frame velocity) trails the nose by a
// grip-limited amount, which is what lets it corner and handbrake-slide. No DOM, no scene access,
// no allocations per step, so it runs headless in tests and car.ts can call it every frame. car.ts
// still owns world position, 2D grid collision and the visuals.
//
// This replaced a from-scratch 4-wheel sim-lite model (mass, yaw inertia, per-wheel slip curves,
// ABS/TC/stability assists) that, after several rounds of review and re-tuning, still didn't feel
// right — the whole thing was reverted back to this simpler, previously-shipped model rather than
// keep patching it.

const FIXED_DT = 1 / 120
// Shared across every car, same as v1: wheelbase/track differ per type (below), but how hard the
// pedals pull, how fast speed bleeds off, and how the gearbox counts are tuned once, for the whole
// fleet, not per type.
const REVERSE_TOP = 5.5 // m/s, reverse's own top speed
const BACK_ACCEL = 3.2 // m/s², reverse accel
const BRAKE_ACCEL = 10 // m/s², decel when the pedal opposes the current direction of travel
const HANDBRAKE_DRAG = 7 // m/s², extra drag while the handbrake is held
// Forward gear top speeds for the rev counter, as a fraction of the car's own top speed (matches
// v1's 7.5/13.5/19/25 of a 25 m/s sedan).
const GEAR_RATIOS = [0.3, 0.54, 0.76, 1]

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
// Exponential approach toward `target` at rate `lambda` — same formula as three.js's own
// MathUtils.damp, reimplemented here since this file deliberately has no three.js dependency.
const damp = (value: number, target: number, lambda: number, dt: number) =>
  value + (target - value) * (1 - Math.exp(-lambda * dt))

export type VehicleParams = {
  wheelbase: number // m
  track: number // m
  wheelRadius: number // m, for the wheel-spin visuals only — this model has no per-wheel dynamics
  topSpeed: number // m/s, forward
  pull: number // m/s², forward accel at a standstill, tapering to 0 at topSpeed
  steerLockMax: number // rad, front wheel angle at full lock, parking speed
  grip: number // cornering-grip multiplier: how fast the car's direction of travel catches up to
  // where its nose points — see substep()'s slip decay
  idleRpm: number
  maxRpm: number
  shiftUpRpm: number // tachometer redline marker only; gear changes below are speed-based
}

export type VehicleState = {
  vx: number // body-frame forward speed, m/s — signed, negative is reverse
  vy: number // body-frame rightward speed, m/s — how far the car is actually sliding sideways
  yawRate: number // rad/s
  yaw: number // rad
  steer: number // current front wheel angle, eased toward the target each substep
  wheelSpin: [number, number, number, number] // FL, FR, RL, RR angular velocity, rad/s — visual only
  gear: number // 0 = reverse, 1..4 = forward
  rpm: number
  load: number // 0..1, how hard the engine is pulling right now — for engine sound
  brake: number // 0..1, how hard the brakes are biting right now — for brake lights
  pitch: number
  pitchRate: number
  roll: number
  rollRate: number
  prevAx: number // last substep's forward accel, for the chase camera's g-force lean
  prevAy: number // last substep's lateral (centripetal) accel
  acc: number // fixed-step accumulator, seconds
}

export type VehicleInput = {
  // -1..1: + is the accelerator, - is the brake while moving the other way, or reverse once
  // stopped — the same combined pedal car.ts has always received from main.ts.
  gas: number
  steer: number // -1..1
  handbrake: boolean
  // No assist exists in this model (v1 never had one) — accepted so main.ts's existing ESC
  // toggle still compiles and nothing crashes, but it has no effect on the physics.
  stability: boolean
}

export function createVehicleState(): VehicleState {
  return {
    vx: 0,
    vy: 0,
    yawRate: 0,
    yaw: 0,
    steer: 0,
    wheelSpin: [0, 0, 0, 0],
    gear: 1,
    rpm: 0,
    load: 0,
    brake: 0,
    pitch: 0,
    pitchRate: 0,
    roll: 0,
    rollRate: 0,
    prevAx: 0,
    prevAy: 0,
    acc: 0,
  }
}

export function stepVehicle(s: VehicleState, p: VehicleParams, input: VehicleInput, dt: number) {
  s.acc += dt
  let steps = 0
  while (s.acc >= FIXED_DT && steps < 8) {
    substep(s, p, input)
    s.acc -= FIXED_DT
    steps++
  }
  // The tab was backgrounded or a frame stalled badly: drop the backlog rather than spiral.
  if (steps === 8) s.acc = 0
}

function substep(s: VehicleState, p: VehicleParams, input: VehicleInput) {
  const dt = FIXED_DT
  // The true road speed, signed by direction of travel — NOT just vx. vx is only the forward
  // component of that same speed (vx = v·cos(slip)), so using vx alone here would quietly throw
  // away however much of the car's motion the slip angle currently carries sideways, bleeding
  // speed every substep a slide is underway instead of only via the drag/grip terms meant to do
  // that job.
  const v = Math.sign(s.vx || 1) * Math.hypot(s.vx, s.vy)

  // Pedal interpretation: opposing the current direction of travel while rolling is the brake,
  // not reverse throttle — same rule v1 used.
  const opposing = input.gas !== 0 && Math.sign(input.gas) !== Math.sign(v) && Math.abs(v) > 0.3
  let a = 0
  if (opposing) a = BRAKE_ACCEL * input.gas
  else if (input.gas > 0) a = p.pull * input.gas * Math.max(0, 1 - (v / p.topSpeed) ** 2)
  else if (input.gas < 0) a = BACK_ACCEL * input.gas * Math.max(0, 1 - (v / REVERSE_TOP) ** 2)
  let speed = v + a * dt
  const drag = 0.45 + 0.0016 * v * v + (input.handbrake ? HANDBRAKE_DRAG : 0)
  speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - drag * dt)

  // Steering: the digital key winds the front wheel up to a lock that narrows with speed, same
  // shape v1 used — generous for parking and low-speed manoeuvring, narrow at speed so the car
  // doesn't snap-spin under a full-lock tap at pace.
  const lock = p.steerLockMax / (1 + (v * v) / 60)
  s.steer += Math.max(-2.4 * dt, Math.min(2.4 * dt, -input.steer * lock - s.steer))
  const turn = (speed * Math.tan(s.steer)) / p.wheelbase
  s.yaw = wrap(s.yaw + turn * dt)
  s.yawRate = turn

  // Bicycle model: the front wheel steers, yaw rate = v·tan(δ)/wheelbase. The car's actual
  // direction of travel trails the nose by a grip-limited amount rather than snapping to match it
  // instantly — that lag is what makes a fast corner carry some drift and the handbrake produce a
  // real slide, and what a slide recovers from as grip pulls the two back in line. `bodySlip`
  // (atan2(vy, vx), this file's own body-frame slip angle) is relative to last substep's nose
  // direction; the nose just turned by `turn * dt` this substep without the world-frame velocity
  // following yet, so that same turn widens the gap by exactly that much before grip starts
  // pulling it back — same as v1's own `yaw - course` after advancing yaw but before advancing
  // course.
  const bodySlip = Math.atan2(s.vy, Math.max(0.1, Math.abs(v)))
  const freshSlip = bodySlip - turn * dt
  const grip = (input.handbrake ? 1.6 : 11 - 6 * Math.min(1, Math.abs(v) / p.topSpeed)) * p.grip
  const newSlip = freshSlip * Math.max(0, 1 - dt * grip)
  speed *= 1 - Math.min(1, Math.abs(freshSlip) * dt * 0.8)
  s.vx = speed * Math.cos(newSlip)
  s.vy = speed * Math.sin(newSlip)

  // Wheel visuals only: uniform rolling, no per-wheel slip (this model has none) — same as v1,
  // which spun every wheel at the same rate regardless of drive or steer.
  const spin = s.vx / p.wheelRadius
  s.wheelSpin[0] = s.wheelSpin[1] = s.wheelSpin[2] = s.wheelSpin[3] = spin

  // Four-speed automatic for the rev counter, same speed-threshold hysteresis as v1: up at 95% of
  // the next gear's own top speed, down at 60% of the current one's.
  const gears = [REVERSE_TOP, ...GEAR_RATIOS.map((r) => r * p.topSpeed)]
  const sp = Math.abs(s.vx)
  if (s.vx < -0.3) s.gear = 0
  else {
    s.gear = Math.max(1, s.gear)
    while (s.gear < 4 && sp > gears[s.gear] * 0.95) s.gear++
    while (s.gear > 1 && sp < gears[s.gear - 1] * 0.6) s.gear--
  }
  const rev =
    p.idleRpm +
    (p.maxRpm - p.idleRpm) * Math.min(1.05, sp / gears[s.gear]) +
    (sp < 1 ? 900 * Math.abs(input.gas) : 0)
  s.rpm = damp(s.rpm, rev, 7, dt)
  // Load: full when pulling hard, easing off as the car nears its pace; none when coasting.
  const pulling = a * Math.sign(speed || input.gas) > 0
  s.load = pulling ? Math.abs(input.gas) * (0.35 + 0.65 * Math.min(1, Math.abs(a) / p.pull)) : 0
  s.brake = opposing ? Math.abs(input.gas) : 0

  // Squat under throttle, dive under braking, lean out of corners — same shape v1 used.
  const surge = (speed - v) / dt
  s.pitch = damp(s.pitch, Math.max(-10, Math.min(7, surge)) * 0.0045, 6, dt)
  s.roll = damp(s.roll, Math.max(-0.07, Math.min(0.07, -speed * turn * 0.011)), 5, dt)
  s.prevAx = surge
  s.prevAy = speed * turn
}

export type VehicleType = 'cityCar' | 'hatchback' | 'estate' | 'suv' | 'van'

// Parameter sets for the five v2 car types (spec Q3). wheelbase/track/wheelRadius are measured
// from each type's glTF model (scripts/cars/build.mjs); topSpeed/pull/steerLockMax/grip are tuned
// by vehicle class the way v1's own carKinds (src/traffic.ts on `main`) tuned its four — nimbler
// and grippier for the smaller cars, slower and looser for the heavier ones.
export const VEHICLE_TYPES: Record<VehicleType, VehicleParams> = {
  cityCar: {
    wheelbase: 2.291,
    track: 1.511,
    wheelRadius: 0.29,
    topSpeed: 35,
    pull: 7.8,
    steerLockMax: 0.72,
    grip: 1.0,
    idleRpm: 850,
    maxRpm: 6400,
    shiftUpRpm: 5800,
  },
  hatchback: {
    wheelbase: 2.613,
    track: 1.834,
    wheelRadius: 0.31,
    topSpeed: 40,
    pull: 8.2,
    steerLockMax: 0.62,
    grip: 0.9,
    idleRpm: 800,
    maxRpm: 6600,
    shiftUpRpm: 6000,
  },
  estate: {
    wheelbase: 2.406,
    track: 1.688,
    wheelRadius: 0.32,
    topSpeed: 37,
    pull: 7.0,
    steerLockMax: 0.55,
    grip: 0.85,
    idleRpm: 800,
    maxRpm: 6400,
    shiftUpRpm: 5800,
  },
  suv: {
    wheelbase: 2.685,
    track: 1.605,
    wheelRadius: 0.35,
    topSpeed: 33,
    pull: 6.3,
    steerLockMax: 0.5,
    grip: 0.78,
    idleRpm: 800,
    maxRpm: 6200,
    shiftUpRpm: 5600,
  },
  van: {
    wheelbase: 3.122,
    track: 2.129,
    wheelRadius: 0.36,
    topSpeed: 29,
    pull: 5.4,
    steerLockMax: 0.42,
    grip: 0.68,
    idleRpm: 800,
    maxRpm: 4400,
    shiftUpRpm: 3900,
  },
}

// Half-length/half-width (collision outline, traffic gap checks) and full height (visual only),
// measured from each type's glTF model (scripts/cars/build.mjs).
export const CAR_SIZE: Record<VehicleType, { len: number; wid: number; height: number }> = {
  cityCar: { len: 1.9, wid: 0.94, height: 1.315 },
  hatchback: { len: 2.1, wid: 1.09, height: 1.921 },
  estate: { len: 2.25, wid: 1.0, height: 1.769 },
  suv: { len: 2.2, wid: 1.1, height: 1.597 },
  van: { len: 2.6, wid: 1.46, height: 2.911 },
}

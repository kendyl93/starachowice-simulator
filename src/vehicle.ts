// Sim-lite planar vehicle physics: a rigid body on four tyres, front-wheel drive, with an engine,
// an automatic gearbox, ABS/TC/stability assists and spring-damper suspension for pitch and roll.
// No DOM, no scene access, no allocations per step, so it runs headless in tests and car.ts can
// call it every frame. car.ts still owns world position, 2D grid collision and the visuals.

const G = 9.81
const AIR_DENSITY = 1.2
const FIXED_DT = 1 / 120
// Per-wheel normal load, reused every substep so stepping allocates nothing.
const loads = [0, 0, 0, 0]
// A substep's denominator floor, so slip ratio/angle stay finite at a standstill instead of
// blowing up; the tyre curve still saturates at the friction limit regardless.
const V_FLOOR = 1
// Rear slip ratio the handbrake targets: past any tyre's peak (so it slides) but short of a dead
// lock (so some grip stays in reserve) — see substep()'s handbrake branch.
const HANDBRAKE_SLIP_TARGET = 0.55
// How much of the rear's usual cornering force survives while the handbrake is held — the actual
// slide-inducing cut; the slip-ratio targeting above only keeps the braking progressive.
const HANDBRAKE_REAR_LATERAL_GRIP = 0.55
// Extra yaw damping while the handbrake is held, on top of the tyres' own restoring moment, so a
// slide settles at an angle instead of the yaw rate running away — see substep()'s tail.
const HANDBRAKE_YAW_DAMPING = 1.6
// Extra yaw damping the stability assist applies once body slip has grown past the small excess
// it already tolerates (see substep()'s `slipExcess`) — ramped in by slip, not a step, so it
// doesn't fight ordinary cornering, only an actual slide.
const STABILITY_YAW_DAMPING = 4
// How long after releasing the handbrake the stability assist stays suspended — a spacebar turn
// is exactly the kind of slide a driver asks for on purpose, and ESC fighting it (outside-front
// braking, throttle cut, yaw damping) made the handbrake all but inert with the assist on, the
// default. The brief delay past release covers the moment the driver is still catching the slide
// with countersteer, not yet back to ordinary grip driving.
const HANDBRAKE_ESC_EASE = 0.5
// How long the handbrake's own yaw damping lingers after release, fading out rather than cutting
// off the instant the key is up — the rear tyres don't regain grip the moment the brake releases,
// and without this taper nothing damps yaw during the brief coast before a driver reacts with
// countersteer, even with the assist on (it's still within HANDBRAKE_ESC_EASE above), so the slide
// kept building through exactly the window a real driver spends recovering it.
const HANDBRAKE_YAW_DAMPING_DECAY = 0.8
// Body slip at which an active countersteer gets full mechanical lock rather than the grip-limited
// angle (see substep()'s `lock` blend) — past this, the car is sliding rather than cornering, and
// a driver countersteering out of it needs all the lock available, not the angle sized for a clean
// turn at this speed.
const SLIDE_FULL_LOCK_ANGLE = 0.55 // rad, ~31°
// How fast the digital steer key's smoothed value (steerInput) snaps toward a countersteer
// reversal, vs. the ordinary turn-in/self-centre rates below. The front tyres themselves can
// cancel a handbrake-turn's yaw rate in a few tenths of a second once given full lock (worked out
// from this file's own mass/yawInertia/tyreGrip — nowhere near the ~2.5s a slide was taking to
// recover) — the measured bottleneck was the input smoothing meant for ordinary turn-in treating a
// countersteer reversal the same as winding up a fresh turn from centre, costing ~0.44s before full
// opposite lock was even requested. A real countersteer is a snap correction, not a wind-up.
const STEER_URGENT_RATE = 10

export type TorquePoint = readonly [rpm: number, newtonMetres: number]

export type VehicleParams = {
  mass: number // kg
  yawInertia: number // kg·m²
  wheelInertia: number // kg·m², per wheel
  wheelbase: number // m
  track: number // m
  cgHeight: number // m
  cgToFront: number // m, CG to front axle (the rest of the wheelbase is CG to rear)
  frontalArea: number // m²
  dragCoeff: number
  rollingResistance: number // coefficient; force = coefficient · mass · g
  tyreGrip: number // peak friction coefficient
  slipAnglePeak: number // rad, slip angle at peak lateral force
  slipRatioPeak: number // slip ratio at peak longitudinal force
  wheelRadius: number // m
  steerLockMax: number // rad, front tyre angle at full lock, parking speed
  brakeTorqueFront: number // N·m per wheel, max
  brakeTorqueRear: number
  handbrakeTorqueRear: number // N·m per rear wheel, overrides ABS
  gearRatios: readonly number[] // forward gears, 1st to top
  reverseRatio: number
  finalDrive: number
  drivelineEfficiency: number
  idleRpm: number
  maxRpm: number
  shiftUpRpm: number
  shiftDownRpm: number
  engineBrakeTorque: number // N·m at the crank per rad/s above idle, off-throttle
  torqueCurve: readonly TorquePoint[]
}

export type VehicleState = {
  vx: number // body-frame forward speed, m/s
  vy: number // body-frame rightward speed, m/s
  yawRate: number // rad/s
  yaw: number // rad
  steer: number // current front tyre angle, eased toward the target each substep
  steerInput: number // -1..1, the digital steer key ramped and self-centred to feel analogue
  handbrakeEase: number // seconds since the handbrake was last held; 0 while held
  wheelSpin: [number, number, number, number] // FL, FR, RL, RR angular velocity, rad/s
  gear: number // 0 = reverse, 1..gearRatios.length = forward
  rpm: number
  load: number // 0..1, how hard the engine is pulling right now — for engine sound
  brake: number // 0..1, how hard the brakes are biting right now — for brake lights
  pitch: number
  pitchRate: number
  roll: number
  rollRate: number
  prevAx: number // last substep's body accel, used to load-transfer this substep without iterating
  prevAy: number
  acc: number // fixed-step accumulator, seconds
}

export type VehicleInput = {
  // -1..1: + is the accelerator, - is the brake while moving the other way, or reverse once
  // stopped — the same combined pedal car.ts has always received from main.ts.
  gas: number
  steer: number // -1..1
  handbrake: boolean
  stability: boolean
}

export function createVehicleState(): VehicleState {
  return {
    vx: 0,
    vy: 0,
    yawRate: 0,
    yaw: 0,
    steer: 0,
    steerInput: 0,
    handbrakeEase: Infinity, // no handbrake held yet, so ESC starts active, not suspended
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

function torqueAt(curve: readonly TorquePoint[], rpm: number) {
  if (rpm <= curve[0][0]) return curve[0][1]
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i]
    if (rpm <= r1) {
      const [r0, t0] = curve[i - 1]
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0)
    }
  }
  return 0 // past the last control point: off the end of the rev range
}
// A simplified Pacejka-like slip curve: rises to a peak of 1 at slip = peak, eases off past it
// without ever collapsing back to zero, so a spinning or locked wheel still meets real friction.
const slipCurve = (slip: number, peak: number) => {
  const r = Math.abs(slip) / peak
  const shape = r <= 1 ? (2 * r) / (1 + r * r) : 1 / (1 + 0.6 * (r - 1))
  return Math.sign(slip) * shape
}

// Four wheels' forward/right offset from the CG; front first (FL, FR, RL, RR).
// Wheel positions per parameter set, built once so substeps allocate nothing.
const offsets = new WeakMap<VehicleParams, ReturnType<typeof wheelOffsets>>()
function wheelOffsets(p: VehicleParams) {
  const front = p.cgToFront,
    rear = p.wheelbase - p.cgToFront,
    half = p.track / 2
  return [
    { x: front, y: -half, front: true },
    { x: front, y: half, front: true },
    { x: -rear, y: -half, front: false },
    { x: -rear, y: half, front: false },
  ]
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
  let wheels = offsets.get(p)
  if (!wheels) offsets.set(p, (wheels = wheelOffsets(p)))

  // Pedal interpretation: opposing the current direction of travel while rolling is the brake,
  // not reverse throttle — same rule the old kinematic drive() used.
  const opposing = input.gas !== 0 && Math.sign(input.gas) !== Math.sign(s.vx) && Math.abs(s.vx) > 0.3
  const brakeFrac = opposing ? Math.abs(input.gas) : 0
  const throttle = opposing ? 0 : input.gas
  s.brake = brakeFrac

  // Steering: smooth the digital key itself first — wind up over a few frames, self-centre
  // faster once released — so a tap reads as analogue input, the way an actual steering wheel
  // would, before it ever reaches the tyres (Slow Roads does the same: its own settings separate
  // "steer sensitivity" from a faster "re-center sensitivity").
  const speed = Math.abs(s.vx)
  const bodySlip = Math.atan2(s.vy, Math.max(2, Math.abs(s.vx)))
  // True countersteer: the driver steering against an active slide, not reinforcing it and not just
  // an ordinary corner. Gates both how fast the input itself responds (right below) and how much
  // steering lock a slide recovery gets (further down) — in both cases only when opposing the
  // slide, never when steering the same way as it (which would strengthen the slide's own turn-in
  // instead of catching it).
  const counteringSlide =
    input.steer !== 0 && Math.sign(input.steer) !== Math.sign(bodySlip) && Math.abs(bodySlip) > 0.05
  const steerRampRate = counteringSlide ? STEER_URGENT_RATE : input.steer === 0 ? 7 : 4.5
  s.steerInput += Math.max(-steerRampRate * dt, Math.min(steerRampRate * dt, input.steer - s.steerInput))

  // Full stick asks for the geometric angle that turns the grip-limited radius at this speed
  // (wheelbase / radius, with radius = v²/(μg)) plus the front tyre's own peak slip angle, clamped
  // to the parking-lock angle. Unlike a lock that narrows with speed, this keeps the car turning
  // at speed instead of running nearly straight — the bug the parent thread diagnosed.
  const vSq = Math.max(speed * speed, 4)
  const gripAngle = (p.wheelbase * p.tyreGrip * G) / vSq + p.slipAnglePeak
  const gripLock = Math.min(p.steerLockMax, gripAngle)
  // That grip-limited angle assumes an ordinary, non-sliding corner at the current speed — it's
  // not the angle a driver needs to catch a slide, where the point of countersteer is to redirect
  // the front tyres' own slip angle, not to track a grip-limited radius. Without this, a handbrake
  // slide was uncatchable: the lock clamped the only input that could arrest it. Blend all the way
  // to the full parking lock as the slide gets more extreme — safe here specifically because it's
  // gated to true countersteer only (never while reinforcing the slide), unlike an earlier attempt
  // that blended to full lock regardless of direction and ended up shrinking the handbrake turn's
  // own rotation and nearly stalling a high-speed recovery sideways.
  const slideBlend = counteringSlide ? Math.min(1, Math.abs(bodySlip) / SLIDE_FULL_LOCK_ANGLE) : 0
  const lock = counteringSlide ? gripLock + slideBlend * (p.steerLockMax - gripLock) : gripLock
  const rate = 6 + 10 / (1 + (speed * speed) / 80)
  const targetSteer = -s.steerInput * lock
  s.steer += Math.max(-rate * dt, Math.min(rate * dt, targetSteer - s.steer))

  // Gear selection: reverse only once nearly stopped, else a plain automatic on engine rpm.
  if (throttle < 0) s.gear = 0
  else if (s.gear === 0) {
    if (throttle > 0 && Math.abs(s.vx) < 0.3) s.gear = 1
  } else {
    s.gear = Math.max(1, s.gear)
    const frontSpin = (Math.abs(s.wheelSpin[0]) + Math.abs(s.wheelSpin[1])) / 2
    const rpmAt = (gear: number) =>
      (frontSpin * Math.abs(p.gearRatios[gear - 1]) * p.finalDrive * 30) / Math.PI
    while (s.gear < p.gearRatios.length && rpmAt(s.gear) > p.shiftUpRpm) s.gear++
    while (s.gear > 1 && rpmAt(s.gear) < p.shiftDownRpm) s.gear--
  }
  const ratio = s.gear === 0 ? p.reverseRatio : p.gearRatios[s.gear - 1]
  const gearDir = s.gear === 0 ? -1 : 1
  const frontSpinNow = (Math.abs(s.wheelSpin[0]) + Math.abs(s.wheelSpin[1])) / 2
  const engineRpm = Math.min(
    p.maxRpm,
    Math.max(p.idleRpm, (frontSpinNow * ratio * p.finalDrive * 30) / Math.PI),
  )
  s.rpm = engineRpm

  // Stability: once the body slides more sideways than its forward speed accounts for, brake
  // the front wheel on the slide's outside and trim drive torque, rather than comparing yaw
  // rate to a bicycle-model estimate that collapses once the car is already sliding.
  if (input.handbrake) s.handbrakeEase = 0
  else s.handbrakeEase += dt
  // A spacebar turn is a deliberate slide, not a loss of control — ESC fighting it (below) made
  // the handbrake nearly inert with the assist on, the default. Suspend it while the handbrake is
  // held and briefly after release, while the driver is still catching the slide themselves.
  const escSuspended = input.handbrake || s.handbrakeEase < HANDBRAKE_ESC_EASE
  const slipExcess = input.stability && !escSuspended ? Math.max(0, Math.abs(bodySlip) - 0.1) : 0
  const stabilityThrottleCut = slipExcess > 0 ? Math.max(0.25, 1 - slipExcess * 4) : 1

  const effectiveThrottle = Math.abs(throttle)
  s.load = effectiveThrottle
  const driveTorqueAtWheel =
    effectiveThrottle > 0.01
      ? (torqueAt(p.torqueCurve, engineRpm) *
          ratio *
          p.finalDrive *
          p.drivelineEfficiency *
          effectiveThrottle *
          gearDir *
          stabilityThrottleCut) /
        2
      : 0
  const engineBrakeAtWheel =
    effectiveThrottle <= 0.01 && s.gear !== 0
      ? (p.engineBrakeTorque * Math.max(0, engineRpm - p.idleRpm) * Math.abs(ratio) * p.finalDrive) / 2000
      : 0

  // Static load split by CG position, plus longitudinal and lateral weight transfer from the
  // previous substep's accelerations (one step of lag keeps this explicit, not iterative).
  const frontStatic = (p.mass * G * (p.wheelbase - p.cgToFront)) / p.wheelbase / 2
  const rearStatic = (p.mass * G * p.cgToFront) / p.wheelbase / 2
  const longTransfer = (p.mass * s.prevAx * p.cgHeight) / p.wheelbase / 2
  const latTransfer = (p.mass * s.prevAy * p.cgHeight) / p.track / 2
  for (let i = 0; i < 4; i++) {
    const w = wheels[i]
    const axleStatic = w.front ? frontStatic : rearStatic
    const axleLong = w.front ? -longTransfer : longTransfer
    const axleLat = w.y < 0 ? -latTransfer : latTransfer
    loads[i] = Math.max(0, axleStatic + axleLong + axleLat)
  }

  let fx = 0,
    fy = 0,
    mz = 0
  for (let i = 0; i < 4; i++) {
    const w = wheels[i]
    const vxi = s.vx - s.yawRate * w.y,
      vyi = s.vy + s.yawRate * w.x
    const delta = w.front ? s.steer : 0
    const vLong = vxi * Math.cos(delta) + vyi * Math.sin(delta)
    const vLat = -vxi * Math.sin(delta) + vyi * Math.cos(delta)
    const vDen = Math.max(Math.abs(vLong), V_FLOOR)
    const slipRatio = (s.wheelSpin[i] * p.wheelRadius - vLong) / vDen
    const slipAngle = Math.atan2(vLat, vDen)

    const load = loads[i]
    const avail = p.tyreGrip * load
    let fxTyre = slipCurve(slipRatio, p.slipRatioPeak) * avail
    let fyTyre = -slipCurve(slipAngle, p.slipAnglePeak) * avail
    const mag = Math.hypot(fxTyre, fyTyre)
    if (mag > avail && mag > 0) {
      fxTyre *= avail / mag
      fyTyre *= avail / mag
    }
    // A locked-ish rear tyre bites noticeably less sideways than a free-rolling one even short of
    // full lock (its slip ratio has already eaten part of the contact patch), which the combined-
    // slip clip above barely reflects at a moderate slip ratio — so the rear would otherwise just
    // corner harder under the handbrake instead of sliding. This direct cut is what actually lets
    // the back end step out.
    if (input.handbrake && !w.front) fyTyre *= HANDBRAKE_REAR_LATERAL_GRIP

    // ABS and traction control each solve for the torque that would land the wheel exactly on
    // the peak-slip boundary by the end of this substep (given this substep's own tyre force),
    // then cap the pedal's request to that — so neither one overshoots into a deep lock or an
    // open-ended spin the way checking only the start-of-substep slip against a threshold would.
    const spinForPeakUp = (vLong + p.slipRatioPeak * vDen) / p.wheelRadius
    const spinForPeakDown = (vLong - p.slipRatioPeak * vDen) / p.wheelRadius
    const spinSign = Math.sign(s.wheelSpin[i]) || Math.sign(vLong) || 1
    const budget = (target: number) => ((target - s.wheelSpin[i]) * p.wheelInertia) / dt

    let brakeTorque = w.front ? brakeFrac * p.brakeTorqueFront : brakeFrac * p.brakeTorqueRear
    if (input.handbrake && !w.front) {
      // Progressive rear slide: aim for a slip ratio well past the tyre's peak — deep into the
      // slide, but short of a dead lock — using the same torque-budget trick as ABS below, just
      // aimed at a deeper target. A flat full-lock torque (the old behaviour) saturates the tyre's
      // friction circle on longitudinal slip alone, so the rear's lateral grip collapses the
      // instant the key is pressed; targeting a slip short of full lock keeps a little grip in
      // reserve so the slide steps out instead of snapping sideways.
      const spinForSlide = (vLong - HANDBRAKE_SLIP_TARGET * vDen) / p.wheelRadius
      const needed = (-fxTyre * p.wheelRadius - budget(spinForSlide)) * spinSign
      brakeTorque = Math.max(brakeTorque, Math.min(p.handbrakeTorqueRear, Math.max(0, needed)))
    }
    // Stability: brake the front wheel on the slide's outside, same as the pedal's own brake,
    // so it's governed by ABS too and never locks that wheel outright.
    if (w.front && slipExcess > 0 && speed > 3) {
      const outside = bodySlip > 0 ? w.y > 0 : w.y < 0
      if (outside)
        brakeTorque = Math.max(brakeTorque, Math.min(p.brakeTorqueFront, slipExcess * p.mass * 1.5))
    }
    const absGoverned = brakeTorque > 0 && !(input.handbrake && !w.front)
    if (absGoverned) {
      // Below walking pace, vDen is pinned at V_FLOOR (the slip-ratio denominator can't shrink any
      // further), so the peak-slip target barely moves even as wheelSpin swings — placing wheelSpin
      // there in exactly one substep then overshoots, and the tyre's own reaction force (fxTyre,
      // itself a function of the very slip this is solving for) swings with it, flipping brakeTorque
      // between 0 and the pedal's full request every substep instead of converging. Softening the
      // target to a several-substep approach there removes that chatter — and with it, the brake
      // pedal actually working again at exactly the speeds where parking, reversing out of a spot
      // and three-point turns live — without changing anything about how ABS governs at real speed.
      const absTau = speed > 2 ? dt : dt * 8
      const needed =
        (-fxTyre * p.wheelRadius - ((spinForPeakDown - s.wheelSpin[i]) * p.wheelInertia) / absTau) * spinSign
      brakeTorque = Math.min(brakeTorque, Math.max(0, needed))
    }

    let drive = w.front ? driveTorqueAtWheel : 0
    if (w.front && effectiveThrottle > 0.01) {
      // Same torque-budget cap as the forward case, mirrored: reverse drive is negative, so the
      // boundary is the spin that puts slip at -peak, and the clamp keeps drive no more negative
      // than what reaches it. Without this, reverse had no traction control at all and just spun
      // the wheel up without moving the car.
      if (gearDir > 0) {
        const needed = budget(spinForPeakUp) + fxTyre * p.wheelRadius
        drive = Math.min(drive, Math.max(0, needed))
      } else {
        const needed = budget(spinForPeakDown) + fxTyre * p.wheelRadius
        drive = Math.max(drive, Math.min(0, needed))
      }
    }
    const engineBrake = w.front ? engineBrakeAtWheel : 0
    const netTorque = drive - brakeTorque * spinSign - engineBrake * spinSign - fxTyre * p.wheelRadius
    s.wheelSpin[i] += (netTorque / p.wheelInertia) * dt

    const fxBody = fxTyre * Math.cos(delta) - fyTyre * Math.sin(delta)
    const fyBody = fxTyre * Math.sin(delta) + fyTyre * Math.cos(delta)
    fx += fxBody
    fy += fyBody
    mz += w.x * fyBody - w.y * fxBody
  }
  // A handbrake slide's rear tyres are already past peak slip, so they give the chassis little of
  // the restoring moment a gripped tyre normally provides; without make-up damping here, the yaw
  // rate runs away into an uncatchable spin instead of settling at a holdable slide angle. Tapers
  // out over HANDBRAKE_YAW_DAMPING_DECAY after release rather than cutting off at the key-up, and
  // applies regardless of the stability assist — a handbrake turn needs to be controllable on its
  // own, not only with ESC on.
  const handbrakeDamping = Math.max(0, 1 - s.handbrakeEase / HANDBRAKE_YAW_DAMPING_DECAY)
  if (handbrakeDamping > 0) mz -= HANDBRAKE_YAW_DAMPING * handbrakeDamping * p.yawInertia * s.yawRate
  // Stability assist: once a slide is big enough to be past the tyres' own peak slip angle, a
  // gripped tyre's own restoring moment falls off too (same slipCurve, same shape, every wheel),
  // which is realistic but leaves counter-steering alone too slow to catch anything but a small
  // slide — stability assist is the one place this game lets a driver recover a bigger one, by
  // standing in for the rest of what a real stability-control system (and a skilled countersteer)
  // would do beyond single-wheel braking.
  if (input.stability && slipExcess > 0)
    mz -= STABILITY_YAW_DAMPING * p.yawInertia * s.yawRate * Math.min(1, slipExcess * 3)

  // Aero drag and rolling resistance, straight-line forces only.
  const drag = 0.5 * AIR_DENSITY * p.dragCoeff * p.frontalArea * s.vx * Math.abs(s.vx)
  const rolling = Math.abs(s.vx) > 0.05 ? p.rollingResistance * p.mass * G * Math.sign(s.vx) : 0
  fx -= drag + rolling

  // vx/vy integrate in the rotating body frame, so their own derivatives need the Coriolis/
  // centripetal coupling terms (vy·yawRate, vx·yawRate) alongside the force — that's correct for
  // the equations of motion, but it means these two are NOT the acceleration the chassis actually
  // feels: in a steady turn vy is ~constant, so dvy/dt is ~0 even though the car is pulling real
  // lateral g. Weight transfer and suspension need the true specific force, fx/m and fy/m, kept
  // separately below — using dvy/dt there (the old bug) made load transfer and body roll collapse
  // to ~0 mid-corner and only spike on transients.
  const ax = fx / p.mass + s.vy * s.yawRate
  const ay = fy / p.mass - s.vx * s.yawRate
  const yawAccel = mz / p.yawInertia
  s.vx += ax * dt
  s.vy += ay * dt
  s.yawRate += yawAccel * dt
  s.yaw = Math.atan2(Math.sin(s.yaw + s.yawRate * dt), Math.cos(s.yaw + s.yawRate * dt))
  s.prevAx = fx / p.mass
  s.prevAy = fy / p.mass

  // Suspension: a critically damped spring pulls pitch/roll toward what the weight transfer
  // calls for, so dive, squat and lean lag the acceleration instead of tracking it instantly.
  const spring = (value: number, rate: number, target: number, k: number) => {
    const accel = (target - value) * k - rate * 2 * Math.sqrt(k)
    return [value + rate * dt, rate + accel * dt] as const
  }
  // Same true-specific-force fix as prevAx/prevAy above: pitch/roll must lean on what the chassis
  // actually feels, not the rotating-frame dvx/dt, dvy/dt — the car should lean outward through a
  // steady corner, not just on the way in and out of one.
  const targetPitch = -s.prevAx * 0.02,
    targetRoll = s.prevAy * 0.028
  ;[s.pitch, s.pitchRate] = spring(s.pitch, s.pitchRate, targetPitch, 55)
  ;[s.roll, s.rollRate] = spring(s.roll, s.rollRate, targetRoll, 55)
}

export type VehicleType = 'cityCar' | 'hatchback' | 'estate' | 'suv' | 'van'

// Parameter sets for the five v2 car types (spec Q3). wheelbase/track are measured from each
// type's glTF model (scripts/cars/build.mjs); cgToFront keeps each type's original front/rear
// weight-distribution ratio scaled onto the real wheelbase.
export const VEHICLE_TYPES: Record<VehicleType, VehicleParams> = {
  cityCar: {
    mass: 1050,
    yawInertia: 1450,
    wheelInertia: 1.0,
    wheelbase: 2.291,
    track: 1.511,
    cgHeight: 0.52,
    cgToFront: 0.982,
    frontalArea: 2.1,
    dragCoeff: 0.32,
    rollingResistance: 0.012,
    tyreGrip: 1.05,
    slipAnglePeak: 0.13,
    slipRatioPeak: 0.11,
    wheelRadius: 0.29,
    steerLockMax: 0.62,
    brakeTorqueFront: 1500,
    brakeTorqueRear: 700,
    handbrakeTorqueRear: 2200,
    gearRatios: [3.9, 2.3, 1.5, 1.1, 0.86],
    reverseRatio: 3.6,
    finalDrive: 4.1,
    drivelineEfficiency: 0.9,
    idleRpm: 850,
    maxRpm: 6400,
    shiftUpRpm: 5800,
    shiftDownRpm: 1700,
    engineBrakeTorque: 55,
    torqueCurve: [
      [850, 110],
      [2000, 158],
      [3000, 162],
      [4500, 145],
      [5800, 110],
      [6400, 60],
    ],
  },
  hatchback: {
    mass: 1250,
    yawInertia: 1800,
    wheelInertia: 1.15,
    wheelbase: 2.613,
    track: 1.834,
    cgHeight: 0.53,
    cgToFront: 1.113,
    frontalArea: 2.2,
    dragCoeff: 0.3,
    rollingResistance: 0.012,
    tyreGrip: 1.1,
    slipAnglePeak: 0.13,
    slipRatioPeak: 0.11,
    wheelRadius: 0.31,
    steerLockMax: 0.58,
    brakeTorqueFront: 1900,
    brakeTorqueRear: 850,
    handbrakeTorqueRear: 2600,
    gearRatios: [3.7, 2.1, 1.4, 1.03, 0.82, 0.66],
    reverseRatio: 3.4,
    finalDrive: 3.9,
    drivelineEfficiency: 0.9,
    idleRpm: 800,
    maxRpm: 6600,
    shiftUpRpm: 6000,
    shiftDownRpm: 1600,
    engineBrakeTorque: 65,
    torqueCurve: [
      [800, 150],
      [1900, 230],
      [4000, 225],
      [5000, 190],
      [6000, 140],
      [6600, 80],
    ],
  },
  estate: {
    mass: 1400,
    yawInertia: 2200,
    wheelInertia: 1.3,
    wheelbase: 2.406,
    track: 1.688,
    cgHeight: 0.55,
    cgToFront: 1.071,
    frontalArea: 2.35,
    dragCoeff: 0.29,
    rollingResistance: 0.012,
    tyreGrip: 1.1,
    slipAnglePeak: 0.13,
    slipRatioPeak: 0.11,
    wheelRadius: 0.32,
    steerLockMax: 0.55,
    brakeTorqueFront: 2200,
    brakeTorqueRear: 1000,
    handbrakeTorqueRear: 2900,
    gearRatios: [3.6, 2.05, 1.37, 1.0, 0.8, 0.64],
    reverseRatio: 3.3,
    finalDrive: 3.7,
    drivelineEfficiency: 0.9,
    idleRpm: 800,
    maxRpm: 6400,
    shiftUpRpm: 5800,
    shiftDownRpm: 1500,
    engineBrakeTorque: 75,
    torqueCurve: [
      [800, 210],
      [1750, 330],
      [3800, 320],
      [4800, 270],
      [5800, 200],
      [6400, 110],
    ],
  },
  suv: {
    mass: 1480,
    yawInertia: 2500,
    wheelInertia: 1.5,
    wheelbase: 2.685,
    track: 1.605,
    cgHeight: 0.64,
    cgToFront: 1.152,
    frontalArea: 2.6,
    dragCoeff: 0.36,
    rollingResistance: 0.013,
    tyreGrip: 0.98,
    slipAnglePeak: 0.14,
    slipRatioPeak: 0.12,
    wheelRadius: 0.35,
    steerLockMax: 0.55,
    brakeTorqueFront: 2100,
    brakeTorqueRear: 950,
    handbrakeTorqueRear: 2800,
    gearRatios: [3.8, 2.15, 1.42, 1.04, 0.83, 0.67],
    reverseRatio: 3.4,
    finalDrive: 3.9,
    drivelineEfficiency: 0.89,
    idleRpm: 800,
    maxRpm: 6200,
    shiftUpRpm: 5600,
    shiftDownRpm: 1600,
    engineBrakeTorque: 70,
    torqueCurve: [
      [800, 175],
      [1750, 255],
      [3800, 250],
      [4800, 215],
      [5600, 165],
      [6200, 95],
    ],
  },
  van: {
    mass: 2200,
    yawInertia: 3600,
    wheelInertia: 2.0,
    wheelbase: 3.122,
    track: 2.129,
    cgHeight: 0.78,
    cgToFront: 1.467,
    frontalArea: 3.6,
    dragCoeff: 0.36,
    rollingResistance: 0.014,
    tyreGrip: 0.85,
    slipAnglePeak: 0.15,
    slipRatioPeak: 0.13,
    wheelRadius: 0.36,
    steerLockMax: 0.5,
    brakeTorqueFront: 2800,
    brakeTorqueRear: 1300,
    handbrakeTorqueRear: 3400,
    gearRatios: [4.0, 2.3, 1.6, 1.15, 0.9, 0.72],
    reverseRatio: 3.6,
    finalDrive: 4.3,
    drivelineEfficiency: 0.87,
    idleRpm: 800,
    maxRpm: 4400,
    shiftUpRpm: 3900,
    shiftDownRpm: 1300,
    engineBrakeTorque: 95,
    torqueCurve: [
      [800, 230],
      [1600, 340],
      [2600, 335],
      [3200, 290],
      [3900, 230],
      [4400, 150],
    ],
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

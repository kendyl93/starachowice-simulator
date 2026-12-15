import * as T from 'three'
import { box } from './art'
import { rig as mergeRigid } from './actors'
import type { gameAudio } from './audio'
import { block, canMove, elevation, offset, unobstruct, woodenDeck, type Path, type Point } from './geo'
import type { Assists } from './input'
import { carKinds, fleet, sedan, type Model, type Pose } from './traffic'
import {
  createVehicleState,
  stepVehicle,
  VEHICLE_TYPES,
  type VehicleParams,
  type VehicleType,
} from './vehicle'
import type { DriveSound } from './carSound'

// Parked cars register here while the world is built; the player can drive any of them.
type Spot = { p: Point; yaw: number; floor: number; color: number; model: Model; shape: Path; moved: boolean }
const lot: Spot[] = []
const HALF_W = 0.92,
  HALF_L = 2.12
export function parkCar(p: Point, yaw: number, color: number, model: Model = sedan) {
  lot.push({ p, yaw, floor: elevation(p), color, model, shape: block(p, 1.84, 4.24, yaw), moved: false })
}

// Body geometry for the settle() suspension sample and the collision outline: one generic shape
// for every model, since the five v2 types don't have distinct meshes yet (J1). The sim-lite
// physics itself (src/vehicle.ts) already uses each type's own wheelbase, track and mass.
const WHEELBASE = 2.72,
  TRACK = 1.71
// Body outline at the kerb-check radius of solid(): corners, ends and both sides.
const outline: Point[] = [
  ...[-0.62, 0, 0.62].flatMap(
    (x) =>
      [
        [x, 1.78],
        [x, -1.78],
      ] as Point[],
  ),
  ...[-1.07, -0.36, 0.36, 1.07].flatMap(
    (z) =>
      [
        [-0.62, z],
        [0.62, z],
      ] as Point[],
  ),
]
// Above this the car knocks people and the scooter flying; below it nudges them aside.
export const KNOCK = 6 / 3.6
// How far p is from the car body; zero inside.
export function gap(c: { x: number; z: number; yaw: number }, [x, z]: Point) {
  const dx = x - c.x,
    dz = z - c.z,
    s = Math.sin(c.yaw),
    k = Math.cos(c.yaw)
  return Math.hypot(
    Math.max(0, Math.abs(dx * k - dz * s) - HALF_W),
    Math.max(0, Math.abs(dx * s + dz * k) - HALF_L),
  )
}
// y from the deck or ground under both axles; pitch and roll follow the slope. Returns the raw
// ground-following tilt (no suspension added) so D3's chase cam can turn a sudden change in it
// — a kerb or a pothole — into a small jolt.
function settle(o: T.Object3D, [x, z]: Point, yaw: number, floor: number, pitch = 0, roll = 0) {
  const h = (right: number, forward: number) => elevation(offset([x, z], yaw, right, forward), floor)
  const front = h(0, WHEELBASE / 2),
    rear = h(0, -WHEELBASE / 2)
  const terrainPitch = Math.atan2(front - rear, WHEELBASE),
    terrainRoll = Math.atan2(h(TRACK / 2, 0) - h(-TRACK / 2, 0), TRACK)
  o.position.set(x, (front + rear) / 2 + 0.045, z)
  o.rotation.set(terrainPitch + pitch, yaw, terrainRoll + roll, 'YXZ')
  return { terrainPitch, terrainRoll }
}

// Something the car knocks flies off like a leaf: thrown along and out to the side it was hit
// on, with lift and a spin, then bounces, slides to rest and stays. Blocked moves bounce back,
// so it never ends up in a wall, a car or the water.
export type Fling = { v: Point; vy: number; h: number; spin: number; turn: number; rest: boolean }
export function fling(c: Pose, [x, z]: Point, lift = 1): Fling {
  const s = Math.sin(c.yaw),
    k = Math.cos(c.yaw),
    v = Math.abs(c.speed),
    ahead = Math.sign(c.speed) * v * 0.75
  const side = Math.sign((x - c.x) * k - (z - c.z) * s) || 1,
    aside = (1.6 + v * 0.4) * side
  return {
    v: [-s * ahead + k * aside, -k * ahead - s * aside],
    vy: (2.4 + v * 0.3) * lift,
    h: 0,
    spin: 0,
    turn: (Math.random() < 0.5 ? -1 : 1) * (5 + v * 0.5),
    rest: false,
  }
}
export function fly(f: Fling, p: Point, dt: number): Point {
  const air = f.h > 0 || f.vy > 0
  if (air) {
    f.vy -= 13 * dt
    f.h += f.vy * dt
    f.spin += f.turn * dt
    if (f.h <= 0) [f.h, f.vy] = [0, f.vy < -3 ? -f.vy * 0.3 : 0]
  }
  // Light air drag; on the ground, friction slides it to a stop.
  const speed = Math.hypot(...f.v),
    slow = air ? speed * 0.5 * dt : 7 * dt
  f.v = speed > slow ? [f.v[0] * (1 - slow / speed), f.v[1] * (1 - slow / speed)] : [0, 0]
  f.rest = !f.v[0] && !f.v[1] && !f.h && !f.vy
  const q: Point = [p[0] + f.v[0] * dt, p[1] + f.v[1] * dt]
  if (canMove(q, undefined, true)) return q
  f.v = [-f.v[0] * 0.35, -f.v[1] * 0.35]
  return p
}

// The model's wheel cylinders move onto steer and spin pivots; a pale bar shows them turning.
function rig(scene: T.Scene, model: Model, color: number) {
  const g = new T.Group()
  model(g, color)
  const wheels = new Map<
    string,
    { steer: T.Group; spin: T.Group; front: boolean; side: number; outer: number }
  >()
  for (const m of [...g.children]) {
    if (!(m instanceof T.Mesh) || !(m.geometry instanceof T.CylinderGeometry) || m.position.y > 0.6) continue
    const key = `${Math.sign(m.position.x)},${Math.sign(m.position.z)}`
    if (!wheels.has(key)) {
      const steer = new T.Group()
      steer.position.copy(m.position)
      steer.add(new T.Group())
      g.add(steer)
      wheels.set(key, {
        steer,
        spin: steer.children[0] as T.Group,
        front: m.position.z < 0,
        side: Math.sign(m.position.x),
        outer: 0,
      })
    }
    const w = wheels.get(key)!
    m.position.sub(w.steer.position)
    w.outer = Math.max(w.outer, Math.abs(m.position.x) + m.scale.y / 2)
    w.spin.add(m)
  }
  for (const w of wheels.values()) {
    for (const [h, d] of [
      [0.46, 0.07],
      [0.07, 0.46],
    ])
      box(w.spin, 0xb9b3a5, w.side * (w.outer + 0.004), 0, 0, 0.01, h, d)
    mergeRigid(w.spin) // tyre, rim and the pale turn-indicator bars: one draw per wheel
  }
  mergeRigid(g) // the body panels, now that the wheels have moved into their own groups
  scene.add(g)
  return { g, wheels: [...wheels.values()] }
}

// A car somebody else is driving: the parked sedan's body and wheels, placed from what that
// player sends. Wheels roll with the speed and turn with the steering.
export function remoteCar(scene: T.Scene, color: number) {
  const body = rig(scene, sedan, color)
  return {
    place(p: Point, yaw: number, floor: number, speed: number, steer: number, dt: number) {
      settle(body.g, p, yaw, floor)
      for (const w of body.wheels) {
        if (w.front) w.steer.rotation.y = steer
        w.spin.rotation.x -= (speed * dt) / 0.35
      }
    },
    // Paint boxes and wheels are shared primitives, so there is nothing to free.
    remove: () => scene.remove(body.g),
  }
}
// Steering angle that turns a car doing `speed` at `yawRate`, within the lock the player's car has.
export const steering = (speed: number, yawRate: number) =>
  Math.abs(speed) < 0.8
    ? 0
    : T.MathUtils.clamp(Math.atan((yawRate * WHEELBASE) / speed), -carKinds[0].lock, carKinds[0].lock)

export function cars(
  scene: T.Scene,
  audio: ReturnType<typeof gameAudio>,
  rumble: (strength: number, ms: number) => void = () => {},
  assists: Assists = { stability: true },
) {
  // Instance the parked rows per model and 96 m cell, so distant ones are culled.
  const cells = new Map<string, Spot[]>(),
    models: Model[] = []
  for (const s of lot) {
    if (!models.includes(s.model)) models.push(s.model)
    const key = `${models.indexOf(s.model)}:${Math.floor(s.p[0] / 96)},${Math.floor(s.p[1] / 96)}`
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(s)
  }
  const slot = new Map<Spot, { mesh: readonly T.InstancedMesh[]; i: number }>()
  const pose = new T.Object3D()
  function place(s: Spot, show = true) {
    const { mesh, i } = slot.get(s)!
    settle(pose, s.p, s.yaw, s.floor)
    pose.scale.setScalar(show ? 1 : 0)
    pose.updateMatrix()
    for (const m of mesh) {
      m.setMatrixAt(i, pose.matrix)
      m.instanceMatrix.needsUpdate = true
      m.computeBoundingSphere()
    }
  }
  for (const list of cells.values()) {
    const mesh = fleet(scene, list[0].model, list.length, 0.94)
    // Bounds are computed per instance up to `count`, so set it before placing.
    for (const m of mesh) m.count = list.length
    list.forEach((s, i) => {
      slot.set(s, { mesh, i })
      mesh[0].setColorAt(i, new T.Color(s.color))
      place(s)
    })
  }

  let spot: Spot | undefined, body: ReturnType<typeof rig> | undefined, bonnetAnchor: T.Object3D | undefined
  const c = {
    x: 0,
    z: 0,
    floor: 0,
    shift: 0,
    kind: VEHICLE_TYPES.cityCar as VehicleParams,
    kindKey: 'cityCar' as VehicleType,
    // D3's chase cam reads these: a decaying hit strength and a kerb/pothole jolt (the previous
    // frame's ground tilt, so the jolt is a delta, not a level). The audio side (below) reuses the
    // same jolt for its suspension `bump` one-shot instead of computing its own.
    impactPulse: 0,
    bumpPulse: 0,
    prevTerrainPitch: 0,
    prevTerrainRoll: 0,
    ...createVehicleState(),
  }
  // Reused every frame so reading the bonnet cam's pose allocates nothing.
  const bonnetPos = new T.Vector3(),
    bonnetQuat = new T.Quaternion()
  const moved: Spot[] = []
  // Reused every frame so the audio update allocates nothing (src/vehicle.ts's own discipline).
  const dyn: DriveSound = { type: 'cityCar', slip: 0, braking: 0, shift: 0 }

  // How hard the tyres are sliding right now: src/vehicle.ts's own slip-ratio/slip-angle formula,
  // replayed once a frame (not once a substep — plenty for sound) so squeal doesn't need
  // vehicle.ts to expose a dedicated field.
  function wheelSlip() {
    const { wheelbase, cgToFront, track, wheelRadius, slipRatioPeak, slipAnglePeak } = c.kind
    const front = cgToFront,
      rear = wheelbase - cgToFront,
      half = track / 2
    let worst = 0
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2,
        wx = isFront ? front : -rear,
        wy = (i % 2 ? 1 : -1) * half
      const vxi = c.vx - c.yawRate * wy,
        vyi = c.vy + c.yawRate * wx
      const delta = isFront ? c.steer : 0
      const vLong = vxi * Math.cos(delta) + vyi * Math.sin(delta)
      const vLat = -vxi * Math.sin(delta) + vyi * Math.cos(delta)
      const vDen = Math.max(Math.abs(vLong), 1)
      worst = Math.max(
        worst,
        Math.abs((c.wheelSpin[i] * wheelRadius - vLong) / vDen) / slipRatioPeak,
        Math.abs(Math.atan2(vLat, vDen)) / slipAnglePeak,
      )
    }
    return worst
  }

  // The nearest parked car within a step or two of the player.
  function near(p: Point, floor: number) {
    let best: Spot | undefined,
      d = 1.3
    for (const s of lot) {
      if (Math.abs(s.p[0] - p[0]) > 4 || Math.abs(s.p[1] - p[1]) > 4 || Math.abs(s.floor - floor) > 1.2)
        continue
      const g = gap({ x: s.p[0], z: s.p[1], yaw: s.yaw }, p)
      if (g < d) [best, d] = [s, g]
    }
    return best
  }
  function enter(s: Spot) {
    spot = s
    unobstruct(s.shape)
    place(s, false)
    if (moved.includes(s)) moved.splice(moved.indexOf(s), 1)
    body = rig(scene, s.model, s.color)
    bonnetAnchor = new T.Object3D()
    // ~1.2 m up and just ahead of the windscreen (D3 bonnet cam); the one shared body shape
    // (HALF_L above) stands in for all five v2 types until J1 brings their real meshes.
    bonnetAnchor.position.set(0, 1.16, -1.15)
    body.g.add(bonnetAnchor)
    const kind = carKinds.find((k) => k.model === s.model) ?? carKinds[0]
    Object.assign(c, createVehicleState())
    Object.assign(c, {
      x: s.p[0],
      z: s.p[1],
      yaw: s.yaw,
      floor: s.floor,
      shift: 0,
      impactPulse: 0,
      bumpPulse: 0,
      prevTerrainPitch: 0,
      prevTerrainRoll: 0,
    })
    c.kind = VEHICLE_TYPES[kind.type]
    c.kindKey = kind.type
    c.rpm = c.kind.idleRpm
    drive(0, 0, 0, false)
  }
  // Park where we stand and return a free spot beside the car, driver's side first.
  // Without `force`, refuse (undefined) when there's no room to get out.
  function exit(force = false) {
    if (!spot) return
    const p: Point = [c.x, c.z],
      shape = block(p, 1.84, 4.24, c.yaw)
    const door = [
      [-1.75, 0.3],
      [1.75, 0.3],
      [0, -3.1],
      [0, 3.1],
    ]
      .map(([x, f]) => offset(p, c.yaw, x, f))
      .find((q) => canMove(q, c.floor))
    if (!door && !force) {
      unobstruct(shape)
      return
    }
    Object.assign(spot, { p, yaw: c.yaw, floor: c.floor, shape, moved: true })
    place(spot)
    moved.push(spot)
    scene.remove(body!.g)
    spot = body = bonnetAnchor = undefined
    c.vx = c.vy = c.yawRate = 0
    audio.car(0, 0, 0)
    return door ?? p
  }

  // Sim-lite physics (src/vehicle.ts) owns the rigid body, tyres, engine, gearbox and assists;
  // this just steps it, then moves and collides the result on the 2D grid the way the old
  // kinematic model did. throttle: W +1 … S −1; steer: D +1 … A −1. `knock` throws people and
  // the scooter aside and returns how many flew; each costs a little speed.
  function drive(
    dt: number,
    throttle: number,
    steer: number,
    handbrake: boolean,
    knock: (c: Pose) => number = () => 0,
  ) {
    if (!spot || !body) return 0
    const from = c.yaw,
      prevGear = c.gear
    stepVehicle(c, c.kind, { gas: throttle, steer, handbrake, stability: assists.stability }, dt)
    c.shift = prevGear !== c.gear && prevGear && c.gear ? 0.22 : Math.max(0, c.shift - dt)
    c.impactPulse = Math.max(0, c.impactPulse - dt * 3)
    const braking = handbrake ? 1 : throttle < 0 && c.vx > 1 ? Math.min(1, -throttle) : 0

    // Sub-steps of at most 15 cm can't cross the 32 cm margin round any wall or car.
    const free = (p: Point, yaw: number) =>
      outline.every(([x, z]) => {
        const q = offset(p, yaw, x, -z)
        return canMove(q, c.floor, true) && !woodenDeck(q)
      })
    const right = c.vy * dt,
      forward = c.vx * dt,
      dist = Math.hypot(right, forward),
      n = Math.ceil(dist / 0.15)
    for (let j = 0; j < n; j++) {
      const here: Point = [c.x, c.z],
        next = offset(here, c.yaw, right / n, forward / n),
        step = dist / n
      // Full move, then without the turn, then slide along the obstacle losing speed.
      const ok = (
        [
          [next, c.yaw],
          [next, from],
          [[next[0], here[1]], from],
          [[here[0], next[1]], from],
        ] as [Point, number][]
      ).find(
        ([p, yaw], i) => (i < 2 || Math.hypot(p[0] - here[0], p[1] - here[1]) > step * 0.3) && free(p, yaw),
      )
      if (!ok) {
        const impact = Math.hypot(c.vx, c.vy)
        if (impact > 2.5) {
          const strength = Math.min(1, impact / 14)
          audio.thud(strength)
          rumble(strength, 160)
          c.impactPulse = Math.max(c.impactPulse, strength)
        }
        const bounce = impact > 3 ? -0.12 : 0
        c.vx *= bounce
        c.vy *= bounce
        c.yaw = from
        break
      }
      ;[[c.x, c.z], c.yaw] = ok
      if (ok[0] !== next) {
        const scale = 0.5 + (0.5 * Math.hypot(c.x - here[0], c.z - here[1])) / step
        c.vx *= scale
        c.vy *= scale
      }
      c.floor = elevation([c.x, c.z], c.floor)
      const hits = knock({ x: c.x, z: c.z, yaw: c.yaw, speed: c.vx })
      if (hits) {
        c.vx *= 0.92 ** hits
        c.vy *= 0.92 ** hits
        audio.thud(0.1, 175)
        rumble(0.18, 90)
        c.impactPulse = Math.max(c.impactPulse, 0.12)
      }
    }

    const { terrainPitch, terrainRoll } = settle(body.g, [c.x, c.z], c.yaw, c.floor, c.pitch, c.roll)
    const jolt = Math.abs(terrainPitch - c.prevTerrainPitch) + Math.abs(terrainRoll - c.prevTerrainRoll)
    c.bumpPulse = Math.max(0, c.bumpPulse - dt * 5, Math.min(1, jolt * 9))
    c.prevTerrainPitch = terrainPitch
    c.prevTerrainRoll = terrainRoll
    // Edge-triggered on the instant jolt, not the decaying bumpPulse, so one kerb hit is one thump.
    if (jolt > 0.1 && Math.abs(c.vx) > 0.5) audio.bump(Math.min(1, jolt * 6))
    for (const w of body.wheels) {
      const spin = c.wheelSpin[(w.front ? 0 : 2) + (w.side > 0 ? 1 : 0)]
      if (w.front) w.steer.rotation.y = c.steer
      w.spin.rotation.x -= spin * dt
    }

    dyn.type = c.kindKey
    dyn.slip = wheelSlip()
    dyn.braking = braking
    dyn.shift = c.shift > 0 ? Math.min(1, c.shift / 0.22) : 0
    audio.car(c.rpm, c.load, Math.abs(c.vx), dyn)
    return dist
  }

  // The bonnet cam's exact pose (D3): rigidly mounted, so it reads the body's full transform —
  // suspension pitch/roll and ground-following tilt both included — not a recomputation of it.
  function bonnetView() {
    if (!body || !bonnetAnchor) return undefined
    bonnetAnchor.updateWorldMatrix(true, false)
    bonnetAnchor.getWorldPosition(bonnetPos)
    bonnetAnchor.getWorldQuaternion(bonnetQuat)
    return { position: bonnetPos, quaternion: bonnetQuat }
  }

  return {
    near,
    enter,
    exit,
    drive,
    driving: () => !!spot,
    at: (): Point => [c.x, c.z],
    floor: () => c.floor,
    color: () => spot?.color ?? 0,
    yaw: () => c.yaw,
    speed: () => c.vx,
    // D3's chase and bonnet cams.
    yawRate: () => c.yawRate,
    pitch: () => c.pitch,
    roll: () => c.roll,
    accelX: () => c.prevAx,
    accelY: () => c.prevAy,
    shiftPulse: () => c.shift,
    impactPulse: () => c.impactPulse,
    bumpPulse: () => c.bumpPulse,
    bonnetView,
    // HUD readout: gear (0 = reverse), rpm against this car's own idle/max/redline.
    gear: () => c.gear,
    rpm: () => c.rpm,
    idleRpm: () => c.kind.idleRpm,
    maxRpm: () => c.kind.maxRpm,
    redlineRpm: () => c.kind.shiftUpRpm,
    shifting: () => c.shift > 0,
    // The driven car and the ones the player left, for traffic and pedestrians.
    bodies: (): Pose[] => [
      ...(spot ? [{ x: c.x, z: c.z, yaw: c.yaw, speed: c.vx }] : []),
      ...moved.map((s) => ({ x: s.p[0], z: s.p[1], yaw: s.yaw, speed: 0 })),
    ],
  }
}

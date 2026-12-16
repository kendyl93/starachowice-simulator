import * as T from 'three'
import { box, sign } from './art'
import type { gameAudio } from './audio'
import { block, canMove, elevation, offset, unobstruct, woodenDeck, type Path, type Point } from './geo'
import { models, type Model } from './carModels'
import { carKinds, fleet, type Pose } from './traffic'

// Parked cars register here while the world is built; the player can drive any of them.
type Spot = { p: Point; yaw: number; floor: number; color: number; model: Model; shape: Path; moved: boolean }
const lot: Spot[] = []
const HALF_W = 0.92,
  HALF_L = 2.12
export const TAXI = 0xf2b705
// The TAXI sign sits on the roof of a car whose roof is `roof` metres high.
function roofSign(g: T.Object3D, roof: number) {
  box(g, 0xfff3d6, 0, roof + 0.075, 0.12, 0.62, 0.15, 0.26)
  for (const [side, yaw] of [
    [1, 0],
    [-1, Math.PI],
  ] as const) {
    const label = new T.Group()
    label.position.set(0, 0, 0.12 + side * 0.135)
    label.rotation.y = yaw
    sign(label, 'TAXI', '#fff3d6', '#16130e', 0.58, 0.12, roof + 0.075, 0)
    g.add(label)
  }
}
export function parkCar(p: Point, yaw: number, color: number, model: Model = models.sedan) {
  lot.push({ p, yaw, floor: elevation(p), color, model, shape: block(p, 1.84, 4.24, yaw), moved: false })
}

// Handling shared by every car. Speeds in m/s, accelerations in m/s²; top speed, pull, steering
// lock and cornering grip instead come from the model's carKinds entry (src/traffic.ts), so a
// sports car is quicker and tighter than a pickup.
const WHEELBASE = 2.72,
  TRACK = 1.71,
  REVERSE = 5.5,
  BACK = 3.2,
  BRAKE = 10,
  HANDBRAKE = 7
// Gear top speeds for the rev counter, as a fraction of the car's own top speed (matches the
// sedan's 7.5/13.5/19 of its 25 m/s).
const gearRatios = [0.3, 0.54, 0.76, 1]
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
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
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
// y from the deck or ground under both axles; pitch and roll follow the slope.
function settle(o: T.Object3D, [x, z]: Point, yaw: number, floor: number, pitch = 0, roll = 0) {
  const h = (right: number, forward: number) => elevation(offset([x, z], yaw, right, forward), floor)
  const front = h(0, WHEELBASE / 2),
    rear = h(0, -WHEELBASE / 2)
  o.position.set(x, (front + rear) / 2 + 0.045, z)
  o.rotation.set(
    Math.atan2(front - rear, WHEELBASE) + pitch,
    yaw,
    Math.atan2(h(TRACK / 2, 0) - h(-TRACK / 2, 0), TRACK) + roll,
    'YXZ',
  )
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

// A car for the player to drive: its own body paint, shared geometry, and a steer and a spin pivot
// on each wheel. A pale bar on the outside of each wheel shows it turning.
const trimMaterial = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94 })
function rig(scene: T.Scene, model: Model, color: number) {
  const g = new T.Group()
  const paint = new T.MeshStandardMaterial({ color, vertexColors: true, flatShading: true, roughness: 0.6 })
  for (const m of [new T.Mesh(model.paint, paint), new T.Mesh(model.trim, trimMaterial)]) {
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  for (const geo of Object.values(model.wheel)) geo.computeBoundingBox()
  const wheels = model.wheels.map((w) => {
    const steer = new T.Group(),
      spin = new T.Group()
    steer.position.set(w.x, w.y, w.z)
    steer.add(spin)
    const tyre = new T.Mesh(model.wheel[w.side], trimMaterial)
    tyre.castShadow = tyre.receiveShadow = true
    spin.add(tyre)
    const outer = w.side * (w.side > 0 ? tyre.geometry.boundingBox!.max.x : -tyre.geometry.boundingBox!.min.x)
    for (const [h, d] of [
      [0.46, 0.07],
      [0.07, 0.46],
    ])
      box(spin, 0xb9b3a5, outer + w.side * 0.004, 0, 0, 0.01, h, d)
    g.add(steer)
    return { steer, spin, front: w.front, side: w.side }
  })
  scene.add(g)
  return { g, wheels, paint }
}

// A car somebody else is driving: the parked sedan's body and wheels, placed from what that
// player sends. Wheels roll with the speed and turn with the steering.
export function remoteCar(scene: T.Scene, color: number) {
  const body = rig(scene, models.sedan, color)
  return {
    place(p: Point, yaw: number, floor: number, speed: number, steer: number, dt: number) {
      settle(body.g, p, yaw, floor)
      for (const w of body.wheels) {
        if (w.front) w.steer.rotation.y = steer
        w.spin.rotation.x -= (speed * dt) / 0.35
      }
    },
    // The geometry is shared; only the paint material belongs to this car.
    remove() {
      scene.remove(body.g)
      body.paint.dispose()
    },
  }
}
// Steering angle that turns a car doing `speed` at `yawRate`, within the lock the player's car has.
export const steering = (speed: number, yawRate: number) =>
  Math.abs(speed) < 0.8
    ? 0
    : T.MathUtils.clamp(Math.atan((yawRate * WHEELBASE) / speed), -carKinds[0].lock, carKinds[0].lock)

export function cars(scene: T.Scene, audio: ReturnType<typeof gameAudio>) {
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

  let spot: Spot | undefined, body: ReturnType<typeof rig> | undefined
  const cab = lot.find((s) => s.color === TAXI),
    cabSign = new T.Group()
  if (cab) {
    roofSign(cabSign, cab.model.roof)
    scene.add(cabSign)
    settle(cabSign, cab.p, cab.yaw, cab.floor)
  }
  const c = {
    x: 0,
    z: 0,
    yaw: 0,
    course: 0,
    speed: 0,
    steer: 0,
    floor: 0,
    pitch: 0,
    roll: 0,
    gear: 1,
    rpm: 0,
    shift: 0,
    top: carKinds[0].top,
    pull: carKinds[0].pull,
    lock: carKinds[0].lock,
    grip: carKinds[0].grip,
  }
  const moved: Spot[] = []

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
    if (s.color === TAXI) {
      roofSign(body.g, s.model.roof)
      cabSign.visible = false
    }
    const kind = carKinds.find((k) => k.model === s.model) ?? carKinds[0]
    Object.assign(c, { x: s.p[0], z: s.p[1], yaw: s.yaw, course: s.yaw, speed: 0, steer: 0, floor: s.floor })
    Object.assign(c, { pitch: 0, roll: 0, gear: 1, rpm: 850 })
    Object.assign(c, { top: kind.top, pull: kind.pull, lock: kind.lock, grip: kind.grip })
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
    if (spot === cab) {
      settle(cabSign, p, c.yaw, c.floor)
      cabSign.visible = true
    }
    moved.push(spot)
    scene.remove(body!.g)
    body!.paint.dispose()
    spot = body = undefined
    c.speed = 0
    audio.car(0, 0, 0)
    return door ?? p
  }

  // Bicycle model: the front wheels steer, yaw rate = v·tan(δ)/wheelbase. The direction of
  // travel trails the body by a grip-limited amount, so fast corners and the handbrake slide.
  // throttle: W +1 … S −1; steer: D +1 … A −1. `knock` throws people and the scooter aside
  // and returns how many flew; each costs a little speed.
  function drive(
    dt: number,
    throttle: number,
    steer: number,
    handbrake: boolean,
    knock: (c: Pose) => number = () => 0,
  ) {
    if (!spot || !body) return 0
    const v = c.speed
    let a = 0
    if (throttle && Math.sign(throttle) !== Math.sign(v) && Math.abs(v) > 0.3) a = BRAKE * throttle
    else if (throttle > 0) a = c.pull * throttle * Math.max(0, 1 - (v / c.top) ** 2)
    else if (throttle < 0) a = BACK * throttle * Math.max(0, 1 - (v / REVERSE) ** 2)
    c.speed += a * dt
    const drag = 0.45 + 0.0016 * v * v + (handbrake ? HANDBRAKE : 0)
    c.speed = Math.sign(c.speed) * Math.max(0, Math.abs(c.speed) - drag * dt)
    const lock = c.lock / (1 + (v * v) / 60)
    c.steer += T.MathUtils.clamp(-steer * lock - c.steer, -2.4 * dt, 2.4 * dt)
    const turn = (c.speed * Math.tan(c.steer)) / WHEELBASE
    const from = c.yaw
    c.yaw = wrap(c.yaw + turn * dt)
    const grip = (handbrake ? 1.6 : 11 - 6 * Math.min(1, Math.abs(v) / c.top)) * c.grip
    const slip = wrap(c.yaw - c.course)
    c.course = wrap(c.course + slip * Math.min(1, dt * grip))
    c.speed *= 1 - Math.min(1, Math.abs(slip) * dt * 0.8)

    // Sub-steps of at most 15 cm can't cross the 32 cm margin round any wall or car.
    const free = (p: Point, yaw: number) =>
      outline.every(([x, z]) => {
        const q = offset(p, yaw, x, -z)
        return canMove(q, c.floor, true) && !woodenDeck(q)
      })
    const dist = c.speed * dt,
      n = Math.ceil(Math.abs(dist) / 0.15)
    for (let j = 0; j < n; j++) {
      const here: Point = [c.x, c.z],
        next = offset(here, c.course, 0, dist / n),
        step = Math.abs(dist / n)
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
        if (Math.abs(c.speed) > 2.5) audio.thud(Math.min(1, Math.abs(c.speed) / 14))
        c.speed = Math.abs(c.speed) > 3 ? -c.speed * 0.12 : 0
        c.yaw = c.course = from
        break
      }
      ;[[c.x, c.z], c.yaw] = ok
      if (c.yaw === from) c.course = from
      if (ok[0] !== next) c.speed *= 0.5 + (0.5 * Math.hypot(c.x - here[0], c.z - here[1])) / step
      c.floor = elevation([c.x, c.z], c.floor)
      const hits = knock({ x: c.x, z: c.z, yaw: c.yaw, speed: c.speed })
      if (hits) {
        c.speed *= 0.92 ** hits
        audio.thud(0.1, 175)
      }
    }

    // Squat under throttle, dive under braking, lean out of corners.
    const surge = dt ? (c.speed - v) / dt : 0
    c.pitch = T.MathUtils.damp(c.pitch, T.MathUtils.clamp(surge, -10, 7) * 0.0045, 6, dt)
    c.roll = T.MathUtils.damp(c.roll, T.MathUtils.clamp(-c.speed * turn * 0.011, -0.07, 0.07), 5, dt)
    settle(body.g, [c.x, c.z], c.yaw, c.floor, c.pitch, c.roll)
    for (const w of body.wheels) {
      if (w.front) w.steer.rotation.y = c.steer
      w.spin.rotation.x -= (c.speed * dt) / 0.35
    }

    // Four-speed automatic for the rev counter; each change lifts off the gas briefly.
    const gears = [REVERSE, ...gearRatios.map((r) => r * c.top)]
    const sp = Math.abs(c.speed),
      gear = c.gear
    if (c.speed < -0.3) c.gear = 0
    else {
      c.gear = Math.max(1, c.gear)
      while (c.gear < 4 && sp > gears[c.gear] * 0.95) c.gear++
      while (c.gear > 1 && sp < gears[c.gear - 1] * 0.6) c.gear--
    }
    const rev = 850 + 5300 * Math.min(1.05, sp / gears[c.gear]) + (sp < 1 ? 900 * Math.abs(throttle) : 0)
    c.rpm = T.MathUtils.damp(c.rpm, rev, 7, dt)
    c.shift = gear !== c.gear && gear && c.gear ? 0.22 : Math.max(0, c.shift - dt)
    // Load: full when pulling hard, easing off as the car nears its pace; none when coasting.
    const pulling = a * Math.sign(c.speed || throttle) > 0 && !c.shift
    audio.car(c.rpm, pulling ? Math.abs(throttle) * (0.35 + 0.65 * Math.min(1, Math.abs(a) / c.pull)) : 0, sp)
    return Math.abs(dist)
  }

  return {
    near,
    cab: () => (cab && cab !== spot ? cab.p : null),
    inCab: () => !!cab && cab === spot,
    enter,
    exit,
    drive,
    driving: () => !!spot,
    at: (): Point => [c.x, c.z],
    floor: () => c.floor,
    color: () => spot?.color ?? 0,
    yaw: () => c.yaw,
    speed: () => c.speed,
    // The driven car and the ones the player left, for traffic and pedestrians.
    bodies: (): Pose[] => [
      ...(spot ? [{ x: c.x, z: c.z, yaw: c.yaw, speed: c.speed }] : []),
      ...moved.map((s) => ({ x: s.p[0], z: s.p[1], yaw: s.yaw, speed: 0 })),
    ],
  }
}

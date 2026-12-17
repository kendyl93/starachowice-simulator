import * as T from 'three'
import { box, sign } from './art'
import type { gameAudio } from './audio'
import {
  angle,
  block,
  canMove,
  distance,
  elevation,
  map,
  offset,
  unobstruct,
  woodenDeck,
  type Path,
  type Point,
} from './geo'
import { handling } from './handling'
import { models, type Model } from './carModels'
import { carKinds, fleet, type Pose } from './traffic'

// Parked cars register here while the world is built; the player can drive any of them.
type Spot = { p: Point; yaw: number; floor: number; color: number; model: Model; shape: Path; moved: boolean }
const lot: Spot[] = []
const HALF_W = 0.92,
  HALF_L = 2.12
export const TAXI = 0xf2b705
// Where the taxi waits for the player: Wysockiego, next to where the game starts.
export const taxiSpot = { p: [1175.55, -1040.32] as Point, yaw: 1.5759 }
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
// Built once per roof height and cloned, so every taxi shares one set of sign textures.
const signs = new Map<number, T.Group>()
export function taxiSign(roof: number) {
  let sign = signs.get(roof)
  if (!sign) {
    sign = new T.Group()
    roofSign(sign, roof)
    signs.set(roof, sign)
  }
  return sign.clone()
}
export function parkCar(p: Point, yaw: number, color: number, model: Model = models.sedan) {
  lot.push({ p, yaw, floor: elevation(p), color, model, shape: block(p, 1.84, 4.24, yaw), moved: false })
}

// Handling shared by every car lives in src/handling.ts (speeds in m/s, accelerations in m/s²).
// Top speed, pull, steering lock and cornering grip also come from the model's carKinds entry
// (src/traffic.ts), so a sports car is quicker and tighter than a pickup.
const WHEELBASE = 2.72,
  TRACK = 1.71
const streets = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'])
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

// A static car for show: yellow with the TAXI sign, solid, never driven. Not part of `lot`.
export function showCar(scene: T.Scene, p: Point, yaw: number, model: Model) {
  const g = new T.Group()
  const paint = new T.MeshStandardMaterial({
    color: TAXI,
    vertexColors: true,
    flatShading: true,
    roughness: 0.94,
  })
  for (const m of [new T.Mesh(model.paint, paint), new T.Mesh(model.fixed, trimMaterial)]) {
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  g.add(taxiSign(model.roof))
  settle(g, p, yaw, elevation(p))
  block(p, 1.84, 4.24, yaw)
  scene.add(g)
}

// A car somebody else is driving: its body and wheels, placed from what that player sends.
// Wheels roll with the speed and turn with the steering.
export function remoteCar(
  scene: T.Scene,
  color: number,
  model: Model = models.sedan,
  taxi = false,
  ghost = false,
) {
  const body = rig(scene, model, color)
  if (taxi) body.g.add(taxiSign(model.roof))
  const faded = ghost ? fade(body.g) : []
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
      for (const m of faded) m.dispose()
    },
  }
}
// A see-through copy of every material in `g` (the trim material is shared with solid cars, so it is
// cloned, never changed), and no shadow: a ghost is a mark on the road, not a car.
function fade(g: T.Object3D, opacity = 0.5) {
  const copies = new Map<T.Material, T.Material>()
  g.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.castShadow = o.receiveShadow = false
    let m = copies.get(o.material)
    if (!m) {
      m = o.material.clone() as T.Material
      m.transparent = true
      m.opacity = opacity
      m.depthWrite = false
      if (m instanceof T.MeshStandardMaterial) m.emissive.setHex(0x3d7fb8)
      copies.set(o.material, m)
    }
    o.material = m
  })
  return [...copies.values()]
}
// Steering angle that turns a car doing `speed` at `yawRate`, within the lock the player's car has.
export const steering = (speed: number, yawRate: number) =>
  Math.abs(speed) < 0.8
    ? 0
    : T.MathUtils.clamp(Math.atan((yawRate * WHEELBASE) / speed), -carKinds[0].lock, carKinds[0].lock)

export function cars(scene: T.Scene, audio: ReturnType<typeof gameAudio>) {
  // Instance the parked rows per model and 96 m cell, so distant ones are culled.
  const cab = lot.find((s) => s.color === TAXI)
  const cells = new Map<string, Spot[]>(),
    models: Model[] = []
  for (const s of lot) {
    // The taxi is not in a row: its model changes when the player picks another one at the Komis.
    if (s === cab) continue
    if (!models.includes(s.model)) models.push(s.model)
    const key = `${models.indexOf(s.model)}:${Math.floor(s.p[0] / 96)},${Math.floor(s.p[1] / 96)}`
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(s)
  }
  const slot = new Map<Spot, { mesh: readonly T.InstancedMesh[]; i: number }>()
  const pose = new T.Object3D()
  const cabBody = new T.Group(),
    cabPaint = new T.Mesh(
      undefined,
      new T.MeshStandardMaterial({ color: TAXI, vertexColors: true, flatShading: true, roughness: 0.94 }),
    ),
    cabTrim = new T.Mesh(undefined, trimMaterial)
  let cabSign: T.Group | undefined
  function dress(model: Model) {
    cabPaint.geometry = model.paint
    cabTrim.geometry = model.fixed
    if (cabSign) cabBody.remove(cabSign)
    cabBody.add((cabSign = taxiSign(model.roof)))
  }
  for (const m of [cabPaint, cabTrim]) {
    m.castShadow = m.receiveShadow = true
    cabBody.add(m)
  }
  scene.add(cabBody)
  function place(s: Spot, show = true) {
    if (s === cab) {
      settle(cabBody, s.p, s.yaw, s.floor)
      cabBody.visible = show
      return
    }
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
  if (cab) {
    dress(cab.model)
    place(cab)
  } else cabBody.visible = false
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
    jam: 0,
  }
  const moved: Spot[] = []
  // The driven car's values are read from its kind every frame, so ?tune can change them while driving.
  let kind = carKinds[0]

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
    if (s.color === TAXI) body.g.add(taxiSign(s.model.roof))
    kind = carKinds.find((k) => k.model === s.model) ?? carKinds[0]
    Object.assign(c, { x: s.p[0], z: s.p[1], yaw: s.yaw, course: s.yaw, speed: 0, steer: 0, floor: s.floor })
    Object.assign(c, { pitch: 0, roll: 0, gear: 1, rpm: 850, jam: 0 })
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
    body!.paint.dispose()
    spot = body = undefined
    c.speed = 0
    audio.car(0, 0, 0)
    return door ?? p
  }

  // The taxi at the Komis' choice: this body, parked at `to` wherever the last one was left.
  function setCab(model: Model, to: { p: Point; yaw: number } = taxiSpot) {
    if (!cab || cab === spot) return
    unobstruct(cab.shape)
    if (moved.includes(cab)) moved.splice(moved.indexOf(cab), 1)
    const { p, yaw } = to
    Object.assign(cab, { model, p, yaw, floor: elevation(p), shape: block(p, 1.84, 4.24, yaw), moved: false })
    dress(model)
    place(cab)
  }

  // Kurs dnia: the player's taxi, this body, set down at `to` and entered, whatever the player was
  // driving or wherever the taxi was left. False when this world has no taxi.
  function enterCab(model: Model, to: { p: Point; yaw: number }) {
    if (!cab) return false
    if (spot) exit(true)
    setCab(model, to)
    enter(cab)
    return true
  }

  function blocked(p: Point, yaw: number, margin = 1, floor = c.floor) {
    let n = 0
    for (const [x, z] of outline) {
      const q = offset(p, yaw, x, -z)
      if (!canMove(q, floor, true, margin) || woodenDeck(q)) n++
    }
    return n
  }
  function roadside() {
    let best: { p: Point; yaw: number; floor: number } | undefined,
      reach = 60
    for (const road of map.roads) {
      if (!streets.has(road.kind) && !(road.kind === 'service' && road.name)) continue
      for (let i = 1; i < road.p.length; i++) {
        const a = road.p[i - 1],
          b = road.p[i],
          length = distance(a, b),
          along = angle(a, b)
        for (let t = 0; t <= length; t += 2) {
          const p: Point = [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length],
            d = distance(p, [c.x, c.z])
          if (d >= reach) continue
          const floor = elevation(p)
          const yaw = [along, wrap(along + Math.PI)]
            .sort((u, v) => Math.abs(wrap(u - c.yaw)) - Math.abs(wrap(v - c.yaw)))
            .find((u) => blocked(p, u, 1, floor) === 0)
          if (yaw !== undefined) [best, reach] = [{ p, yaw, floor }, d]
        }
      }
    }
    return best
  }
  function unstick() {
    if (!spot || Math.abs(c.speed) > 2) return false
    const to = roadside()
    if (!to) return false
    Object.assign(c, {
      x: to.p[0],
      z: to.p[1],
      yaw: to.yaw,
      course: to.yaw,
      speed: 0,
      steer: 0,
      floor: to.floor,
    })
    Object.assign(c, { pitch: 0, roll: 0, jam: 0 })
    drive(0, 0, 0, false)
    return true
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
    const h = handling,
      top = kind.top * h.topSpeed,
      pull = kind.pull * h.pull
    const v = c.speed
    let a = 0
    if (throttle && Math.sign(throttle) !== Math.sign(v) && Math.abs(v) > 0.3) a = h.brake * throttle
    else if (throttle > 0) a = pull * throttle * Math.max(0, 1 - (v / top) ** 2)
    else if (throttle < 0) a = h.reversePull * throttle * Math.max(0, 1 - (v / h.reverseSpeed) ** 2)
    c.speed += a * dt
    const drag = h.coastDrag + h.airDrag * v * v + (handbrake ? h.handbrake : 0)
    c.speed = Math.sign(c.speed) * Math.max(0, Math.abs(c.speed) - drag * dt)
    const lock = (kind.lock * h.lock) / (1 + (v * v) / h.steerFade)
    c.steer += T.MathUtils.clamp(-steer * lock - c.steer, -h.steerRate * dt, h.steerRate * dt)
    const turn = (c.speed * Math.tan(c.steer)) / WHEELBASE
    const from = c.yaw
    c.yaw = wrap(c.yaw + turn * dt)
    const grip =
      (handbrake ? h.gripHandbrake : h.gripStanding - h.gripLoss * Math.min(1, Math.abs(v) / top)) *
      (kind.grip * h.grip)
    const slip = wrap(c.yaw - c.course)
    c.course = wrap(c.course + slip * Math.min(1, dt * grip))
    c.speed *= 1 - Math.min(1, Math.abs(slip) * dt * h.slideScrub)

    // Sub-steps of at most 15 cm can't cross the 32 cm margin round any wall or car.
    const dist = c.speed * dt,
      n = Math.ceil(Math.abs(dist) / 0.15)
    for (let j = 0; j < n; j++) {
      const here: Point = [c.x, c.z],
        next = offset(here, c.course, 0, dist / n),
        step = Math.abs(dist / n)
      // Full move, then without the turn, then slide along the obstacle losing speed.
      const tries = [
        [next, c.yaw],
        [next, from],
        [[next[0], here[1]], from],
        [[here[0], next[1]], from],
      ] as [Point, number][]
      const moves = (clear: (p: Point, yaw: number) => boolean) =>
        tries.find(
          ([p, yaw], i) =>
            (i < 2 || Math.hypot(p[0] - here[0], p[1] - here[1]) > step * 0.3) && clear(p, yaw),
        )
      let ok = moves((p, yaw) => blocked(p, yaw) === 0)
      if (!ok && blocked(here, from) > 0) {
        const touching = blocked(here, from, 0)
        ok = moves((p, yaw) => blocked(p, yaw, 0) < Math.max(1, touching))
      }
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

    c.jam = throttle && !handbrake && Math.abs(c.speed) < 0.6 ? c.jam + dt : 0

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
    const gears = [h.reverseSpeed, ...gearRatios.map((r) => r * top)]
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
    audio.car(c.rpm, pulling ? Math.abs(throttle) * (0.35 + 0.65 * Math.min(1, Math.abs(a) / pull)) : 0, sp)
    return Math.abs(dist)
  }

  return {
    near,
    cab: () => (cab && cab !== spot ? cab.p : null),
    setCab,
    enterCab,
    // Dev builds only: lets a browser test drive a run along a line (never reaches a release build).
    ...(import.meta.env.DEV
      ? {
          debugTo(p: Point) {
            ;[c.x, c.z] = p
          },
        }
      : {}),
    model: () => spot?.model,
    kind: () => (spot ? carKinds.indexOf(kind) : -1),
    inCab: () => !!cab && cab === spot,
    enter,
    exit,
    drive,
    unstick,
    stuck: () => !!spot && c.jam > 0.8,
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

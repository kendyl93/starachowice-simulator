import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { box, cream, dark, rod } from './art'
import {
  angle,
  boundary,
  distance,
  inWater,
  land,
  map,
  movers,
  offset,
  solid,
  woodenDeck,
  type Point,
} from './geo'

export type Model = (g: T.Object3D, c: number) => void
// The parked hatchback, shared with the static rows. Paint parts use colour c.
export function sedan(g: T.Object3D, c: number) {
  box(g, c, 0, 0.63, 0, 1.79, 0.71, 4.16)
  box(g, 0x344653, 0, 1.183, 0.12, 1.56, 0.58, 2.48)
  box(g, c, 0, 1.51, 0.12, 1.62, 0.11, 2.54)
  for (const s of [-1, 1]) {
    box(g, cream, s * 0.58, 0.739, -2.087, 0.47, 0.2, 0.04)
    box(g, 0xed472f, s * 0.58, 0.739, 2.087, 0.47, 0.2, 0.04)
    for (const z of [-1.36, 1.36]) rod(g, dark, s * 0.857, 0.35, z, 0.35, 0.18).rotation.z = Math.PI / 2
  }
}

// Two instanced draws per model: paint takes per-car colour, the rest keeps its own.
const merged = new Map<Model, T.BufferGeometry[]>()
export function fleet(parent: T.Object3D, model: Model, max: number, roughness = 0.6) {
  if (!merged.has(model)) {
    const template = new T.Group()
    model(template, 0xffffff)
    template.updateMatrixWorld(true)
    const painted: T.BufferGeometry[] = [],
      fixed: T.BufferGeometry[] = []
    template.traverse((m) => {
      if (!(m instanceof T.Mesh)) return
      const geo = (m.geometry as T.BufferGeometry).clone().applyMatrix4(m.matrixWorld)
      const color = (m.material as T.MeshStandardMaterial).color
      if (color.getHex() === 0xffffff) return painted.push(geo)
      const tint = new Float32Array(geo.getAttribute('position').count * 3)
      for (let j = 0; j < tint.length; j += 3) color.toArray(tint, j)
      geo.setAttribute('color', new T.BufferAttribute(tint, 3))
      fixed.push(geo)
    })
    merged.set(model, [mergeGeometries(painted), mergeGeometries(fixed)])
  }
  const [paint, rest] = merged.get(model)!
  const body = new T.InstancedMesh(paint, new T.MeshStandardMaterial({ flatShading: true, roughness }), max)
  const trim = new T.InstancedMesh(
    rest,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94 }),
    max,
  )
  for (const m of [body, trim]) {
    m.castShadow = m.receiveShadow = true
    m.count = 0
    parent.add(m)
  }
  body.setColorAt(0, new T.Color())
  return [body, trim] as const
}

// km/h ÷ 3.6. Unnamed service ways are parking aisles and driveways.
const limits: Record<string, number> = {
  primary: 12.5,
  secondary: 12.5,
  tertiary: 11,
  unclassified: 9,
  residential: 8.3,
  living_street: 4.5,
  service: 5,
}
type Edge = { to: number; lane: number; limit: number }
// Shared by AI cars and the player's cars, driven or left in the street.
export type Pose = { x: number; z: number; yaw: number; speed: number }
type Car = Pose & {
  lean: number
  prev: number
  cur: number
  pts: Point[]
  lim: number[]
  i: number
  wait: number
  ghost: number
  blocker?: Car
  color: T.Color
  inside: boolean
}
const colors = [
  0x497aa0, 0x9f312b, 0xe8e2cf, 0x2d4558, 0x53615b, 0x932e29, 0xc5c4b6, 0x3d4e3b, 0x7f888a, 0x253967,
  0xb98a3c,
]
const MAX = 22,
  RADIUS = 230,
  HALF_W = 0.92,
  HALF_L = 2.12

// Graph vertices are OSM nodes; ways sharing a node form an intersection.
function graph() {
  const nodes: { p: Point; next: Edge[] }[] = [],
    ids = new Map<string, number>()
  const id = (p: Point) => {
    if (!ids.has(String(p))) ids.set(String(p), nodes.push({ p, next: [] }) - 1)
    return ids.get(String(p))!
  }
  const clear = (p: Point) => !boundary(p) && !inWater(p) && !woodenDeck(p) && !solid(p, 0.6)
  let streets = 0
  for (const { p, kind, name, width } of map.roads) {
    const limit = limits[kind]
    if (!limit || (kind === 'service' && !name)) continue
    const lane = Math.min(1.6, width / 4)
    let used = false
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        d = distance(a, b),
        yaw = angle(a, b)
      let free = d > 0.3
      for (let s = 0; free && s <= d; s += 1.5)
        for (const x of [-lane, 0, lane]) free &&= clear(offset(a, yaw, x, s))
      if (!free) continue
      const u = id(a),
        v = id(b)
      nodes[u].next.push({ to: v, lane, limit })
      nodes[v].next.push({ to: u, lane, limit })
      used = true
    }
    if (used) streets++
  }
  return { nodes, streets }
}

const norm = (x: number, z: number): Point => {
  const l = Math.hypot(x, z) || 1
  return [x / l, z / l]
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function traffic(scene: T.Scene) {
  const { nodes, streets } = graph()
  const edges = nodes.flatMap((n, from) => n.next.map((e) => ({ from, ...e })))
  console.info(`Traffic: ${streets} streets, ${edges.length / 2} edges, ${nodes.length} nodes`)

  const [body, trim] = fleet(scene, sedan, MAX)
  body.frustumCulled = trim.frustumCulled = false

  const cars: Car[] = []
  const hit = (c: Pose, [x, z]: Point, r: number) => {
    const dx = x - c.x,
      dz = z - c.z,
      s = Math.sin(c.yaw),
      k = Math.cos(c.yaw)
    return Math.abs(-dx * s - dz * k) < HALF_L + r && Math.abs(dx * k - dz * s) < HALF_W + r
  }
  // Three circles per body; 1.6 m apart still lets oncoming cars pass on narrow lanes.
  const bump = (a: Omit<Pose, 'speed'>, b: Pose) => {
    if (Math.hypot(a.x - b.x, a.z - b.z) > 6) return false
    for (const i of [-1.3, 0, 1.3])
      for (const j of [-1.3, 0, 1.3])
        if (
          Math.hypot(
            a.x - b.x - i * Math.sin(a.yaw) + j * Math.sin(b.yaw),
            a.z - b.z - i * Math.cos(a.yaw) + j * Math.cos(b.yaw),
          ) < 1.6
        )
          return true
    return false
  }
  movers.push((p) => cars.some((c) => !c.inside && hit(c, p, 0.3)))

  // Right-hand traffic: lane points sit right of the travel direction, mitred
  // at bends. Sharp corners and dead ends swing round through three points instead.
  function corner(c: Car, from: Edge, to: Edge) {
    const [ux, uz] = nodes[c.prev].p,
      [vx, vz] = nodes[c.cur].p,
      [wx, wz] = nodes[to.to].p
    const [ix, iz] = norm(vx - ux, vz - uz),
      [ox, oz] = norm(wx - vx, wz - vz)
    const lane = Math.min(from.lane, to.lane)
    if (ix * ox + iz * oz > -0.3) {
      const [mx, mz] = norm(-iz - oz, ix + ox)
      const k = lane / Math.max(0.5, mx * -iz + mz * ix)
      c.pts.push([vx + mx * k, vz + mz * k])
      c.lim.push(to.limit)
    } else {
      const r = (from.lane + to.lane) / 2
      c.pts.push(
        [vx - iz * from.lane, vz + ix * from.lane],
        [vx + (ix - iz - oz) * r * 0.5, vz + (iz + ix + ox) * r * 0.5],
        [vx - oz * to.lane, vz + ox * to.lane],
      )
      c.lim.push(from.limit, from.limit, to.limit)
    }
  }
  // Random onward edge; turn back only at a dead end.
  function extend(c: Car) {
    while (c.pts.length - c.i < 6) {
      const out = nodes[c.cur].next,
        from = nodes[c.prev].next.find((e) => e.to === c.cur)!
      const options = out.filter((e) => e.to !== c.prev)
      const to = options.length ? options[Math.floor(Math.random() * options.length)] : out[0]
      corner(c, from, to)
      c.prev = c.cur
      c.cur = to.to
    }
    if (c.i > 8) {
      c.pts.splice(0, c.i)
      c.lim.splice(0, c.i)
      c.i = 0
    }
  }
  // Segment parameter and distance of the car from pts[i]→pts[i+1].
  function seg(c: Car, i: number) {
    const [ax, az] = c.pts[i],
      [bx, bz] = c.pts[i + 1]
    const dx = bx - ax,
      dz = bz - az
    const t = Math.max(0, ((c.x - ax) * dx + (c.z - az) * dz) / (dx * dx + dz * dz || 1))
    return { t, d: Math.hypot(c.x - ax - Math.min(1, t) * dx, c.z - az - Math.min(1, t) * dz) }
  }
  // Move on once past the segment or nearer the next one, so tight turns can't orbit.
  function project(c: Car) {
    for (;;) {
      const now = seg(c, c.i)
      if (c.i + 2 >= c.pts.length || (now.t < 1 && now.d <= seg(c, c.i + 1).d))
        return Math.min(1, now.t)
      c.i++
    }
  }
  // Pure pursuit: aim at a point a fixed distance further along the lane.
  function ahead(c: Car, t: number, length: number): Point {
    let j = c.i,
      [px, pz] = c.pts[j]
    px += (c.pts[j + 1][0] - px) * t
    pz += (c.pts[j + 1][1] - pz) * t
    while (j + 1 < c.pts.length) {
      const [qx, qz] = c.pts[j + 1],
        d = Math.hypot(qx - px, qz - pz)
      if (d >= length) return [px + ((qx - px) * length) / d, pz + ((qz - pz) * length) / d]
      length -= d
      px = qx
      pz = qz
      j++
    }
    return [px, pz]
  }
  function spawn(e: (typeof edges)[number], t: number) {
    const a = nodes[e.from].p,
      b = nodes[e.to].p,
      yaw = angle(a, b)
    const start = offset(a, yaw, e.lane, 0),
      [x, z] = offset(start, yaw, 0, distance(a, b) * t)
    const c: Car = {
      x,
      z,
      yaw,
      speed: e.limit * 0.6,
      lean: 0,
      prev: e.from,
      cur: e.to,
      pts: [start],
      lim: [e.limit],
      i: 0,
      wait: 0,
      ghost: 0,
      color: new T.Color(colors[Math.floor(Math.random() * colors.length)]),
      inside: false,
    }
    extend(c)
    cars.push(c)
  }

  let last = 0,
    census = 0,
    fill = true,
    seen: Point = [0, 0]
  const pose = new T.Object3D()
  pose.rotation.order = 'YXZ'
  let mine: Pose[] = []
  // Pedestrians consult these before stepping off the kerb or into a car.
  const near = (p: Point, r: number) =>
    [...cars, ...mine].some((c) => Math.abs(c.speed) > 0.8 && Math.hypot(c.x - p[0], c.z - p[1]) < r)
  const blocks = (p: Point, r: number) => [...cars, ...mine].some((c) => hit(c, p, r))
  const update = (
    t: number,
    player: Point,
    scooter: Point,
    walkers: Point[] = [],
    yours: Pose[] = [],
  ) => {
    mine = yours
    const dt = Math.min(0.1, Math.max(0, t - last))
    last = t
    if (distance(player, seen) > 60) fill = true
    seen = player
    // Keep the fleet in a ring around the player, scaled to the street length there.
    if (t - census > 0.5 || fill) {
      census = t
      const near = edges.filter((e) => distance(nodes[e.from].p, player) < RADIUS)
      const length = near.reduce((sum, e) => sum + distance(nodes[e.from].p, nodes[e.to].p), 0) / 2
      const want = Math.min(MAX, Math.round(length / 45))
      for (let i = cars.length - 1; i >= 0; i--)
        if (distance([cars[i].x, cars[i].z], player) > RADIUS + 40) cars.splice(i, 1)
      for (let tries = 0; tries < 30 && cars.length < want && near.length; tries++) {
        const e = near[Math.floor(Math.random() * near.length)],
          f = Math.random()
        const a = nodes[e.from].p,
          b = nodes[e.to].p
        const p: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
        const d = distance(p, player)
        if (d < (fill ? 30 : 130) || d > RADIUS) continue
        if (cars.some((c) => distance([c.x, c.z], p) < 14)) continue
        spawn(e, f)
      }
      fill = false
    }
    for (const c of cars) {
      const s = Math.sin(c.yaw),
        k = Math.cos(c.yaw)
      // Gap to whatever is in the lane ahead: the player, the scooter, a pedestrian or another car.
      let gap = 40,
        blocker: Car | undefined
      for (const [q, r] of [[player, 0.45], [scooter, 0.7], ...walkers.map((w) => [w, 0.35])] as [
        Point,
        number,
      ][]) {
        const dx = q[0] - c.x,
          dz = q[1] - c.z
        const along = -dx * s - dz * k
        if (along > 0 && Math.abs(dx * k - dz * s) < HALF_W + r + 0.5)
          gap = Math.min(gap, along - HALF_L - r)
      }
      if (c.ghost <= 0)
        for (const o of cars) {
          if (o === c) continue
          const dx = o.x - c.x,
            dz = o.z - c.z
          // Ignore oncoming cars; watch a wider strip for crossing ones.
          const cos = Math.cos(o.yaw - c.yaw),
            band = cos < 0.75 ? 3.4 : 1.9
          const along = -dx * s - dz * k
          if (cos < -0.75 || along <= 0 || along > 30 || Math.abs(dx * k - dz * s) > band) continue
          // Two cars nosing into each other: the one that sees the other further ahead goes.
          const os = Math.sin(o.yaw),
            ok = Math.cos(o.yaw)
          const back = dx * os + dz * ok
          if (back > along && back < 30 && Math.abs(dz * os - dx * ok) < band) continue
          if (along - 2 * HALF_L < gap) {
            gap = along - 2 * HALF_L
            blocker = o
          }
        }
      // The player's car counts like the player, oncoming or not.
      for (const o of mine) {
        const dx = o.x - c.x,
          dz = o.z - c.z
        const along = -dx * s - dz * k
        if (along > 0 && along < 30 && Math.abs(dx * k - dz * s) < 1.9)
          gap = Math.min(gap, along - 2 * HALF_L)
      }
      const f = project(c)
      const aim = ahead(c, f, 3 + c.speed * 0.35),
        far = ahead(c, f, 14)
      const bend = Math.abs(wrap(angle([c.x, c.z], far) - c.yaw))
      const limit = c.lim[c.i] * Math.max(0.35, 1 - bend * 0.9)
      const target = Math.min(limit, Math.max(0, (gap - 1.2) * 0.9))
      const before = c.speed
      c.speed += T.MathUtils.clamp(target - c.speed, -9 * dt, 2.6 * dt)
      // Steer per metre travelled. Never move into the player, the scooter or a car.
      c.blocker = blocker && gap < 3 ? blocker : undefined
      const { x, z, yaw } = c,
        pinned = walkers.filter((w) => hit(c, w, 0.35))
      c.yaw = wrap(yaw + wrap(angle([x, z], aim) - yaw) * Math.min(1, dt * c.speed * 0.9))
      ;[c.x, c.z] = offset([x, z], c.yaw, 0, c.speed * dt)
      const into =
        c.ghost <= 0 ? cars.find((o) => o !== c && bump(c, o) && !bump({ x, z, yaw }, o)) : undefined
      const walker = walkers.some((w) => !pinned.includes(w) && hit(c, w, 0.35))
      const theirs = mine.some((o) => bump(c, o) && !bump({ x, z, yaw }, o))
      if (into || walker || theirs || hit(c, player, 0.4) || hit(c, scooter, 0.7)) {
        Object.assign(c, { x, z, yaw, speed: 0 })
        c.blocker = into ?? c.blocker
      }
      // Break a ring of cars waiting on each other, never a queue behind the player.
      // Only the ring's first car in the list drives through.
      c.wait = c.blocker && c.speed < 0.2 ? c.wait + dt : 0
      let o = c.blocker,
        first = true
      for (let n = 0; o && o !== c && n < MAX; n++, o = o.blocker) first &&= cars.indexOf(o) > cars.indexOf(c)
      if (o === c && first && c.wait > 3) c.ghost = 2.5
      c.ghost = Math.max(0, c.ghost - dt)
      c.inside = hit(c, player, 0.3)
      c.lean = T.MathUtils.damp(c.lean, dt ? (c.speed - before) / dt : 0, 4, dt)
      extend(c)
    }
    cars.forEach((c, i) => {
      const front = offset([c.x, c.z], c.yaw, 0, 1.36),
        rear = offset([c.x, c.z], c.yaw, 0, -1.36)
      const hf = land(front),
        hr = land(rear)
      // Follow the slope between the axles; squat a little on throttle and brake.
      pose.position.set(c.x, (hf + hr) / 2 + 0.045, c.z)
      pose.rotation.set(Math.atan2(hf - hr, 2.72) + T.MathUtils.clamp(c.lean, -6, 6) * 0.004, c.yaw, 0)
      pose.updateMatrix()
      body.setMatrixAt(i, pose.matrix)
      trim.setMatrixAt(i, pose.matrix)
      body.setColorAt(i, c.color)
    })
    body.count = trim.count = cars.length
    body.instanceMatrix.needsUpdate = trim.instanceMatrix.needsUpdate = true
    body.instanceColor!.needsUpdate = true
  }
  // Nearest cars first, for the traffic voices.
  const nearby = ([x, z]: Point): Pose[] =>
    cars
      .map((c) => [Math.hypot(c.x - x, c.z - z), c] as const)
      .filter(([d]) => d < 45)
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c)
  return Object.assign(update, { near, blocks, nearby })
}

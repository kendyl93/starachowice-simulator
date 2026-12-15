import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { carAsset } from './carModels'
import { paintMaterial } from './carMaterials'
import { destination, dieselBus, electricBus, LENGTH, paints, WIDTH } from './bus'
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
import lines from './lines.json'
import { CAR_SIZE, type VehicleType } from './vehicle'

// A bus or a one-off bespoke body (src/poludnie.ts's estateCar), drawn procedurally in white so
// fleet() below can split its parts into a per-instance-coloured body and a fixed, vertex-tinted
// rest. The five v2 car types instead come from real glTF models — see carFleet().
export type Model = (g: T.Object3D, c: number) => void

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
    // The container itself never moves; only its per-instance matrices do, which
    // live in a separate buffer updateMatrixWorld never touches.
    m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false
    parent.add(m)
  }
  body.setColorAt(0, new T.Color())
  return [body, trim] as const
}

// One instanced draw per material slot a type's glTF model actually has (paint, glass, trim,
// headlight, taillight) — paint is always index 0, the rest share their material across every
// instance of every type, so e.g. all glass draws from the one glassMaterial.
// mergeGeometries() requires every geometry to share the same attribute set, indexed/non-indexed
// status, and matching typed-array class per attribute. Meshes pulled from a glTF that happen to
// share a material slot (e.g. two `trim` meshes) can still differ on all three (one has vertex
// colors, another doesn't; one is indexed, another isn't; normals may be quantized ints on one mesh
// and plain floats on another after meshopt compression), so normalize before merging instead of
// trusting the source models to already agree.
function toFloat32(attr: T.BufferAttribute) {
  if (attr.array.constructor === Float32Array && !attr.normalized) return attr
  const { itemSize, count } = attr
  const arr = new Float32Array(count * itemSize)
  for (let i = 0; i < count; i++) for (let j = 0; j < itemSize; j++) arr[i * itemSize + j] = attr.getComponent(i, j)
  return new T.BufferAttribute(arr, itemSize)
}
function normalizeForMerge(geos: T.BufferGeometry[]) {
  const flat = geos.map((g) => g.toNonIndexed())
  for (const g of flat) for (const name in g.attributes) g.setAttribute(name, toFloat32(g.getAttribute(name) as T.BufferAttribute))
  const names = new Set<string>()
  for (const g of flat) for (const name in g.attributes) names.add(name)
  for (const g of flat) {
    for (const name of names) {
      if (g.getAttribute(name)) continue
      const ref = flat.find((o) => o.getAttribute(name))!.getAttribute(name)
      const count = g.getAttribute('position').count
      g.setAttribute(name, new T.BufferAttribute(new Float32Array(count * ref.itemSize), ref.itemSize))
    }
  }
  return flat
}
// A mirrored node (negative-determinant transform, e.g. the van's right-side wheels reusing the
// left wheel mesh) flips normals correctly under applyMatrix4, but leaves triangle winding
// unreversed — three.js normally corrects that per-Mesh at render time from the object's own
// matrix, which no longer exists once the geometry is baked flat into a shared InstancedMesh.
function reverseWinding(geo: T.BufferGeometry) {
  const index = geo.getIndex()
  if (index) {
    const arr = index.array.slice()
    for (let i = 0; i < arr.length; i += 3) [arr[i + 1], arr[i + 2]] = [arr[i + 2], arr[i + 1]]
    geo.setIndex(new T.BufferAttribute(arr, 1))
    return geo
  }
  for (const name in geo.attributes) {
    const attr = geo.getAttribute(name) as T.BufferAttribute
    const { array, itemSize } = attr
    for (let i = 0; i < attr.count; i += 3) {
      for (let j = 0; j < itemSize; j++) {
        const a = (i + 1) * itemSize + j,
          b = (i + 2) * itemSize + j
        ;[array[a], array[b]] = [array[b], array[a]]
      }
    }
    attr.needsUpdate = true
  }
  return geo
}
const carGeometry = new Map<VehicleType, [T.Material, T.BufferGeometry][]>()
function carGroups(type: VehicleType) {
  if (!carGeometry.has(type)) {
    const template = carAsset(type).lod0
    template.updateMatrixWorld(true)
    const byMaterial = new Map<T.Material, T.BufferGeometry[]>()
    template.traverse((m) => {
      if (!(m instanceof T.Mesh)) return
      // glTF geometry from scripts/cars/build.mjs keeps POSITION/NORMAL quantized as normalized
      // int8/int16 attributes (KHR_mesh_quantization) for compact GPU memory. applyMatrix4() reads
      // those correctly (denormalized), but writes the real-world-scale result straight back into
      // the same integer buffer, which can only hold [-1, 1] — silently truncating every vertex.
      // Dequantize to plain float32 first so the bake has somewhere real to write the result.
      const geo = (m.geometry as T.BufferGeometry).clone()
      for (const name in geo.attributes)
        geo.setAttribute(name, toFloat32(geo.getAttribute(name) as T.BufferAttribute))
      geo.applyMatrix4(m.matrixWorld)
      if (m.matrixWorld.determinant() < 0) reverseWinding(geo)
      const mat = m.material as T.Material
      if (!byMaterial.has(mat)) byMaterial.set(mat, [])
      byMaterial.get(mat)!.push(geo)
    })
    const groups = [...byMaterial.entries()].sort(([a]) => (a === paintMaterial ? -1 : 0))
    carGeometry.set(
      type,
      groups.map(([mat, geos]): [T.Material, T.BufferGeometry] => [
        mat,
        mergeGeometries(normalizeForMerge(geos)),
      ]),
    )
  }
  return carGeometry.get(type)!
}
export function carFleet(parent: T.Object3D, type: VehicleType, max: number) {
  const meshes = carGroups(type).map(
    ([mat, geo], i) => new T.InstancedMesh(geo, i === 0 ? mat.clone() : mat, max),
  )
  for (const m of meshes) {
    m.castShadow = m.receiveShadow = true
    m.count = 0
    // The container itself never moves; only its per-instance matrices do, which
    // live in a separate buffer updateMatrixWorld never touches.
    m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false
    parent.add(m)
  }
  meshes[0].setColorAt(0, new T.Color())
  return meshes as readonly T.InstancedMesh[]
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
// Shared by AI cars and the player's cars, driven or left in the street. Half length and
// width default to a car's. `kind` (a carKinds index, or carKinds.length + a bus model) rides
// along so the audio side (trafficSound.ts) can pick an engine character for the nearest cars.
export type Pose = {
  x: number
  z: number
  yaw: number
  speed: number
  len?: number
  wid?: number
  kind?: number
}
// A ZEC line run: lane points right of the OSM route, their arc lengths, and where it stops.
type Run = { ref: string; to: string; pts: Point[]; acc: number[]; stops: number[]; then: Run[] }
type Bus = { run: Run; model: number; next: number; dwell: number; look: T.Object3D }
type Car = Pose & {
  id: number
  paint: number
  kind: number
  len: number
  wid: number
  bus?: Bus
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
// What the world keeper sends 10 times a second, rounded. `kind` is 0 for a car, then 1 + the bus
// model; `look` is the car's colour, or the bus's run in `lines.json`.
export type CarRow = [
  id: number,
  x: number,
  z: number,
  yaw: number,
  speed: number,
  kind: number,
  look: number,
]
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places
// MAX cars around each player and FLEET in all; BUSES buses around each player and COACHES in all.
const MAX = 22,
  FLEET = 48,
  COACHES = 6,
  RADIUS = 230,
  // The player's own car size for gap checks only approximates the actual driven type.
  HALF_W = CAR_SIZE.estate.wid,
  HALF_L = CAR_SIZE.estate.len,
  BUSES = 2,
  BUS_LIMIT = 10,
  // Buses keep to the kerb and stop with the front door at the shelter.
  BUS_LANE = 1.7,
  DOOR = 4.6,
  DWELL = 9,
  BUS_KINDS = 2
// The five v2 car types AI traffic and the parked rows pick from, each with its own collision
// size (src/vehicle.ts's CAR_SIZE) and handling. `top`/`pull`/`lock`/`grip` drive AI traffic's own
// kinematic movement (unchanged by D2); `limitMult`/`accel` shape how an AI car of this kind
// paces itself against the road's signed limit. `type` also picks the sim-lite physics the
// player's own car (src/car.ts) uses when it drives this model.
export const carKinds: {
  type: VehicleType
  len: number
  wid: number
  top: number
  pull: number
  lock: number
  grip: number
  limitMult: number
  accel: number
}[] = [
  { type: 'cityCar', ...CAR_SIZE.cityCar, top: 23, pull: 5.6, lock: 0.72, grip: 1.15, limitMult: 0.95, accel: 2.4 },
  { type: 'hatchback', ...CAR_SIZE.hatchback, top: 27, pull: 6.4, lock: 0.62, grip: 1.08, limitMult: 1, accel: 2.9 },
  { type: 'estate', ...CAR_SIZE.estate, top: 29, pull: 5.8, lock: 0.56, grip: 1, limitMult: 1, accel: 2.5 },
  { type: 'suv', ...CAR_SIZE.suv, top: 25, pull: 4.8, lock: 0.48, grip: 0.88, limitMult: 0.88, accel: 2.1 },
  { type: 'van', ...CAR_SIZE.van, top: 22, pull: 4, lock: 0.42, grip: 0.78, limitMult: 0.78, accel: 1.6 },
]
// Valid `kind` values in a CarRow: a carKinds index, or carKinds.length + a bus model index.
export const KIND_COUNT = carKinds.length + BUS_KINDS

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
const arc = (pts: Point[]) =>
  pts.reduce((acc, p, i) => (i && acc.push(acc[i - 1] + distance(pts[i - 1], p)), acc), [0])

// Offset each route right by a lane, mitred at bends; stops move with their segment.
function runs(): Run[] {
  const all = lines.map(({ ref, to, path, stops }) => {
    const p = path as Point[],
      centre = arc(p)
    const pts = p.map(([x, z], i): Point => {
      const [ax, az] = norm(x - p[Math.max(0, i - 1)][0], z - p[Math.max(0, i - 1)][1]),
        [bx, bz] = norm(p[Math.min(p.length - 1, i + 1)][0] - x, p[Math.min(p.length - 1, i + 1)][1] - z)
      const [ix, iz] = i ? [ax, az] : [bx, bz],
        [ox, oz] = i < p.length - 1 ? [bx, bz] : [ix, iz]
      const [mx, mz] = norm(-iz - oz, ix + ox)
      const k = BUS_LANE / Math.max(0.5, mx * -iz + mz * ix)
      return [x + mx * k, z + mz * k]
    })
    const acc = arc(pts)
    const lane = (s: number) => {
      const k = Math.max(0, centre.findIndex((c) => c > s) - 1)
      return acc[k] + ((s - centre[k]) / (centre[k + 1] - centre[k] || 1)) * (acc[k + 1] - acc[k])
    }
    return { ref, to, pts, acc, stops: stops.map((stop) => lane(stop.s) + DOOR), then: [] as Run[] }
  })
  // A run that ends where another starts carries on into it, same line first.
  for (const r of all) {
    const next = all.filter((o) => o !== r && distance(o.pts[0], r.pts.at(-1)!) < 25)
    r.then = next.some((o) => o.ref === r.ref) ? next.filter((o) => o.ref === r.ref) : next
  }
  return all
}

export function traffic(scene: T.Scene) {
  const { nodes, streets } = graph()
  const edges = nodes.flatMap((n, from) => n.next.map((e) => ({ from, ...e })))
  console.info(`Traffic: ${streets} streets, ${edges.length / 2} edges, ${nodes.length} nodes`)

  const carFleets = carKinds.map(({ type }) => {
    const group = carFleet(scene, type, FLEET)
    for (const m of group) m.frustumCulled = false
    return group
  })
  const routes = runs()
  const coaches = [electricBus, dieselBus].map((model) => {
    const pair = fleet(scene, model, COACHES)
    for (const m of pair) m.frustumCulled = false
    return pair
  })

  const cars: Car[] = []
  let made = 0
  const hit = (c: Pose, [x, z]: Point, r: number) => {
    const dx = x - c.x,
      dz = z - c.z,
      s = Math.sin(c.yaw),
      k = Math.cos(c.yaw)
    return (
      Math.abs(-dx * s - dz * k) < (c.len ?? HALF_L) + r && Math.abs(dx * k - dz * s) < (c.wid ?? HALF_W) + r
    )
  }
  // Circles 1.3 m apart along each body, three for a car. Cars' 1.6 m between centres still
  // lets oncoming cars pass on narrow lanes.
  const circles = (c: Omit<Pose, 'speed'>) => {
    const l = (c.len ?? HALF_L) - 0.8,
      n = Math.round(l / 0.65)
    return Array.from({ length: n + 1 }, (_, i) => -l + (2 * l * i) / n)
  }
  const bump = (a: Omit<Pose, 'speed'>, b: Pose) => {
    if (Math.hypot(a.x - b.x, a.z - b.z) > (a.len ?? HALF_L) + (b.len ?? HALF_L) + 1.5) return false
    const r = (a.wid ?? HALF_W) + (b.wid ?? HALF_W) - 0.24
    for (const i of circles(a))
      for (const j of circles(b))
        if (
          Math.hypot(
            a.x - b.x - i * Math.sin(a.yaw) + j * Math.sin(b.yaw),
            a.z - b.z - i * Math.cos(a.yaw) + j * Math.cos(b.yaw),
          ) < r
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
  // Random onward edge; turn back only at a dead end. Buses keep to their line.
  function extend(c: Car) {
    if (c.bus) return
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
      if (c.i + 2 >= c.pts.length || (now.t < 1 && now.d <= seg(c, c.i + 1).d)) return Math.min(1, now.t)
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
    const paint = Math.floor(Math.random() * colors.length),
      kind = Math.floor(Math.random() * carKinds.length)
    const c: Car = {
      id: made++,
      paint,
      kind,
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
      color: new T.Color(colors[paint]),
      inside: false,
      len: carKinds[kind].len,
      wid: carKinds[kind].wid,
    }
    extend(c)
    cars.push(c)
  }
  // On the run's lane at point j; the next stop is the first one ahead.
  function board(c: Car, run: Run, j: number) {
    const bus = c.bus!
    bus.run = run
    bus.next = run.stops.findIndex((s) => s > run.acc[j] + 3)
    if (bus.next < 0) bus.next = run.stops.length
    bus.look.removeFromParent()
    bus.look = destination(run.ref, run.to)
    scene.add(bus.look)
    Object.assign(c, { pts: run.pts, lim: run.pts.map(() => BUS_LIMIT), i: j })
  }
  function spawnBus(run: Run, j: number) {
    const model = Math.random() < 0.7 ? 0 : 1
    const c: Car = {
      id: made++,
      paint: 0,
      kind: 0,
      x: run.pts[j][0],
      z: run.pts[j][1],
      yaw: angle(run.pts[j], run.pts[j + 1]),
      speed: BUS_LIMIT * 0.6,
      lean: 0,
      prev: -1,
      cur: -1,
      pts: [],
      lim: [],
      i: 0,
      wait: 0,
      ghost: 0,
      color: new T.Color(paints[model]),
      inside: false,
      len: LENGTH / 2,
      wid: WIDTH / 2,
      bus: { run, model, next: 0, dwell: 0, look: new T.Object3D() },
    }
    board(c, run, j)
    cars.push(c)
  }
  // Slow for the next stop, wait there, then pull away; at the end, carry on into the next run.
  function service(c: Car, bus: Bus, f: number, dt: number) {
    const { run } = bus,
      s = run.acc[c.i] + f * (run.acc[c.i + 1] - run.acc[c.i])
    const end = run.acc.at(-1)! - s
    if (end < 4 && bus.run.then.length) {
      const next = bus.run.then[Math.floor(Math.random() * bus.run.then.length)]
      board(c, next, 0)
      return 40
    }
    const ahead = bus.next < run.stops.length ? run.stops[bus.next] - s : end - 3
    if (bus.next < run.stops.length && ahead < 0.6 && c.speed < 0.6) {
      bus.dwell += dt
      if (bus.dwell > DWELL) {
        bus.next++
        bus.dwell = 0
      }
    }
    return Math.max(0, ahead) + 1.2
  }

  let last = 0,
    census = 0,
    fill = true,
    kept = true,
    seen: Point = [0, 0]
  const pose = new T.Object3D()
  pose.rotation.order = 'YXZ'
  let mine: Pose[] = []
  // Pedestrians consult these before stepping off the kerb or into a car.
  const near = (p: Point, r: number) =>
    [...cars, ...mine].some((c) => Math.abs(c.speed) > 0.8 && Math.hypot(c.x - p[0], c.z - p[1]) < r)
  const blocks = (p: Point, r: number) => [...cars, ...mine].some((c) => hit(c, p, r))
  // `centres` are the players the fleet is kept around, this window's first. `obstacles` are people
  // and scooters with their radius, `yours` every player's car. `keep` is false while another
  // window is the world keeper: then `follow` moves the cars and this only draws them.
  const update = (
    t: number,
    centres: Point[],
    obstacles: [Point, number][],
    walkers: Point[] = [],
    yours: Pose[] = [],
    keep = true,
  ) => {
    mine = yours
    const dt = Math.min(0.1, Math.max(0, t - last))
    last = t
    const player = centres[0],
      away = (p: Point) => Math.min(...centres.map((q) => distance(p, q)))
    if (distance(player, seen) > 60) fill = true
    seen = player
    if (keep && !kept) for (let i = cars.length - 1; i >= 0; i--) if (!settle(cars[i])) drop(i)
    kept = keep
    if (keep) simulate(t, dt, centres, obstacles, walkers, away)
    else for (const c of cars) c.inside = hit(c, player, 0.3)
    draw()
  }
  function drop(i: number) {
    cars[i].bus?.look.removeFromParent()
    cars.splice(i, 1)
  }
  function simulate(
    t: number,
    dt: number,
    centres: Point[],
    obstacles: [Point, number][],
    walkers: Point[],
    away: (p: Point) => number,
  ) {
    const player = centres[0]
    // Keep the fleet in a ring around every player, scaled to the street length there.
    if (t - census > 0.5 || fill) {
      census = t
      const near = edges.filter((e) => away(nodes[e.from].p) < RADIUS)
      const length = near.reduce((sum, e) => sum + distance(nodes[e.from].p, nodes[e.to].p), 0) / 2
      const want = Math.min(MAX * centres.length, FLEET, Math.round(length / 45)),
        buses = Math.min(BUSES * centres.length, COACHES)
      for (let i = cars.length - 1; i >= 0; i--) {
        const d = away([cars[i].x, cars[i].z]),
          bus = cars[i].bus
        // A bus at the end of a line with nowhere to go leaves once out of sight.
        const parked = bus && !bus.run.then.length && cars[i].i >= bus.run.pts.length - 3 && d > 70
        if (d > RADIUS + 40 || parked) drop(i)
      }
      const served = routes.filter((r) => r.pts.some((p) => away(p) < RADIUS))
      for (let tries = 0; tries < 10 && cars.filter((c) => c.bus).length < buses && served.length; tries++) {
        const run = served[Math.floor(Math.random() * served.length)],
          j = Math.floor(Math.random() * (run.pts.length - 2))
        const d = away(run.pts[j])
        if (d < (fill ? 30 : 130) || d > RADIUS) continue
        if (cars.some((c) => distance([c.x, c.z], run.pts[j]) < 20)) continue
        spawnBus(run, j)
      }
      for (let tries = 0; tries < 30 && cars.filter((c) => !c.bus).length < want && near.length; tries++) {
        const e = near[Math.floor(Math.random() * near.length)],
          f = Math.random()
        const a = nodes[e.from].p,
          b = nodes[e.to].p
        const p: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
        const d = away(p)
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
      for (const [q, r] of [...obstacles, ...walkers.map((w): [Point, number] => [w, 0.35])]) {
        const dx = q[0] - c.x,
          dz = q[1] - c.z
        const along = -dx * s - dz * k
        if (along > 0 && Math.abs(dx * k - dz * s) < c.wid + r + 0.5) gap = Math.min(gap, along - c.len - r)
      }
      if (c.ghost <= 0)
        for (const o of cars) {
          if (o === c) continue
          const dx = o.x - c.x,
            dz = o.z - c.z
          // Ignore oncoming cars; watch a wider strip for crossing ones.
          const cos = Math.cos(o.yaw - c.yaw),
            band = c.wid + o.wid + (cos < 0.75 ? 1.56 : 0.06)
          const along = -dx * s - dz * k
          if (cos < -0.75 || along <= 0 || along > 28 + o.len || Math.abs(dx * k - dz * s) > band) continue
          // Two cars nosing into each other: the one that sees the other further ahead goes.
          const os = Math.sin(o.yaw),
            ok = Math.cos(o.yaw)
          const back = dx * os + dz * ok
          if (back > along && back < 30 && Math.abs(dz * os - dx * ok) < band) continue
          if (along - c.len - o.len < gap) {
            gap = along - c.len - o.len
            blocker = o
          }
        }
      // The player's car counts like the player, oncoming or not.
      for (const o of mine) {
        const dx = o.x - c.x,
          dz = o.z - c.z
        const along = -dx * s - dz * k
        if (along > 0 && along < 30 && Math.abs(dx * k - dz * s) < c.wid + HALF_W + 0.06)
          gap = Math.min(gap, along - c.len - HALF_L)
      }
      const f = project(c)
      if (c.bus) gap = Math.min(gap, service(c, c.bus, f, dt))
      // A bus looks further ahead, so its long body swings wide round corners.
      const reach = c.bus ? 2 : 1
      const aim = ahead(c, f, (3 + c.speed * 0.35) * reach),
        far = ahead(c, f, 14 * reach)
      const bend = Math.abs(wrap(angle([c.x, c.z], far) - c.yaw))
      const baseLimit = c.lim[c.i] * Math.max(0.35, 1 - bend * 0.9)
      const limit = c.bus ? baseLimit : Math.min(baseLimit * carKinds[c.kind].limitMult, carKinds[c.kind].top)
      const target = Math.min(limit, Math.max(0, (gap - 1.2) * 0.9))
      const before = c.speed
      c.speed += T.MathUtils.clamp(target - c.speed, -9 * dt, (c.bus ? 1.4 : carKinds[c.kind].accel) * dt)
      // Steer per metre travelled. Never move into the player, the scooter or a car.
      c.blocker = blocker && gap < 3 ? blocker : undefined
      const { x, z, yaw } = c,
        pinned = walkers.filter((w) => hit(c, w, 0.35))
      c.yaw = wrap(yaw + wrap(angle([x, z], aim) - yaw) * Math.min(1, (dt * c.speed * 0.9) / reach))
      ;[c.x, c.z] = offset([x, z], c.yaw, 0, c.speed * dt)
      const into =
        c.ghost <= 0 ? cars.find((o) => o !== c && bump(c, o) && !bump({ x, z, yaw }, o)) : undefined
      const walker = walkers.some((w) => !pinned.includes(w) && hit(c, w, 0.35))
      const theirs = mine.some((o) => bump(c, o) && !bump({ x, z, yaw }, o))
      if (into || walker || theirs || obstacles.some(([q, r]) => hit(c, q, r - 0.05))) {
        Object.assign(c, { x, z, yaw, speed: 0 })
        c.blocker = into ?? c.blocker
      }
      // Break a ring of cars waiting on each other, never a queue behind the player.
      // Only the ring's first car in the list drives through.
      c.wait = c.blocker && c.speed < 0.2 ? c.wait + dt : 0
      let o = c.blocker,
        first = true
      for (let n = 0; o && o !== c && n < FLEET; n++, o = o.blocker)
        first &&= cars.indexOf(o) > cars.indexOf(c)
      if (o === c && first && c.wait > 3) c.ghost = 2.5
      c.ghost = Math.max(0, c.ghost - dt)
      c.inside = hit(c, player, 0.3)
      c.lean = T.MathUtils.damp(c.lean, dt ? (c.speed - before) / dt : 0, 4, dt)
      extend(c)
    }
  }
  function draw() {
    const counts = carKinds.map(() => 0).concat(coaches.map(() => 0))
    for (const c of cars) {
      const axle = c.len * 0.64,
        front = offset([c.x, c.z], c.yaw, 0, axle),
        rear = offset([c.x, c.z], c.yaw, 0, -axle)
      const hf = land(front),
        hr = land(rear)
      // Follow the slope between the axles; squat a little on throttle and brake.
      pose.position.set(c.x, (hf + hr) / 2 + 0.045, c.z)
      pose.rotation.set(Math.atan2(hf - hr, 2 * axle) + T.MathUtils.clamp(c.lean, -6, 6) * 0.004, c.yaw, 0)
      pose.updateMatrix()
      const kind = c.bus ? carKinds.length + c.bus.model : c.kind,
        group = kind < carKinds.length ? carFleets[kind] : coaches[kind - carKinds.length],
        max = kind < carKinds.length ? FLEET : COACHES,
        i = counts[kind]++
      if (i >= max) continue
      for (const m of group) m.setMatrixAt(i, pose.matrix)
      group[0].setColorAt(i, c.color)
      if (c.bus) {
        c.bus.look.position.copy(pose.position)
        c.bus.look.rotation.copy(pose.rotation)
      }
    }
    for (const [kind, group] of [...carFleets, ...coaches].entries()) {
      for (const m of group) {
        m.count = counts[kind]
        m.instanceMatrix.needsUpdate = true
      }
      group[0].instanceColor!.needsUpdate = true
    }
  }
  // Nearest cars first, for the traffic voices and the distant hum.
  const nearby = ([x, z]: Point): Pose[] =>
    cars
      .map((c) => [Math.hypot(c.x - x, c.z - z), c] as const)
      .filter(([d]) => d < 220)
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c)

  // The keeper's side of the network: every car and bus, rounded. `kind` is a carKinds index,
  // or carKinds.length + the bus model.
  const snapshot = (): CarRow[] =>
    cars.map((c) => [
      c.id,
      round(c.x),
      round(c.z),
      round(c.yaw, 3),
      round(c.speed, 1),
      c.bus ? carKinds.length + c.bus.model : c.kind,
      c.bus ? routes.indexOf(c.bus.run) : c.paint,
    ])
  // Everyone else's side: put the cars where the keeper has them, adding and removing to match.
  function follow(rows: CarRow[], dt: number) {
    const ids = new Set(rows.map((r) => r[0]))
    for (let i = cars.length - 1; i >= 0; i--) if (!ids.has(cars[i].id)) drop(i)
    for (const [id, x, z, yaw, speed, kind, look] of rows) {
      let c = cars.find((c) => c.id === id)
      const busModel = kind - carKinds.length,
        bus = busModel >= 0,
        run = bus ? routes[look] : undefined
      if (bus && !run) continue
      if (!c || (c.bus ? carKinds.length + c.bus.model : c.kind) !== kind) {
        if (c) drop(cars.indexOf(c))
        c = {
          id,
          paint: bus ? 0 : look,
          kind: bus ? 0 : kind,
          x,
          z,
          yaw,
          speed,
          lean: 0,
          prev: -1,
          cur: -1,
          pts: [],
          lim: [],
          i: 0,
          wait: 0,
          ghost: 0,
          color: new T.Color(bus ? paints[busModel] : colors[look % colors.length]),
          inside: false,
          len: bus ? LENGTH / 2 : carKinds[kind].len,
          wid: bus ? WIDTH / 2 : carKinds[kind].wid,
          bus: run && { run, model: busModel, next: 0, dwell: 0, look: sign(run) },
        }
        cars.push(c)
        made = Math.max(made, id + 1)
      }
      if (c.bus && run && c.bus.run !== run) {
        c.bus.look.removeFromParent()
        c.bus.run = run
        c.bus.look = sign(run)
      }
      c.lean = T.MathUtils.damp(c.lean, dt ? (speed - c.speed) / dt : 0, 4, dt)
      Object.assign(c, { x, z, yaw, speed })
    }
  }
  function sign(run: Run) {
    const look = destination(run.ref, run.to)
    scene.add(look)
    return look
  }
  // A car taken over from the previous keeper: on the nearest lane heading its way, or the
  // nearest point of its bus run. False if there is none, and the car is dropped.
  function settle(c: Car) {
    if (c.bus) {
      const { run } = c.bus
      let j = 0
      run.pts.forEach(
        (p, k) =>
          k < run.pts.length - 1 && distance(p, [c.x, c.z]) < distance(run.pts[j], [c.x, c.z]) && (j = k),
      )
      board(c, run, j)
      return true
    }
    let best: (typeof edges)[number] | undefined,
      near = 6
    for (const e of edges) {
      const a = nodes[e.from].p,
        b = nodes[e.to].p
      if (Math.abs(wrap(angle(a, b) - c.yaw)) > 0.9) continue
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        f = T.MathUtils.clamp(((c.x - a[0]) * dx + (c.z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1),
        d = Math.hypot(c.x - a[0] - f * dx, c.z - a[1] - f * dz)
      if (d < near) [best, near] = [e, d]
    }
    if (!best) return false
    const a = nodes[best.from].p
    Object.assign(c, {
      prev: best.from,
      cur: best.to,
      pts: [offset(a, angle(a, nodes[best.to].p), best.lane, 0)],
      lim: [best.limit],
      i: 0,
      wait: 0,
      ghost: 0,
    })
    extend(c)
    return true
  }
  return Object.assign(update, { near, blocks, nearby, snapshot, follow })
}

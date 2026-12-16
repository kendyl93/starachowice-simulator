import raw from './lubianka.json'

export type Point = [number, number]
export type Path = Point[]
export type Building = {
  id: number
  p: Path
  kind: string
  levels?: number
  name?: string
  street?: string
  number?: string
}
export type Road = { p: Path; width: number; kind: string; name?: string; cycle?: boolean }
const data = raw as unknown as {
  lake: Path
  upper: Path
  lower: Path
  bridges: Path[]
  piers: Path[]
  beach: Path[]
  parking: Path[]
  buildings: Building[]
  forest: Path[]
  trees: Path
  roads: Road[]
  stops: { p: Point; name: string }[]
  shops: { p: Point; name: string }[]
  sports: { p: Path; kind: string }[]
}
export const map = { ...data, structures: data.buildings, buildings: data.buildings.map((b) => b.p) }
export const start: Point = [-215.5, -9.37]
export const heading = Math.atan2(-1, -0.337)
export const upperY = 4.2,
  lowerY = 0.22
export const stairs: Point = [-191.08, -0.69]
const landing: Point = [-187.1, 5.2]
export const route: Path = [[-199, -3.9], stairs, landing, [-175, 8.7], [-156, 10.8]]
export const bounds = { left: -950, right: 1500, top: -1395, bottom: 525 }
export const district = ([x, z]: Point) =>
  x > 780 && z < -585 ? 'Osiedle Południe' : z < -295 || x > 650 ? 'Wanacja' : 'Zalew Lubianka'
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const angle = (a: Point, b: Point) => Math.atan2(a[0] - b[0], a[1] - b[1])
export function offset([x, z]: Point, yaw: number, right: number, forward: number): Point {
  return [
    x + Math.cos(yaw) * right - Math.sin(yaw) * forward,
    z - Math.sin(yaw) * right - Math.cos(yaw) * forward,
  ]
}
export const local = (right: number, forward: number) => offset(start, heading, right, forward)

export function inside([x, z]: Point, path: Path) {
  let result = false
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [a, b] = path[i],
      [c, d] = path[j]
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) result = !result
  }
  return result
}
export function nearPath([x, z]: Point, path: Path, r: number) {
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1],
      dx = path[i][0] - ax,
      dz = path[i][1] - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < r * r) return true
  }
  return false
}
const onPier = (p: Point) =>
  map.piers.some((path) => inside(p, path) || nearPath(p, path, path.length === 2 ? 0.93 : 0.12))
const bridge = (p: Point) => map.bridges.some((path) => nearPath(p, path, 2))
export const woodenDeck = (p: Point) => onPier(p) || inside(p, map.upper) || inside(p, map.lower)
export const inWater = (p: Point) => inside(p, map.lake) && !woodenDeck(p) && !bridge(p)

// Approximate the bank behind the amphitheatre. Keep the waterline flat.
const clamp = (x: number) => Math.min(1, Math.max(0, x))
export function land([x, z]: Point) {
  const foot = -45 + clamp((x + 175) / 125) * 57 - clamp((-240 - x) / 80) * 40
  const slope = clamp((-z + foot) / 28)
  const bank = clamp((x + 320) / 70) * clamp((130 - x) / 75) * (upperY * slope + clamp((-z - 88) / 95) * 5)
  // Gradual climb away from the shore; flatten into the apartment courtyards.
  const climb = clamp((-z - 205) / 560)
  return bank * (1 - climb) + climb * 24
}
export const stairYaw = angle(stairs, landing)
export const stairLength = distance(stairs, landing)
const stoops: { door: Point; sin: number; cos: number }[] = []
export function addStoop(door: Point, yaw: number) {
  stoops.push({ door, sin: Math.sin(yaw), cos: Math.cos(yaw) })
}
// Resolve overlapping decks from the previous elevation; only the stairs
// connect them. The longitudinal component also drives the rendered steps.
export function elevation(p: Point, previous = 0) {
  const dx = p[0] - stairs[0],
    dz = p[1] - stairs[1]
  const along = -dx * Math.sin(stairYaw) - dz * Math.cos(stairYaw)
  const across = dx * Math.cos(stairYaw) - dz * Math.sin(stairYaw)
  if (Math.abs(across) < 1.93 && along >= -0.3 && along <= stairLength + 0.3)
    return upperY + (lowerY - upperY) * clamp(along / stairLength)
  if (inside(p, map.upper) && previous > 2.2) return upperY
  if (inside(p, map.lower) || onPier(p) || bridge(p)) return lowerY
  if (inside(p, map.upper) && inside(p, map.lake)) return upperY
  if (p[0] > 1170 && p[0] < 1370 && p[1] > -968 && p[1] < -916) {
    for (const { door, sin, cos } of stoops) {
      const x = p[0] - door[0],
        z = p[1] - door[1]
      const d = -x * sin - z * cos
      if (d >= 0 && d < 3.3 && Math.abs(x * cos - z * sin) < 1.16)
        return land(p) + 0.73 * clamp((3.3 - d) / 1.88)
    }
  }
  return land(p)
}

// Spatial buckets keep collisions local even in the residential area.
const grid = new Map<string, Path[]>()
export function obstruct(shape: Path) {
  const xs = shape.map((p) => p[0]),
    zs = shape.map((p) => p[1])
  for (let i = Math.floor((Math.min(...xs) - 1) / 12); i <= (Math.max(...xs) + 1) / 12; i++) {
    for (let j = Math.floor((Math.min(...zs) - 1) / 12); j <= (Math.max(...zs) + 1) / 12; j++) {
      const key = `${i},${j}`
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key)!.push(shape)
    }
  }
  return shape
}
// Free a shape again, e.g. when the player drives a parked car away.
export function unobstruct(shape: Path) {
  for (const list of grid.values()) if (list.includes(shape)) list.splice(list.indexOf(shape), 1)
}
export function block(p: Point, w: number, d = w, yaw = 0) {
  return obstruct(
    [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d],
      [-w, -d],
    ].map(([x, z]) => offset(p, yaw, x / 2, z / 2)),
  )
}
export function solid(p: Point, r = 0.32) {
  const shapes = grid.get(`${Math.floor(p[0] / 12)},${Math.floor(p[1] / 12)}`)
  return shapes?.some((s) => inside(p, s) || nearPath(p, s, r)) ?? false
}
export function boundary([x, z]: Point) {
  return x < bounds.left || x > bounds.right || z < bounds.top || z > bounds.bottom
}
// Benches pedestrians can sit on: centre and the yaw a sitter faces.
export const seats: { p: Point; yaw: number }[] = []
// Moving obstacles such as traffic register a hit test here. `thrown` is true for the
// player's car and things it knocks, which pass through walkers.
export const movers: ((p: Point, thrown: boolean, margin: number) => boolean)[] = []
export function canMove(p: Point, previous?: number, thrown = false, margin = 1) {
  return (
    !boundary(p) &&
    !solid(p, 0.32 * margin) &&
    !movers.some((hit) => hit(p, thrown, margin)) &&
    !inWater(p) &&
    (previous === undefined || Math.abs(elevation(p, previous) - previous) < 0.38)
  )
}

// Shared by the M map, radar and traversal checks. Follow the street
// centerlines, including the bends and actual intersections, not a straight GPS line.
function trace(name: string, from: Point, to: Point): Path {
  const edges = new Map<string, Point[]>()
  for (const road of map.roads) {
    if (road.name !== name) continue
    road.p.forEach((p, i) => {
      const neighbors = edges.get(String(p)) ?? []
      if (i) neighbors.push(road.p[i - 1])
      if (i + 1 < road.p.length) neighbors.push(road.p[i + 1])
      edges.set(String(p), neighbors)
    })
  }
  const vertices = [...edges.values()].flat()
  const nearest = (q: Point) => vertices.reduce((a, b) => (distance(a, q) < distance(b, q) ? a : b))
  const first = nearest(from),
    last = nearest(to)
  const todo: Path[] = [[first]],
    seen = new Set<string>()
  for (const path of todo) {
    const p = path[path.length - 1]
    if (String(p) === String(last)) return path
    if (seen.has(String(p))) continue
    seen.add(String(p))
    for (const next of edges.get(String(p)) ?? []) todo.push([...path, next])
  }
  throw new Error(`Disconnected street in snapshot: ${name}`)
}
const turn1: Point = [-160, -201],
  turn2: Point = [396, -10],
  turn3: Point = [806, -1186],
  turn4: Point = [1128, -926]
export const estateStart: Point = [1170, -1040]
export const promenade: Path = [
  start,
  [-220, -11],
  [-200.25, -73],
  [-197.6, -94],
  ...trace('Władysława Wagnera', [-197.6, -94], turn1),
  ...trace('Południowa', turn1, turn2),
  ...trace('Żytnia', turn2, turn3),
  ...trace('Aleja Świętego Jana Pawła II', turn3, turn4),
  ...trace('Piotra Wysockiego', turn4, [1171, -983]),
  estateStart,
]

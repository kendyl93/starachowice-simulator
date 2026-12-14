import * as T from 'three'
import { box, cream, dark, group, oval, rod, sign, surface } from './art'
import { angle, block, distance, land, offset, type Building, type Point } from './geo'

// Street View (Sep 2024). Miodowa meets Aleja Świętego Jana Pawła II at
// `corner`. Turning left (bearing ~19°) is a short ~380m run, modelled in
// full up to the world's x<1500 edge. Turning right (bearing ~199°) runs
// ~930m south; only the first ~200m (`rightDetailPath`) get individual
// hedge/fence treatment, the Kingdom Hall at ~400m gets its own shape, and
// the rest keeps the generic house palette, which already reads close to
// the cream-walled, red-tile-roofed houses seen on both stretches.
const corner: Point = [1369.4, -655.2]

const leftPath: Point[] = [
  corner,
  [1371, -659.8],
  [1372, -662.6],
  [1376.3, -674.7],
  [1395.6, -731],
  [1399.4, -742],
  [1402.7, -749.8],
  [1405.1, -756.6],
  [1409.3, -768.4],
  [1455.8, -899.9],
  [1462.9, -913],
  [1466.2, -916.1],
  [1473.6, -922.8],
]

const rightDetailPath: Point[] = [
  corner,
  [1367.5, -649.8],
  [1364.4, -640.7],
  [1359.7, -627.7],
  [1353.1, -608],
  [1332.6, -547.9],
  [1280, -396.5],
  [1274.6, -381.1],
  [1251.6, -313.4],
  [1239.2, -276.9],
  [1234.2, -262],
  [1224.8, -234.1],
  [1218.8, -215.6],
]

// Columnar thuja, as seen massed along the south stretch's iron fences.
const hedgeDark = [0x244529, 0x2d5030]
function thuja(g: T.Group, p: Point, h: number, i: number) {
  const t = group(g, p, 0, land(p))
  oval(t, hedgeDark[i % 2], 0, h / 2, 0, 0.36, h / 2, 0.36)
  oval(t, hedgeDark[(i + 1) % 2], 0, h * 0.3, 0, 0.44, h * 0.3, 0.44)
}

// North stretch: low cream garden walls behind which houses sit back.
// Registered solid so pedestrians and the player can't walk through it.
// South stretch: no fence, just the thuja hedges planted by `roadside` — a
// fence was tried there and dropped: it kept causing trouble (clutter at the
// junction, floating rail segments on the long straight) for little payoff.
const MAX_FENCE_CHUNK = 8
function fenceRun(g: T.Group, a: Point, b: Point) {
  const total = distance(a, b)
  if (total < 0.5) return
  const yaw = angle(a, b)
  // One terrain sample per short chunk, not per whole run: a straight run can
  // span tens of metres, and `land()` slopes enough over that distance that
  // a single flat box floats clear of the ground by its far end.
  const chunks = Math.ceil(total / MAX_FENCE_CHUNK)
  for (let i = 0; i < chunks; i++) {
    const t0 = (total * i) / chunks,
      t1 = (total * (i + 1)) / chunks,
      d = t1 - t0
    const p = offset(a, yaw, 0, t0)
    const f = group(g, p, yaw, land(p))
    box(f, 0xdbd0b8, 0, 0.36, -d / 2, 0.17, 0.72, d)
    box(f, 0xc7bb9c, 0, 0.75, -d / 2, 0.2, 0.06, d)
    block(offset(p, yaw, 0, d / 2), 0.3, d, yaw)
  }
}

// The Jana Pawła II corner (retail building, crossings) and the Miodowa 04
// stop keep their own generic furniture; don't plant fences or hedges
// through either, or run them straight through the junction.
const JUNCTION_CLEAR = 16
const busStopAt: Point = [1349.2, -619.6]
const BUS_STOP_CLEAR = 6

function trimStart(path: Point[], clear: number): Point[] {
  let left = clear
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    const d = distance(a, b)
    if (left < d) return [offset(a, angle(a, b), 0, left), ...path.slice(i)]
    left -= d
  }
  return [path[path.length - 1]]
}

function roadside(g: T.Group, path: Point[], fence: boolean, side: number, hedgeEvery: number) {
  const trimmed = trimStart(path, JUNCTION_CLEAR)
  let hi = 0
  for (let i = 1; i < trimmed.length; i++) {
    const a = trimmed[i - 1],
      b = trimmed[i]
    if (distance(a, b) < 0.5) continue
    const yaw = angle(a, b)
    const fa = offset(a, yaw, side, 0),
      fb = offset(b, yaw, side, 0)
    if (fence && distance(fa, busStopAt) > BUS_STOP_CLEAR && distance(fb, busStopAt) > BUS_STOP_CLEAR)
      fenceRun(g, fa, fb)
    const len = distance(fa, fb)
    for (let t = hedgeEvery / 2; t < len; t += hedgeEvery, hi++) {
      const p = offset(fa, yaw, 0, t)
      if (distance(p, busStopAt) > BUS_STOP_CLEAR) thuja(g, p, 1.5 + 0.5 * (hi % 3), hi)
    }
  }
}

export function miodowaStreet(g: T.Group) {
  roadside(g, leftPath, true, 5.4, 7.5)
  roadside(g, leftPath, true, -5.4, 9)
  roadside(g, rightDetailPath, false, 5.6, 3.2)
  roadside(g, rightDetailPath, false, -5.6, 3.6)

  // Two name signs at the corner, one facing each direction of travel.
  for (const [deg, side] of [
    [19, 1],
    [199, -1],
  ] as [number, number][]) {
    const yaw = (deg * Math.PI) / 180
    const p = offset(corner, yaw, side * 4.4, 3.2)
    const post = group(g, p, yaw, land(p))
    rod(post, dark, 0, 1.34, 0, 0.052, 2.68)
    box(post, cream, 0, 2.45, 0, 2.46, 0.515, 0.094)
    sign(post, 'Miodowa', '#164677', '#fff8df', 2.39, 0.449, 2.45, 0.053)
  }

  // Painted retaining wall on the curve ~260m up the north stretch: a
  // cyclist mural over a sandy render, shape and colour only.
  const muralAt: Point = [1456, -900.3]
  const wall = group(g, muralAt, (28 * Math.PI) / 180, land(muralAt))
  box(wall, 0xd9cdb0, -3, 1.1, 0.15, 14, 2.2, 0.3)
  box(wall, 0x3f6b8a, -6, 1.5, 0.32, 2.6, 1.7, 0.06)
  box(wall, 0x1c1c1c, -5.7, 0.55, 0.32, 1.7, 0.9, 0.06)
}

// Kingdom Hall of Jehovah's Witnesses (Miodowa 38), OSM id 431950776, set
// back off the west side ~400m down the south stretch. Street View shows a
// long, low hall: white roughcast walls, a dark low-pitch roof, a wide dark
// wood double door reached by a few steps. Shape and colour only.
const hallId = 431950776

export function miodowaBuilding(g: T.Group, b: Building): boolean {
  if (b.id !== hallId) return false
  const y = land(b.p[0]),
    h = 3.6
  surface(g, b.p, 0xece6d8, y, h)
  surface(g, b.p, 0x3c3a38, y + h, 0.3)
  // The street-facing (east) wall of the footprint, parallel to the road
  // here: a wide dark double door up a few steps, small windows either side
  // in a row. Hardcoded from the OSM footprint's own points, since the
  // polygon's single longest edge is actually a gable end, not this facade.
  const frontA: Point = [1225.3, -270.9],
    frontB: Point = [1228.8, -283.3]
  const d = distance(frontA, frontB),
    yaw = angle(frontA, frontB)
  const f = group(g, frontA, yaw, y)
  const mid = d / 2
  // `group`'s local -z (not x) runs from frontA to frontB — x is the small
  // outward offset off the wall face. Along-wall position goes in z (as -t),
  // and each box's along-wall/outward extents are its d/w sizes accordingly.
  box(f, 0x2c241e, 0.06, 1.1, -mid, 0.08, 2.2, 1.9)
  for (let i = 0; i < 3; i++) box(f, 0xaba294, 0.4 - i * 0.3, 0.07 + i * 0.13, -mid, 0.5, 0.13, 2.6)
  for (let t = 1.4; t < d - 0.6; t += 2.1) {
    if (Math.abs(t - mid) < 1.3) continue
    box(f, 0x37332d, 0.05, h - 1.2, -t, 0.07, 1.1, 1.1)
    box(f, 0xdadad2, 0.09, h - 1.2, -t, 0.03, 0.95, 0.95)
  }
  return true
}

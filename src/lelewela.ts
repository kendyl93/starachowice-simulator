import * as T from 'three'
import { beam, box, cream, dark, group, mesh, oval, rod, sign, surface } from './art'
import { addStoop, angle, block, distance, land, map, offset, seats, type Building, type Point } from './geo'
import { texture } from './environment'
import { prop } from './props'
import shopBoard from './lelewela-3a.webp'

const slate = 0x553837,
  trim = 0x5c3730,
  stone = 0xb29381,
  brick = 0x9f6754,
  frame = 0xeeeade
const sheet = 0x805354,
  steel = 0x54342b
// Street View palette: butter yellow and sage walls, mustard pilasters, dark
// brown fascia and downspouts, orange brick plinth, cream-yellow railings.
const yellow = 0xe8d495,
  sage = 0xb9c7a1,
  ivory = 0xece7d4,
  mustard = 0xd9b45e,
  fascia = 0x452a24,
  plinth = 0xb15f40,
  rail = 0xe0d394,
  rampWall = 0x6f343b,
  cobble = 0x9d9b96,
  redPaver = 0xa65a4b

// Local X follows the eaves towards higher addresses. The street is on the
// negative Z side. Each stairwell starts at an OSM entrance node, not at a
// uniform interval along the longest side of the block.
type Stair = {
  door: Point
  left: number
  right: number
  garages: number[]
  bench?: Point
  // A bare grey gable on this end of the block, as Street View shows behind the 5a kiosk.
  gable?: 'left' | 'right'
  // Street View (Sept 2024): every staircase is painted as its own segment.
  // Left wing, stairwell tower and right wing, as [left, tower, right].
  tone: [number, number, number]
}
type Block = { number: string; degrees: number; paint: number; stairs: Stair[] }
export const lelewela: Block[] = [
  {
    number: '1',
    degrees: 45,
    paint: 0xe5d39a,
    stairs: [
      {
        tone: [yellow, sage, yellow],
        door: [1185.5, -957.9],
        left: 9.4,
        right: 6.4,
        garages: [-7.67, -4.18, 4.15],
        bench: [1187.1, -960.9],
      },
      {
        door: [1194.8, -941.2],
        left: 12,
        right: 6.45,
        garages: [-7.44, -4, 4.13],
        tone: [ivory, yellow, ivory],
      },
    ],
  },
  {
    number: '3',
    degrees: 0.35,
    paint: 0xe5d39a,
    stairs: [
      {
        tone: [yellow, sage, yellow],
        door: [1212.4, -936.1],
        left: 9.3,
        right: 6.45,
        garages: [-7.3, -4.11, 4.1],
        bench: [1211.5, -939.6],
      },
      {
        tone: [yellow, ivory, ivory],
        door: [1231, -930.9],
        left: 12.25,
        right: 6.35,
        garages: [-7.73, -4.2, 4.14],
        bench: [1231.9, -934.7],
      },
      {
        door: [1243.8, -930.9],
        left: 6.45,
        right: 6.45,
        garages: [-4.01, 4.19],
        bench: [1242.9, -934.2],
        tone: [yellow, sage, yellow],
      },
      {
        door: [1256.9, -930.8],
        left: 6.65,
        right: 6.74,
        garages: [-4.15, 4.32],
        bench: [1255.9, -934],
        tone: [ivory, sage, ivory],
      },
    ],
  },
  {
    number: '5',
    degrees: -30.2,
    paint: 0xe5d39a,
    stairs: [
      {
        door: [1272, -936],
        left: 6.64,
        right: 6.3,
        garages: [-4.12, 4.12],
        bench: [1268.4, -939.7],
        tone: [yellow, ivory, yellow],
      },
      {
        door: [1282.8, -942.3],
        gable: 'right',
        left: 6.21,
        right: 6.63,
        garages: [-4.14, 4.2],
        bench: [1280.2, -944.7],
        tone: [sage, yellow, sage],
      },
    ],
  },
  {
    number: '7',
    degrees: 15.1,
    paint: 0xe5d39a,
    stairs: [
      {
        door: [1312.1, -943.2],
        gable: 'left',
        left: 9.2,
        right: 7.9,
        garages: [-7.42, -4.04, 4.13],
        bench: [1312.3, -948],
        tone: [yellow, sage, ivory],
      },
      {
        door: [1327.3, -939],
        left: 7.86,
        right: 6.43,
        garages: [-5.94, 4.14],
        bench: [1327, -942.6],
        tone: [sage, yellow, sage],
      },
      {
        door: [1341, -929.7],
        left: 9.24,
        right: 6.32,
        garages: [-7.4, -4.05, 4.1],
        bench: [1341.7, -937.1],
        tone: [yellow, sage, yellow],
      },
      {
        door: [1356.9, -919.8],
        left: 11.64,
        right: 6.52,
        garages: [-10.05, -7.04, -4.01, 4.1],
        tone: [ivory, sage, yellow],
      },
    ],
  },
]
const pitch = 0.422
const eaves = 13.36
const glass = [0x6a7f91, 0x8493a0, 0x93a0a8, 0x586b7b, 0x75858f]

function windowUnit(g: T.Group, x: number, y: number, z: number, w: number, h: number, i: number) {
  box(g, 0x51483d, x, y, z, w + 0.18, h + 0.17, 0.062)
  box(g, frame, x, y, z - 0.041, w + 0.095, h + 0.095, 0.07)
  box(g, glass[i % 5], x, y, z - 0.084, w - 0.061, h - 0.059, 0.038)
  if (w > 1.12) box(g, frame, x + 0.126, y, z - 0.116, 0.057, h, 0.052)
  if (i % 3 !== 1) box(g, 0xdad6c7, x, y + h * 0.337, z - 0.107, w - 0.05, h * 0.214, 0.01)
  if (i % 4 === 0) box(g, 0xd1ccba, x - w * 0.35, y, z - 0.11, w * 0.205, h - 0.074, 0.012)
  box(g, 0xbab4a8, x, y - h * 0.5 - 0.054, z - 0.093, w + 0.24, 0.062, 0.195)
}

// Gable cross section is extruded along the ridge. Each change of setback
// gets a separate run so the staggered roofs do not cover empty space.
function roof(g: T.Group, x: number, w: number, h: number, plaster: number, tile = slate, rib = sheet) {
  const ridge = 5.94,
    lift = 5.54 * Math.tan(pitch)
  const triangle = new T.Shape([new T.Vector2(0.4, 0), new T.Vector2(11.48, 0), new T.Vector2(ridge, lift)])
  const end = new T.ExtrudeGeometry(triangle, { depth: w, bevelEnabled: false })
  mesh(g, end.rotateY(-Math.PI / 2), plaster, x + w / 2, h, 0)
  for (const s of [-1, 1]) {
    box(g, tile, x, h + lift / 2, ridge + s * 2.86, w + 0.34, 0.193, 6.34).rotation.x = s * pitch
    // Deep dark fascia, the broad brown band every segment wears at the eaves.
    box(g, fascia, x, h - 0.14, ridge + s * 5.82, w + 0.34, 0.54, 0.2)
    for (let i = -w / 2; i < w / 2; i += 0.69) {
      box(g, rib, x + i, h + lift / 2 + 0.106, ridge + s * 2.86, 0.027, 0.035, 6.34).rotation.x = s * pitch
    }
  }
  box(g, rib, x, h + lift + 0.13, ridge, w + 0.42, 0.178, 0.297)
  for (const dx of [-w * 0.292, w * 0.273]) {
    box(g, brick, x + dx, h + 2.17, 4.07, 0.86, 2.3, 0.73)
    box(g, slate, x + dx, h + 3.36, 4.07, 1.025, 0.112, 0.89)
    box(g, 0x3c342e, x + dx, h + 3.074, 3.687, 0.63, 0.172, 0.03)
    box(g, 0x45454b, x + dx + 1.27, h + 1.33, 2.71, 0.87, 0.124, 1.21).rotation.x = -pitch
  }
}

function entrance(g: T.Group, b: Block, index: number) {
  const tower = b.stairs[index].tone[1]
  box(g, tower, 0, 7.87, -0.08, 3.39, 10.92, 0.208)
  for (const s of [-1, 1]) {
    // Mustard pilaster strips on both sides of the tower, a brown downspout beside them.
    box(g, mustard, s * 1.73, 6.67, -0.14, 0.3, 13.34, 0.36)
    rod(g, fascia, s * 2.02, 6.9, 0.46, 0.05, 13.6)
    box(g, 0xf0ece0, s * 1.56, 1.94, -0.204, 0.13, 2.65, 0.15)
  }
  // Half-landing windows: wide and low, not full tower width.
  for (let f = 0; f < 4; f++) windowUnit(g, 0, 4.51 + f * 2.44, -0.2, 1.5, 0.95, index * 3 + f)
  // White plastered porch box with a dark brown door.
  box(g, 0xf1ede1, 0, 1.76, -0.118, 2.52, 2.59, 0.21)
  box(g, 0x4b2d27, -0.55, 1.3, -0.236, 0.95, 2.1, 0.04)
  box(g, 0x7d8a8e, -0.55, 1.75, -0.262, 0.32, 0.9, 0.026)
  box(g, 0x2f2522, 0.62, 1.88, -0.236, 0.7, 1.0, 0.04)
  box(g, 0x7d8a8e, 0.62, 1.88, -0.262, 0.54, 0.84, 0.026)
  box(g, 0xd3b482, -0.12, 1.2, -0.304, 0.038, 0.474, 0.068)
  for (const s of [-1, 1]) beam(g, steel, [s * 1.51, 2.2, -0.27], [s * 1.51, 2.94, -1.63], 0.044)
  box(g, 0x374047, 1.0, 1.0, -0.237, 0.172, 0.345, 0.092)
  // Brown ribbed canopy.
  box(g, 0x5a3329, 0, 3.19, -0.952, 3.97, 0.138, 2.27).rotation.x = -0.161
  box(g, fascia, 0, 3.053, -2.02, 3.98, 0.117, 0.13)
  // Small white address plate above the canopy, as on the real stairwells.
  const marker = group(g, [-1.077, -0.251], Math.PI)
  const low = (b.stairs.length - 1 - index) * 10 + 1
  sign(marker, `${low} – ${low + 9}`, '#f0ece0', '#2b2b2b', 0.769, 0.224, 2.72, 0.028)
  const plaque = group(g, [0, -0.196], Math.PI)
  sign(plaque, `Lelewela ${b.number}`, '#f4f1e6', '#202020', 1.54, 0.438, 3.559, 0.035)
}

function garage(g: T.Group, x: number, index: number) {
  // Two-leaf dark brown doors in the orange brick plinth.
  const wood = [0x4a2f29, 0x3f2a27, 0x53352c][index % 3]
  box(g, 0x35251f, x, 1.133, 0.684, 2.695, 2.266, 0.196)
  for (const s of [-1, 1]) {
    box(g, wood, x + s * 0.61, 1.083, 0.556, 1.2, 2.123, 0.075)
    for (const y of [0.5, 1.1, 1.7]) box(g, 0x2a1b17, x + s * 0.61, y, 0.51, 1.12, 0.05, 0.02)
    box(g, 0xb9b6aa, x - s * 0.1, 1.05, 0.5, 0.035, 0.22, 0.04)
  }
  box(g, 0x211512, x, 1.083, 0.5, 0.04, 2.12, 0.04)
  box(g, 0xd5cfbd, x, 2.302, 0.55, 2.856, 0.113, 0.404)
  for (const s of [-1, 1]) box(g, 0x3d2c27, x + 1.27 * s, 1.119, 0.5, 0.069, 2.235, 0.12)
  for (let j = 0; j < 5; j++) box(g, 0x2a1d19, x + 0.892 - j * 0.072, 0.275, 0.507, 0.046, 0.153, 0.019)
}

// Wings and tower carry separate paint, as every staircase does in Street View.
function facade(g: T.Group, stair: Stair) {
  const [l, , r] = stair.tone
  const low = 2.4,
    top = eaves,
    mid = (low + top) / 2,
    h = top - low
  // The slab starts 0.2 m in front of the old wall so the window units sit in it.
  box(g, l, -(stair.left + 1.8) / 2, mid, 0.7, stair.left - 1.8, h, 0.4)
  box(g, r, (stair.right + 1.7) / 2, mid, 0.7, stair.right - 1.7, h, 0.4)
  for (const [x, w] of [
    [-(stair.left + 1.8) / 2, stair.left - 1.8],
    [(stair.right + 1.7) / 2, stair.right - 1.7],
  ]) {
    // Pale ledge over the plinth, then the dark brown band that runs above the garages.
    box(g, 0xe9e4d4, x, 2.3, 0.55, w, 0.14, 0.5)
    box(g, fascia, x, 2.43, 0.52, w, 0.1, 0.62)
  }
  if (stair.gable) {
    const s = stair.gable === 'left' ? -1 : 1
    box(g, 0xa7a59d, s * ((s < 0 ? stair.left : stair.right) + 0.02), mid, 3.9, 0.14, h, 6.2)
  }
  // Mustard pilaster at each end of the segment and a downspout beside it.
  for (const [x, s] of [
    [-stair.left + 0.15, -1],
    [stair.right - 0.15, 1],
  ]) {
    box(g, mustard, x, mid, 0.52, 0.3, h, 0.44)
    rod(g, fascia, x - s * 0.34, 6.9, 0.46, 0.05, 13.6)
  }
}

function balconies(g: T.Group, span: number) {
  const rear = group(g, [0, 12.14], Math.PI)
  for (const s of [-1, 1]) {
    const x = s * span
    box(rear, frame, s * (span + 1.576), 6.64, -0.36, 0.252, 13.23, 1.09)
    for (let f = 0; f < 4; f++) {
      const y = 2.294 + f * 2.74
      windowUnit(rear, x, y + 1.24, -0.08, 2.53, 2.16, f + (s + 1))
      box(rear, frame, x, y, -0.953, 3.151, 0.188, 1.873)
      box(rear, cream, x, y + 0.349, -1.798, 2.997, 0.474, 0.102)
      for (let i = 0; i < 3; i++) box(rear, trim, x, y + 0.697 + i * 0.167, -1.798, 3.065, 0.113, 0.07)
      for (const side of [-1, 1]) {
        box(rear, trim, x + side * 1.46, y + 0.568, -1.802, 0.071, 1.063, 0.072)
        for (let j = 0; j < 3; j++)
          box(rear, trim, x + side * 1.465, y + 0.697 + j * 0.167, -0.97, 0.052, 0.116, 1.67)
      }
      if ((s + f) % 2 === 0) {
        box(rear, brick, x, y + 0.901, -1.945, 1.788, 0.215, 0.263)
        for (let j = -3; j <= 3; j++)
          oval(rear, j % 2 ? 0x476129 : 0xa93a4b, x + j * 0.24, y + 1.017, -1.965, 0.18, 0.144, 0.161)
      }
    }
  }
}

// Recognize the long south-side pavement even if the OSM editor moves a
// vertex or reverses the way. Preserve the ordinary paths if it's split.
const southSide =
  map.roads.find(
    (r) =>
      r.kind === 'footway' &&
      r.p.some((p) => distance(p, [1189.7, -962.8]) < 3) &&
      r.p.some((p) => distance(p, [1362.6, -941.5]) < 3),
  )?.p ?? []
const pavement =
  southSide.length && southSide[0][0] > southSide[southSide.length - 1][0]
    ? [...southSide].reverse()
    : southSide

// Intersect a driveway axis with the mapped kerb. The twelve approaches
// fan out over very different distances as the street turns.
function driveLength(door: Point, yaw: number, x: number) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const local = ([a, b]: Point) => [
    (a - door[0]) * cos - (b - door[1]) * sin,
    -(a - door[0]) * sin - (b - door[1]) * cos,
  ]
  for (let i = 1; i < pavement.length; i++) {
    const [u, v] = local(pavement[i - 1]),
      [r, s] = local(pavement[i])
    if (x >= u && x <= r && r > u) return Math.max(3, v + ((s - v) * (x - u)) / (r - u) - 0.68)
  }
  return 6
}

// Low-poly planting seen along the stairs in Street View: clipped round
// shrubs, columnar thuja and the dark purple plum trees at the entrances.
const lawn = 0x6f903f
function shrub(g: T.Object3D, x: number, z: number, r: number, i = 0) {
  oval(g, [0x35532b, 0x3d6030, 0x2f4b29][i % 3], x, r * 0.75, z, r, r * 0.82, r)
}
function thuja(g: T.Object3D, x: number, z: number, h: number) {
  oval(g, 0x244529, x, h / 2, z, 0.34, h / 2, 0.34)
  oval(g, 0x2d5030, x, h * 0.3, z, 0.42, h * 0.3, 0.42)
}
function plum(g: T.Group, p: Point, s = 1) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x4a382d, 0, 1.3 * s, 0, 0.09 * s, 2.6 * s)
  for (const [x, y, z, r, c] of [
    [0, 3.4, 0, 1.55, 0x5b3459],
    [0.9, 2.9, 0.4, 1.1, 0x6d4468],
    [-0.8, 3.0, -0.5, 1.15, 0x51304f],
    [0.2, 4.1, -0.2, 0.9, 0x69405f],
  ] as const)
    oval(tree, c, x * s, y * s, z * s, r * s, r * 0.85 * s, r * s)
  block(p, 0.45)
}
function willow(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x54463a, 0, 1.6, 0, 0.14, 3.2)
  oval(tree, 0x8da24e, 0, 4.9, 0, 2.5, 1.7, 2.5)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    oval(tree, i % 2 ? 0x7e9444 : 0x6f8a3d, Math.cos(a) * 2.35, 2.9, Math.sin(a) * 2.35, 0.5, 1.8, 0.5)
  }
  block(p, 0.4)
}

function approach(g: T.Group, stair: Stair, yaw: number, index: number) {
  const { door, garages, bench } = stair
  const bay = group(g, door, yaw, land(door))
  addStoop(door, yaw)
  // Green lawn between the paving, down to the street footway.
  const toKerb = (x: number) => driveLength(door, yaw, x) + 0.7
  surface(
    bay,
    [
      [-stair.left, 0.6],
      [stair.right, 0.6],
      [stair.right, -toKerb(stair.right)],
      [-stair.left, -toKerb(-stair.left)],
    ],
    lawn,
    0.02,
  )
  // Planting beside the path and the ramp: round shrubs, thuja, the odd plum tree.
  for (const s of [-1, 1]) {
    shrub(bay, s * 1.75, -3.6, 0.5, index + (s + 1))
    shrub(bay, s * 1.75, -4.7, 0.38, index + 1)
    if ((index + (s + 1) / 2) % 3 === 0) thuja(bay, s * 1.75, -6.1, 2.2 + 0.4 * ((index + 1) % 3))
    if ((index * 2 + (s + 1) / 2) % 5 === 1) plum(g, offset(door, yaw, s * 1.8, toKerb(s * 1.8) * 0.5), 0.9)
  }
  const walk = map.roads.find((r) => distance(r.p[0], door) < 0.1 && r.kind === 'footway')
  if (walk) {
    const len = distance(door, walk.p[1]),
      dir = angle(door, walk.p[1])
    const path = group(g, door, dir, land(door))
    box(path, cobble, 0, 0.048, -len / 2, 1.8, 0.045, len)
    for (const s of [-1, 1]) box(path, redPaver, s * 0.84, 0.079, -len / 2, 0.2, 0.026, len)
  }
  box(bay, 0x9b5c4d, 0, 0.36, -0.747, 2.28, 0.72, 1.494)
  for (let i = 0; i < 6; i++) {
    const h = (6 - i) * 0.112
    box(bay, i % 2 ? 0xa9a69f : 0xb7b4ad, 0, h / 2, -1.626 - i * 0.3, 2.28, h, 0.303)
  }
  for (const side of [-1, 1]) {
    const x = side * 1.24
    box(bay, rampWall, x, 0.428, -1.62, 0.221, 0.856, 3.24)
    box(bay, 0x8c4a4f, x, 0.864, -1.62, 0.272, 0.086, 3.32)
    for (let j = 0; j < 20; j++) {
      const z = 0.2 + j * 0.16
      const height = 1.703 - 0.59 * Math.max(0, (z - 1.42) / 1.68)
      rod(bay, rail, x, (height + 0.9) / 2, -z, 0.018, height - 0.9)
    }
    beam(bay, rail, [x, 1.71, -0.13], [x, 1.71, -1.42], 0.039)
    beam(bay, rail, [x, 1.71, -1.42], [x, 1.12, -3.12], 0.039)
    beam(bay, rail, [x, 1.0, -0.13], [x, 1.0, -1.42], 0.025)
    block(offset(door, yaw, x, 1.62), 0.21, 3.18, yaw)
  }
  for (const x of garages) {
    const d = driveLength(door, yaw, x)
    box(bay, cobble, x, 0.017, -d / 2 + 0.27, 2.91, 0.047, d + 0.57)
    for (const s of [-1, 1]) {
      box(bay, 0x8e8c87, x + s * 1.429, 0.085, -d / 2 + 0.26, 0.119, 0.157, d + 0.54)
      box(bay, redPaver, x + s * 1.263, 0.052, -d / 2 + 0.26, 0.166, 0.038, d + 0.54)
      box(bay, 0xaaa8a2, x + s * 0.781, 0.044, -d / 2 + 0.26, 0.305, 0.008, d + 0.5)
    }
    for (let j = 1; j < d; j += 1.2) box(bay, 0x85837e, x, 0.045, -j, 2.44, 0.013, 0.021)
  }
  if (bench) {
    const dir = walk ? angle(door, walk.p[1]) : yaw
    // OSM supplies the bench centre, not its orientation. Place the long
    // side along the path, with a clear strip up the middle for pedestrians.
    const dx = bench[0] - door[0],
      dz = bench[1] - door[1]
    const cross = dx * Math.cos(dir) - dz * Math.sin(dir)
    const side = cross < 0 ? -1 : 1
    const along = Math.max(4.27, -dx * Math.sin(dir) - dz * Math.cos(dir))
    const spot = offset(door, dir, side * Math.max(1.3, Math.abs(cross)), along)
    const seatYaw = dir + (side * Math.PI) / 2
    const seat = group(g, spot, seatYaw, land(spot))
    for (const s of [-1, 1]) {
      box(seat, 0x232326, s * 0.58, 0.24, 0, 0.075, 0.475, 0.52)
      box(seat, 0x232326, s * 0.58, 0.663, 0.214, 0.062, 0.562, 0.058)
    }
    for (let i = 0; i < 4; i++) box(seat, 0x8d4e2c, 0, 0.478, 0.123 * i - 0.191, 1.62, 0.068, 0.105)
    for (let i = 0; i < 3; i++) box(seat, 0x975638, 0, 0.619 + i * 0.133, 0.171, 1.62, 0.108, 0.054)
    prop('bin', offset(spot, seatYaw, 1.4, -0.3), seatYaw)
    block(spot, 1.62, 0.51, seatYaw)
    seats.push({ p: spot, yaw: seatYaw })
  }
}

type ParkCar = (g: T.Group, p: Point, yaw: number, i: number) => void
// Rows opposite the south-side driveways. The groups leave the stair
// crossing, the recycling island and the two side streets clear.
const rows: [Point, Point, number][] = [
  [[1180.9, -986.2], [1186.9, -980.3], 3],
  [[1203, -963.8], [1210, -958.4], 3],
  [[1212.4, -957.4], [1219.9, -953.9], 3],
  [[1222, -953.4], [1229.7, -951.6], 3],
  [[1236.7, -951.1], [1257.8, -952.4], 8],
  [[1261.5, -952.6], [1270.1, -955.6], 3],
  [[1307.9, -966.7], [1320.4, -963.4], 5],
  [[1328.5, -961.7], [1366.3, -951.4], 14],
]
function parkingAndGreen(g: T.Group, car: ParkCar) {
  rows.forEach(([a, b, count], j) => {
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0])
    const len = distance(a, b)
    const row = group(g, a, yaw, land(a))
    box(row, 0x64625f, len / 2, 0.024, 0, len + 2.62, 0.026, 4.63)
    for (let i = 0; i < count; i++) {
      const x = (len * i) / (count - 1)
      if ((i + j) % 4 !== 2) car(g, offset(a, yaw, x, 0), yaw + ((i + j) % 3 ? Math.PI : 0), j + i)
      box(row, 0xe8e2d2, x - 1.3, 0.048, 0, 0.1, 0.016, 4.59)
    }
  })
  const bins = group(g, [1300.5, -972.9], -0.24, 24)
  for (const s of [-1, 1]) {
    for (const z of [-1.4, 1.4]) box(bins, steel, s * 3.13, 1.136, z, 0.101, 2.27, 0.103)
    box(bins, 0x668e99, s * 3.13, 0.956, 0, 0.07, 1.82, 2.79)
  }
  box(bins, 0x4e92a8, 0, 2.34, 0, 6.68, 0.162, 3.42)
  box(bins, 0x446574, 0, 0.95, -1.39, 6.27, 1.8, 0.075)
  for (const [i, c] of [0x397357, 0x285284, 0xd29d37, 0x605039].entries()) {
    box(bins, c, i * 1.52 - 2.26, 0.664, 0, 1.286, 1.154, 1.48)
    box(bins, 0x323731, i * 1.52 - 2.26, 1.27, 0, 1.32, 0.158, 1.538)
  }
  block([1300.5, -972.9], 6.43, 2.97, -0.24)
  for (const [x, z, yaw] of [
    [1191, -955, -0.79],
    [1203, -947, -0.79],
    [1222, -938, 0],
    [1237.38, -938, 0],
    [1250.28, -937, 0],
    [1265, -939, 0.53],
    [1299, -938, 0],
    [1320, -947, -0.26],
    [1348, -935, -0.26],
    [1367, -928, -0.26],
    [1230, -960, 1.25],
    [1256, -962, 1.25],
    [1285, -973, 0],
    [1309, -975, 1.55],
  ]) {
    const bed = group(g, [x, z], yaw, 24)
    for (let i = -3; i <= 3; i++) {
      const r = 0.44 + 0.094 * Math.cos(i + x)
      shrub(bed, 0, i * 0.62, r, i + Math.round(x))
      if ((i + Math.round(x)) % 4 === 0) thuja(bed, 0.2, i * 0.62 + 0.3, 1.5 + r)
    }
  }
}

export function lelewelaStreet(g: T.Group, car: ParkCar) {
  let n = 0
  for (const b of lelewela)
    for (const stair of b.stairs) approach(g, stair, (-b.degrees * Math.PI) / 180, n++)
  parkingAndGreen(g, car)
  const paving = texture(256, (c) => {
    // Grey concrete block paving laid in a running bond, with red courses.
    c.fillStyle = '#6f6d69'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 16; i++)
      for (let j = -1; j < 8; j++) {
        c.fillStyle = ['#a7a5a0', '#b4b2ac', '#9d9b96', '#aaa8a2'][(i * 11 + j * j) % 4]
        if (i % 8 === 3) c.fillStyle = ['#a65d4e', '#b3695a'][(i + j) % 2]
        c.fillRect(32 * j + (i % 2) * 16, 16 * i, 31, 15)
      }
  })
  const stones = new T.MeshStandardMaterial({ map: paving })
  for (let i = 1; i < pavement.length; i++) {
    const a = pavement[i - 1],
      b = pavement[i]
    const d = distance(a, b)
    if (a[0] < 1170) continue
    const slab = group(g, a, angle(a, b), land(a))
    const geo = new T.PlaneGeometry(1.87, d + 0.34)
    const uv = geo.getAttribute('uv')
    for (let k = 0; k < uv.count; k++) uv.setY(k, (uv.getY(k) * d) / 2.2)
    const path = new T.Mesh(geo, stones)
    path.rotation.x = -Math.PI / 2
    path.position.set(0, 0.079, -d / 2)
    path.receiveShadow = true
    slab.add(path)
    for (const s of [-1, 1])
      box(slab, s < 0 ? 0x8a8883 : redPaver, s * 0.932, 0.062, -d / 2, 0.128, 0.091, d + 0.21)
  }
  for (const p of [
    [1182, -971],
    [1208, -948],
    [1235, -942],
    [1263, -943],
    [1297, -956],
    [1324, -950],
    [1355, -941],
  ] as Point[]) {
    // Tall grey pole with an arm over the carriageway, like the lamps along Wysockiego.
    const pole = group(g, p, Math.PI / 2, land(p))
    rod(pole, 0x6a6d70, 0, 3.3, 0, 0.075, 6.6)
    rod(pole, 0x5a5d60, 0, 0.45, 0, 0.12, 0.9)
    beam(pole, 0x6a6d70, [0, 6.5, 0], [1.3, 7.05, 0], 0.06)
    box(pole, 0x585b5e, 1.6, 7.05, 0, 0.95, 0.15, 0.38)
    box(pole, cream, 1.6, 6.97, 0, 0.8, 0.04, 0.3)
  }
  // Weeping willows on the Dwernickiego lawns, as seen from the street.
  for (const p of [
    [1226, -960],
    [1201, -975],
  ] as Point[])
    willow(g, p)
  const bump = group(g, [1198.5, -960.9], 0.797, 24)
  for (let i = -5; i <= 5; i++)
    box(bump, i % 2 ? 0x96473c : 0xd4c7ad, i * 0.435, 0.083, 0, 0.43, 0.091, 0.596)
  const notice = group(g, [1190.3, -976.1], -0.73, 24)
  for (const x of [-0.91, 0.91]) rod(notice, steel, x, 1.11, 0, 0.047, 2.22)
  box(notice, 0x374b46, 0, 1.65, 0, 2.15, 1.34, 0.16)
  sign(notice, 'OGŁOSZENIA', '#374b46', '#f2e8cf', 1.95, 0.31, 2.11, 0.092)
  for (let i = 0; i < 5; i++)
    box(notice, i % 2 ? cream : 0xe2c291, (i - 2) * 0.36, 1.55, 0.09, 0.316, 0.56, 0.02)
}

function apartment(g: T.Group, building: Building, b: Block) {
  const y = land(building.p[0]),
    yaw = (-b.degrees * Math.PI) / 180
  surface(g, building.p, plinth, y - 0.18, 2.51)
  surface(g, building.p, b.paint, y + 2.33, eaves - 2.33)
  b.stairs.forEach(({ door, left, right, garages }, index) => {
    const bay = group(g, door, yaw, y)
    roof(bay, (right - left) / 2, left + right, eaves, b.stairs[index].gable ? 0xa7a59d : b.paint)
    facade(bay, b.stairs[index])
    entrance(bay, b, index)
    for (const [j, x] of garages.entries()) garage(bay, x, index + j)
    for (const s of [-1, 1]) {
      const side = s === -1 ? left : right
      const strip = s * (side - 0.241)
      box(bay, trim, strip, 6.694, 0.455, 0.103, 13.402, 0.113)
      for (let f = 0; f < 4; f++) {
        const row = 3.776 + f * 2.735
        windowUnit(bay, 3.05 * s, row, 0.504, 1.211, 1.45, f + index)
        windowUnit(bay, 4.79 * s, row + 0.414, 0.502, 1.042, 0.584, f + 2)
        if (side > 7.3) windowUnit(bay, 6.438 * s, row, 0.519, 0.899, 1.464, f + 1)
        if (side > 8.5) windowUnit(bay, 8.18 * s, row, 0.513, 0.97, 1.49, f + 2)
      }
    }
    balconies(bay, 2.066)
  })
}

// Shorter Dwernickiego buildings stand uphill, with their balconies facing
// Lelewela. The three low annexes sit between the long blocks.
const opposite = new Map<number, [Point, number, number][]>([
  [233564743, [[[1243.4, -973.5], 0.3, 16.22]]],
  [
    233565085,
    [
      [[1216, -989.3], 44.5, 14.36],
      [[1227.2, -978.2], 44.5, 14.85],
    ],
  ],
])
const annexes = new Map([
  [488408453, '1a'],
  [488408455, '3a'],
  [488408456, '5a'],
])

function shopEntrance(g: T.Group, y: number) {
  // The narrow front of 3a faces the street. The old board projects left
  // over the passage towards number 5, leaving the walkway clear below.
  const front = group(g, [1264.75, -929.7], Math.PI - Math.atan2(0.2, 2.1), y)
  box(front, 0x935b47, 0, 2.56, 0.03, 2.1, 5.12, 0.12)
  box(front, 0x493024, 0, 1.22, 0.11, 1.14, 2.44, 0.09)
  box(front, 0xc4bba8, 0, 1.64, 0.17, 0.52, 0.38, 0.02)
  for (let i = -3; i <= 3; i++) box(front, 0x2b2521, i * 0.16, 1.22, 0.2, 0.019, 2.44)
  for (const h of [0.16, 0.81, 1.44, 2.12, 2.39]) box(front, 0x2b2521, 0, h, 0.2, 1.09, 0.026, 0.026)

  const board = group(front, [-0.39, 0.54], 0, 3.76)
  for (const x of [-0.51, 1.24]) box(board, steel, x, 0, -0.26, 0.08, 2.17, 0.51)
  box(board, 0x594d41, 0, 0, 0, 3.72, 2.34, 0.11)
  const image = new T.TextureLoader().load(shopBoard)
  image.colorSpace = T.SRGBColorSpace
  image.anisotropy = 8
  const ad = new T.Mesh(new T.PlaneGeometry(3.68, 2.3), new T.MeshBasicMaterial({ map: image }))
  ad.position.z = 0.061
  board.add(ad)
}

export function localBuilding(g: T.Group, b: Building) {
  const blockSpec = b.street === 'Joachima Lelewela' && lelewela.find((x) => x.number === b.number)
  const neighbors = opposite.get(b.id)
  const annex = annexes.get(b.id)
  const y = land(b.p[0])
  if (blockSpec) apartment(g, b, blockSpec)
  else if (neighbors) {
    surface(g, b.p, 0xece5d3, y, 10.09)
    for (const [p, rot, w] of neighbors) {
      const segment = group(g, p, (-rot * Math.PI) / 180, y)
      roof(segment, 0, w, 10.09, 0xece5d3, 0x7c3a43, 0x93505a)
      const rear = group(segment, [0, 11.49], Math.PI)
      for (let i = 0; i < 3; i++) {
        for (const x of [-5.1, -1.97, 1.97, 5.1]) {
          windowUnit(rear, x, 2.19 + i * 2.87, Math.abs(x) > 4 ? 0.52 : -0.15, 1.72, 1.48, i + 2)
          windowUnit(segment, x, 2.19 + i * 2.87, 0.47, 1.4, 1.43, i)
        }
        for (const s of [-1, 1]) {
          const x = s * 1.97
          box(rear, cream, x, 1.23 + i * 2.87, -0.89, 3.37, 0.152, 1.78)
          for (let j = 0; j < 4; j++)
            box(rear, trim, x, 1.487 + i * 2.87 + j * 0.224, -1.742, 3.38, 0.14, 0.07)
          for (const k of [-1, 1]) {
            if (i === 0) box(rear, 0xe6e2d6, x + k * 1.642, 3.7, -1.72, 0.24, 7.4, 0.24)
            box(rear, 0x4d3128, x + k * 1.642, 1.79 + i * 2.87, -1.746, 0.064, 1.11, 0.064)
            for (let j = 0; j < 4; j++)
              box(rear, trim, x + k * 1.642, 1.487 + i * 2.87 + j * 0.224, -0.92, 0.076, 0.14, 1.65)
          }
        }
      }
    }
  } else if (annex) {
    const kiosk = annex === '5a'
    const h = annex === '3a' ? 5.8 : kiosk ? 2.75 : 3.58
    surface(g, b.p, kiosk ? 0x2c3241 : 0xe8d8bb, y, h)
    surface(g, b.p, annex === '3a' ? 0x913e35 : kiosk ? 0x7e3d3c : 0x504d51, y + h, kiosk ? 0.85 : 0.29)
    if (annex === '3a') shopEntrance(g, y)
    for (let i = 1; i < b.p.length; i++) {
      const a = b.p[i - 1],
        end = b.p[i],
        d = distance(a, end)
      if (d < 2.41) continue
      const wall = group(g, a, angle(a, end), y)
      for (let j = 1.14; j < d; j += 2.3) {
        box(wall, kiosk ? 0x1d2530 : 0x344653, 0, 1.61, -j, 0.143, 2.12, 1.889)
        box(wall, kiosk ? 0xc9792d : frame, 0, 1.61, -j, 0.16, 2.16, 0.083)
      }
    }
  } else return false
  return true
}

import * as T from 'three'
import { beam, box, group, mesh, oval, rod, sign, surface } from './art'
import { block, land, offset, type Building, type Point } from './geo'

// ul. Piotra Wysockiego, remodelled from Street View (Sept 2024). The blocks are
// stepped rows of 4-storey flats on a brown garage storey: cream plaster, a dark
// brown fascia under a low pitched roof, stacked balconies on white columns and
// stairwells reached by steel-railed steps. Each block is a list of rectangular
// `runs` (the OSM footprints are axis-aligned), so a new block is one more table entry.

type Face = 'e' | 'w' | 'n' | 's'
type Run = {
  // World metres. z0 is the northern edge (more negative z).
  x0: number
  x1: number
  z0: number
  z1: number
  // Faces dressed as street fronts (stairwells, balconies, garages). The other long faces get plain
  // windows, and the end walls where the next run steps back get a blank wall.
  fronts: Face[]
  // Paint of each stairwell bay along the long axis, north to south (or west to east).
  tones: number[]
  // Direction of the ridge; by default along the longer side.
  ridge?: 'x' | 'z'
  // Set false where the block site draws its own paving instead of the lawn and garage tracks.
  lawn?: boolean
}
type Block = { id: number; number: string; runs: Run[]; site?: (g: T.Group, y: number) => void }

const buff = 0xdbd0b2,
  ivory = 0xe6e0cc,
  sand = 0xd2c4a0,
  ash = 0xb7b2a6,
  frame = 0xeeebe0,
  plinth = 0x6a4034,
  garageDoor = 0x70432f,
  fascia = 0x48322a,
  tile = 0x6d3c33,
  concrete = 0xe6e2d6,
  rail = 0x5c3b2e,
  stone = 0xa9a59a,
  steel = 0x6b7074,
  lawn = 0x649038,
  brick = 0xa59e90,
  redPaver = 0xb4806a
const glass = [0x6a7f91, 0x8493a0, 0x93a0a8, 0x586b7b, 0x75858f]

const floors = 4,
  floorH = 2.65,
  plinthH = 2.5,
  proud = 0.12,
  eaves = plinthH + floors * floorH
// Inner edge of the OSM footway that runs along the west side of the street.
const footway = 1164.4

// North stretch, west side. Runs are read off the OSM footprints and Street View.
export const wysockiego: Block[] = [
  {
    id: 488408430,
    number: '1',
    runs: [
      {
        x0: 1122.3,
        x1: 1134.6,
        z0: -994.5,
        z1: -983.8,
        fronts: ['e'],
        tones: [ivory],
        ridge: 'z',
        lawn: false,
      },
      { x0: 1120.7, x1: 1139.4, z0: -983.8, z1: -970.5, fronts: ['e'], tones: [buff], lawn: false },
    ],
    site(g, y) {
      // Private parking in front of number 1, with the big tree and the willow beside it.
      box(g, 0x8d887d, 1148.2, y + 0.03, -985.2, 26.4, 0.06, 18.4)
      const notice = group(g, [1145, -976.4], 0.1, y)
      for (const x of [-0.8, 0.8]) rod(notice, steel, x, 1.1, 0, 0.04, 2.2)
      box(notice, 0x1b45a0, 0, 1.9, 0, 2.0, 1.2, 0.06)
      sign(notice, 'TEREN PRYWATNY', '#1b45a0', '#f4f1e6', 1.8, 0.4, 2.2, 0.04)
      sign(notice, 'PARKING DLA MIESZKAŃCÓW', '#1b45a0', '#f4f1e6', 1.8, 0.22, 1.7, 0.04)
      bigTree(g, [1160, -989])
      willow(g, [1161, -997])
      noStopping(g, [1164.8, -999])
    },
  },
  {
    id: 233565405,
    number: '3',
    runs: [
      { x0: 1129.1, x1: 1141, z0: -1014.6, z1: -994.4, fronts: ['e'], tones: [buff] },
      { x0: 1135.8, x1: 1147.5, z0: -1054.4, z1: -1014.6, fronts: ['e'], tones: [ivory, buff, sand] },
      { x0: 1140.5, x1: 1152.3, z0: -1080.1, z1: -1054.4, fronts: ['e'], tones: [buff, ivory] },
      { x0: 1135.8, x1: 1147.2, z0: -1108.7, z1: -1080.1, fronts: ['e'], tones: [sand, buff] },
      { x0: 1131.1, x1: 1142.4, z0: -1137.4, z1: -1108.7, fronts: ['e'], tones: [ivory, buff] },
      { x0: 1126, x1: 1137.5, z0: -1165.6, z1: -1137.4, fronts: ['e'], tones: [buff, sand] },
    ],
    // Weeping willows and a big shade tree on the lawn, placed from Street View.
    site(g) {
      for (const p of [
        [1157, -1064],
        [1158.6, -1105],
        [1158.6, -1118],
      ] as Point[])
        willow(g, p)
      bigTree(g, [1159, -1052])
      for (const z of [-1050, -1112]) noStopping(g, [1164.8, z])
    },
  },
]

function window(g: T.Object3D, x: number, y: number, w: number, h: number, i: number, z = 0) {
  box(g, frame, x, y, z + 0.05, w + 0.16, h + 0.16, 0.1)
  box(g, glass[i % 5], x, y, z + 0.1, w, h, 0.05)
  box(g, 0xcfcabc, x, y - h / 2 - 0.1, z + 0.12, w + 0.3, 0.06, 0.2)
}

// Local frame of a face: x along the wall, y up, z out of the wall.
function frameOf(g: T.Group, run: Run, face: Face, y: number) {
  const { x0, x1, z0, z1 } = run
  if (face === 'e') return { f: group(g, [x1, z1], Math.PI / 2, y), d: z1 - z0 }
  if (face === 'w') return { f: group(g, [x0, z0], -Math.PI / 2, y), d: z1 - z0 }
  if (face === 'n') return { f: group(g, [x1, z0], -Math.PI, y), d: x1 - x0 }
  return { f: group(g, [x0, z1], 0, y), d: x1 - x0 }
}

const bayCount = (d: number) => Math.max(1, Math.round(d / 13.5))

function balconyStack(f: T.Object3D, x: number, i: number) {
  const w = 2.4
  for (let k = 0; k < floors; k++) {
    const level = plinthH + k * floorH
    box(f, concrete, x, level + 0.09, 0.75, w + 0.3, 0.18, 1.5)
    // Dark brown boards across the front and sides.
    box(f, rail, x, level + 0.62, 1.46, w + 0.3, 0.9, 0.06)
    for (const s of [-1, 1]) box(f, rail, x + s * (w / 2 + 0.12), level + 0.62, 0.78, 0.06, 0.9, 1.4)
    box(f, 0x2f3a40, x - 0.55, level + 1.25, 0.06, 0.95, 2.1, 0.06)
    box(f, 0x8a98a0, x - 0.55, level + 1.3, 0.1, 0.8, 1.9, 0.03)
    window(f, x + 0.62, level + 1.5, 0.85, 1.2, i + k)
  }
  for (const s of [-1, 1]) box(f, concrete, x + s * (w / 2 + 0.12), eaves / 2, 1.42, 0.28, eaves, 0.28)
}

// Two-leaf brown garage door in the plinth, under each balcony stack.
function garage(f: T.Object3D, x: number) {
  box(f, 0x2a1c18, x, 1.15, proud + 0.03, 2.5, 2.3, 0.06)
  for (const s of [-1, 1]) {
    box(f, garageDoor, x + s * 0.58, 1.1, proud + 0.08, 1.12, 2.1, 0.06)
    for (const h of [0.5, 1.1, 1.7]) box(f, 0x2b1b16, x + s * 0.58, h, proud + 0.12, 1.04, 0.05, 0.02)
  }
}

// Stairwell: lighter tower strip with slit windows, a raised door and a steel-railed flight of steps.
function stairwell(f: T.Group, cx: number, i: number, wx: (x: number, z: number) => Point, yaw: number) {
  const top = 1.32
  box(f, ivory, cx, plinthH + (eaves - plinthH) / 2, 0.08, 2.7, eaves - plinthH, 0.16)
  for (let k = 0; k < floors; k++) window(f, cx, plinthH + 1.7 + k * floorH, 0.85, 0.95, i + k, 0.16)
  box(f, ivory, cx, 2.3, 0.14, 2.6, 2.6, 0.12)
  box(f, stone, cx, top / 2, 0.75, 2.5, top, 1.3)
  box(f, 0x4a2c25, cx, top + 1.05, 0.26, 1.15, 2.1, 0.08)
  box(f, 0x7d8a8e, cx, top + 1.2, 0.31, 0.85, 1.6, 0.04)
  box(f, rail, cx, top + 2.45, 1.0, 3.0, 0.14, 2.0).rotation.x = -0.1
  for (let k = 0; k < 8; k++) {
    const h = (8 - k) * 0.165
    box(f, k % 2 ? 0xb6b2a8 : stone, cx, h / 2, 1.45 + k * 0.3, 2.3, h, 0.3)
  }
  for (const s of [-1, 1]) {
    const x = cx + s * 1.18
    beam(f, steel, [x, top + 0.95, 1.4], [x, top + 0.95, 0.15], 0.03)
    beam(f, steel, [x, top + 0.95, 1.4], [x, 0.95, 3.9], 0.03)
    beam(f, steel, [x, top + 0.45, 1.4], [x, 0.45, 3.9], 0.02)
  }
  block(wx(cx, 2.0), 2.6, 3.9, yaw)
}

// Round blue no-stopping sign on a pole, as at the lawn corners in Street View.
function noStopping(g: T.Group, p: Point) {
  const pole = group(g, p, Math.PI / 2, land(p))
  rod(pole, steel, 0, 1.2, 0, 0.04, 2.4)
  rod(pole, 0x2a5aa8, 0, 2.3, 0.05, 0.3, 0.04).rotation.x = Math.PI / 2
  box(pole, 0xc23a30, 0, 2.3, 0.09, 0.42, 0.06, 0.02).rotation.z = Math.PI / 4
  box(pole, 0xc23a30, 0, 2.3, 0.09, 0.42, 0.06, 0.02).rotation.z = -Math.PI / 4
}

function bench(g: T.Group, p: Point, yaw: number) {
  const seat = group(g, p, yaw, land(p))
  for (const s of [-1, 1]) box(seat, 0x2a2420, s * 0.7, 0.24, 0, 0.07, 0.48, 0.5)
  for (let k = 0; k < 4; k++) box(seat, 0x7a4a2f, 0, 0.48, 0.123 * k - 0.19, 1.7, 0.07, 0.1)
  for (let k = 0; k < 3; k++) box(seat, 0x7a4a2f, 0, 0.62 + k * 0.13, 0.2, 1.7, 0.1, 0.05)
  block(p, 1.7, 0.55, yaw)
}

function front(g: T.Group, run: Run, face: Face, y: number, n: number, seed: number) {
  const { f, d } = frameOf(g, run, face, y)
  const yaw = f.rotation.y
  const origin: Point = [f.position.x, f.position.z]
  const wx = (x: number, z: number) => offset(origin, yaw, x, -z)
  const W = d / n,
    half = W / 2,
    off = half - 2.0
  for (let i = 0; i <= n; i++) rod(f, rail, i * W, eaves / 2, 0.22, 0.04, eaves)
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * W
    stairwell(f, cx, seed + i, wx, yaw)
    for (const s of [-1, 1]) {
      const sx = cx + s * off
      balconyStack(f, sx, seed + i + s)
      garage(f, sx)
      // Plain windows between the tower and the balcony stack.
      const lo = 2.2,
        hi = off - 2.3
      const count = hi >= lo ? Math.floor((hi - lo) / 1.9) + 1 : 0
      for (let j = 0; j < count; j++) {
        const x = cx + s * (count === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * j) / (count - 1))
        for (let k = 0; k < floors; k++)
          window(f, x, plinthH + 1.55 + k * floorH, 1.25, 1.3, seed + i + j + k)
      }
    }
    // A bench beside the path to every other stairwell.
    if ((i + seed) % 2 === 0) bench(g, wx(cx + 3.7, 5.4), yaw + Math.PI / 2)
  }
}

// A blank end wall (where the next run steps back) and/or plain windows between `from` and `to`.
function plain(
  g: T.Group,
  run: Run,
  face: Face,
  y: number,
  from: number,
  to: number,
  seed: number,
  wall: boolean,
) {
  const { f } = frameOf(g, run, face, y)
  if (wall)
    box(f, ash, (from + to) / 2, plinthH + (eaves - plinthH) / 2, 0.06, to - from, eaves - plinthH, 0.12)
  const count = Math.floor((to - from) / 3.2)
  for (let j = 0; j < count; j++) {
    const x = from + ((to - from) * (j + 0.5)) / count
    for (let k = 0; k < floors; k++)
      window(f, x, plinthH + 1.55 + k * floorH, 0.9, 1.1, seed + j + k, wall ? 0.06 : 0)
  }
}

function gable(g: T.Group, run: Run, y: number, tone: number) {
  const { x0, x1, z0, z1 } = run
  const alongZ = run.ridge ? run.ridge === 'z' : z1 - z0 >= x1 - x0
  const w = alongZ ? x1 - x0 : z1 - z0,
    len = alongZ ? z1 - z0 : x1 - x0
  const rise = w * 0.24
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  const slope = new T.Shape([
    new T.Vector2(-w / 2 - 0.5, 0),
    new T.Vector2(w / 2 + 0.5, 0),
    new T.Vector2(0, rise + 0.12),
  ])
  const geo = new T.ExtrudeGeometry(slope, { depth: len + 0.7, bevelEnabled: false }).translate(
    0,
    0,
    -(len + 0.7) / 2,
  )
  mesh(g, alongZ ? geo : geo.rotateY(Math.PI / 2), tile, cx, y + eaves, cz)
  // Plaster gable triangles just proud of the roof ends.
  const cap = new T.Shape([new T.Vector2(-w / 2, 0), new T.Vector2(w / 2, 0), new T.Vector2(0, rise)])
  for (const s of [-1, 1]) {
    const end = new T.ExtrudeGeometry(cap, { depth: 0.08, bevelEnabled: false }).translate(
      0,
      0,
      s > 0 ? len / 2 + 0.4 : -len / 2 - 0.48,
    )
    mesh(g, alongZ ? end : end.rotateY(Math.PI / 2), tone, cx, y + eaves, cz)
  }
  // Deep dark fascia under the eaves along both long sides.
  for (const s of [-1, 1]) {
    if (alongZ) box(g, fascia, cx + s * (w / 2 + 0.3), y + eaves - 0.18, cz, 0.28, 0.9, len + 0.6)
    else box(g, fascia, cx, y + eaves - 0.18, cz + s * (w / 2 + 0.3), len + 0.6, 0.9, 0.28)
  }
  for (const t of [0.3, 0.7]) {
    const [px, pz] = alongZ ? [cx + 0.8, cz - len / 2 + len * t] : [cx - len / 2 + len * t, cz + 0.8]
    box(g, 0xcdb98f, px, y + eaves + rise + 0.2, pz, 0.9, 1.7, 0.9)
    box(g, 0x34302c, px, y + eaves + rise + 1.1, pz, 1.1, 0.14, 1.1)
  }
}

function dress(g: T.Group, b: Block) {
  const y = land([b.runs[0].x0, b.runs[0].z0])
  b.runs.forEach((run, ri) => {
    const { x0, x1, z0, z1 } = run
    const long = z1 - z0 >= x1 - x0
    const span = long ? z1 - z0 : x1 - x0
    const bays = bayCount(span)
    const seed = b.id + ri * 3
    box(
      g,
      plinth,
      (x0 + x1) / 2,
      y + plinthH / 2 - 0.09,
      (z0 + z1) / 2,
      x1 - x0 + 2 * proud,
      plinthH + 0.18,
      z1 - z0 + 2 * proud,
    )
    for (let k = 0; k < bays; k++) {
      const tone = run.tones[k % run.tones.length]
      const a = (long ? z0 : x0) + (span * k) / bays,
        len = span / bays
      const mid = a + len / 2
      const hh = eaves - plinthH
      if (long) box(g, tone, (x0 + x1) / 2, y + plinthH + hh / 2, mid, x1 - x0, hh, len)
      else box(g, tone, mid, y + plinthH + hh / 2, (z0 + z1) / 2, len, hh, z1 - z0)
    }
    gable(g, run, y, run.tones[0])
    for (const face of ['e', 'w', 'n', 's'] as const) {
      const d = face === 'e' || face === 'w' ? z1 - z0 : x1 - x0
      if (run.fronts.includes(face)) front(g, run, face, y, bayCount(d), seed)
      else if (face === 'e' || face === 'w') plain(g, run, face, y, 0.8, d - 0.8, seed, false)
    }
    // End walls where the neighbouring run steps back.
    for (const [face, other] of [
      ['n', b.runs[ri - 1]],
      ['s', b.runs[ri + 1]],
    ] as const) {
      const free: [number, number][] = []
      if (!other) free.push([x0, x1])
      else {
        if (other.x0 > x0) free.push([x0, Math.min(other.x0, x1)])
        if (other.x1 < x1) free.push([Math.max(other.x1, x0), x1])
      }
      for (const [a, c] of free) {
        if (c - a < 0.4) continue
        if (face === 'n') plain(g, run, face, y, x1 - c, x1 - a, seed, true)
        else plain(g, run, face, y, a - x0, c - x0, seed, true)
      }
    }
    // Lawn with brick tracks to each garage and a paved path from the steps to the footway.
    if (run.fronts.includes('e') && run.lawn !== false && x1 < footway) {
      const len = footway - x1
      box(g, lawn, x1 + len / 2, y + 0.03, (z0 + z1) / 2, len, 0.06, z1 - z0)
      const n = bayCount(z1 - z0),
        W = (z1 - z0) / n
      for (let i = 0; i < n; i++) {
        const cz = z1 - (i + 0.5) * W
        for (const s of [-1, 1]) {
          const lane = cz + s * (W / 2 - 2.0)
          for (const o of [-0.9, 0.9]) box(g, brick, x1 + len / 2, y + 0.05, lane + o, len, 0.04, 0.5)
          const shrub = group(g, [x1 + 2.4, cz + s * 2.7], 0, y)
          oval(shrub, 0x3a5e2c, 0, 0.8, 0, 1, 0.82, 1)
          oval(shrub, 0x4a6e34, 0.3, 1.2, 0.2, 0.7, 0.6, 0.7)
        }
        box(g, redPaver, x1 + 3.9 + (len - 3.9) / 2, y + 0.05, cz, len - 3.9, 0.04, 1.7)
        box(g, 0x9a968c, x1 + 3.9 + (len - 3.9) / 2, y + 0.07, cz, len - 3.9, 0.03, 0.5)
      }
    }
  })
  b.site?.(g, y)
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

function bigTree(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x4f4136, 0, 1.9, 0, 0.26, 3.8)
  for (const [x, y, z, r, c] of [
    [0, 6.2, 0, 3.4, 0x3f6430],
    [1.8, 5.2, 0.6, 2.4, 0x35582a],
    [-1.7, 5.4, -0.8, 2.5, 0x45692f],
    [0.2, 8.2, 0.2, 2.2, 0x3a5e2d],
  ] as const)
    oval(tree, c, x * 0.8, y * 0.8, z * 0.8, r * 0.8, r * 0.68, r * 0.8)
  block(p, 0.7)
}

// The substation across the road: a small yellow plastered cube with a brown door.
function substation(g: T.Group, b: Building) {
  const y = land(b.p[0])
  surface(g, b.p, 0xe3cf90, y, 3.1)
  surface(g, b.p, 0x4a4540, y + 3.1, 0.25)
  const xs = b.p.map((q) => q[0]),
    zs = b.p.map((q) => q[1])
  const door = group(g, [Math.min(...xs), (Math.min(...zs) + Math.max(...zs)) / 2], -Math.PI / 2, y)
  box(door, 0x5a3426, 0, 1.1, 0.1, 1.3, 2.2, 0.7)
}

export function wysockiegoBuilding(g: T.Group, b: Building) {
  const spec = wysockiego.find((x) => x.id === b.id)
  if (spec) dress(g, spec)
  else if (b.id === 1575528721) substation(g, b)
  else return false
  return true
}

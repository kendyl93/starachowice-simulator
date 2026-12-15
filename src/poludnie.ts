import * as T from 'three'
import { beam, box, cream, dark, group, mesh, oval, rod, sign, surface } from './art'
import { parkCar } from './car'
import { lelewelaStreet, localBuilding } from './lelewela'
import { miodowaBuilding, miodowaStreet } from './miodowa'
import { prop } from './props'
import { carKinds } from './traffic'
import {
  angle,
  block,
  distance,
  inside,
  land,
  map,
  nearPath,
  offset,
  seats,
  solid,
  type Building,
  type Path,
  type Point,
} from './geo'

const glass = [0x46565e, 0x748084, 0x344452, 0x968a72, 0x657680]
const plaster = [0xe0d9bc, 0xeadabb, 0xd8d4c4, 0xe6d6bc, 0xe4decd]
const colour = [0xbf7d55, 0x8da395, 0xd3a044, 0x99acb8, 0xb9725e, 0x73928b]

// Work in wall-local metres. Normalize winding so positive Z always faces out,
// including on the recessed sides of the long, stepped housing blocks.
function walls(path: Path) {
  const area = path.slice(1).reduce((sum, [x, z], i) => sum + path[i][0] * z - path[i][1] * x, 0)
  const p = area > 0 ? [...path].reverse() : path
  return p.slice(1).map((b, i) => {
    const a = p[i]
    return { a, b, d: distance(a, b), yaw: -Math.atan2(b[1] - a[1], b[0] - a[0]) }
  })
}

function flats(g: T.Group, b: Building) {
  const y = land(b.p[0]),
    levels = b.levels ?? 5,
    h = levels * 2.93 + 0.81
  const accent = colour[b.id % colour.length]
  surface(g, b.p, plaster[b.id % plaster.length], y - 0.4, h + 0.4)
  surface(g, b.p, 0x686763, y + h, 0.29)
  const edges = walls(b.p).sort((a, b) => b.d - a.d)
  for (const [i, { a, d, yaw }] of edges.entries()) {
    if (d < 2.25) continue
    const face = group(g, a, yaw, y)
    box(face, 0x958b7d, d / 2, 0.42, 0.03, d, 0.84, 0.07)
    box(face, 0xf4eddc, d / 2, h - 0.24, 0.045, d, 0.33, 0.17)
    const bays = Math.max(1, Math.floor(d / 3.05)),
      span = d / bays
    const entrance = d > 11 && i % 2 === 0
    const blank = d > 9 && d < 14 && bays === 3 && edges[0].d > 22
    if (blank) box(face, accent, d * 0.5, h * 0.51, 0.06, d * 0.57, h - 0.84, 0.15)
    for (let j = 0; j < bays; j++) {
      const x = (j + 0.5) * span
      const stair = entrance && j % 6 === 1
      const balcony = !blank && !stair && d > 7 && (j + i) % 3 === 0
      if (blank && j !== 1) continue
      if (stair || balcony) box(face, accent, x, h * 0.5, 0.055, Math.min(3.1, span), h - 0.5, 0.113)
      for (let floor = 0; floor < levels; floor++) {
        const mid = 2.43 + floor * 2.93
        const width = stair ? 0.93 : Math.min(1.83, span - 0.61)
        if (stair && floor === 0) {
          box(face, 0x464749, x, 1.39, 0.2, 1.71, 2.8, 0.3)
          box(face, 0x95adb0, x, 1.72, 0.36, 1.43, 1.72, 0.04)
          box(face, cream, x, 1.4, 0.4, 0.084, 2.8, 0.058)
          box(face, 0x585c59, x, 2.91, 0.7, 2.6, 0.17, 1.58)
          box(face, 0x888781, x, 0.1, 0.61, 2, 0.2, 1.2)
          continue
        }
        const row = stair ? mid - 1 : mid
        const tint = glass[(b.id + j * 7 + floor * 3) % glass.length]
        box(face, 0xefece2, x, row, 0.121, width + 0.17, 1.64, 0.087)
        box(face, tint, x, row, 0.172, width, 1.48, 0.038)
        box(face, 0xe4e2d3, x + 0.13, row, 0.207, 0.066, 1.51, 0.041)
        box(face, 0xc3beb1, x, row - 0.836, 0.179, width + 0.24, 0.074, 0.234)
        if (balcony) {
          box(face, 0xc8c2b6, x, mid - 1.39, 0.59, 2.64, 0.174, 1.29)
          box(face, floor % 4 === 2 ? 0xd1d0c1 : 0xf2eee0, x, mid - 0.88, 1.202, 2.59, 0.848, 0.082)
          box(face, 0x414647, x, mid - 0.381, 1.213, 2.63, 0.064, 0.074)
          for (const s of [-1, 1]) box(face, 0xc4bba8, x + s * 1.26, mid - 0.83, 0.68, 0.07, 0.947, 1.08)
          if ((floor + j + b.id) % 5 === 1) {
            box(face, 0x934932, x, mid - 0.454, 1.34, 0.94, 0.21, 0.24)
            box(face, 0x46682e, x, mid - 0.31, 1.34, 0.91, 0.19, 0.21)
          }
        }
      }
    }
    if (b.number && (i < 2 || blank) && d > 6) {
      const plaque = group(face, [blank ? d / 2 : d - 1.55, 0])
      const height = blank ? h - 2.3 : 3.52
      box(plaque, 0xe0e3dc, 0, height, 0.292, 2.27, 1.58, 0.132)
      sign(plaque, b.number, '#164278', '#fffae6', 2.18, 1.01, height + 0.23, 0.365)
      sign(
        plaque,
        b.street?.split(' ').at(-1) ?? 'Południe',
        '#164278',
        '#fffae6',
        2.18,
        0.457,
        height - 0.509,
        0.365,
      )
    }
  }
}

function church(g: T.Group, p: Path) {
  const y = land(p[0]),
    ivory = 0xece2ce,
    roof = 0x613b30
  const site = group(g, [950, -906], Math.PI - 0.326, y)
  surface(g, p, 0xb4a084, y, 0.39)
  rod(site, ivory, 0, 6.37, 0, 16.74, 12.74)
  // Low shingled dome with a copper lantern, and the two curved white
  // wings framing the entrance towards the steps off Jana Pawła II.
  for (let i = 0; i < 9; i++) {
    const r = 17.1 - i * 1.85
    mesh(site, new T.CylinderGeometry(r - 1.8, r, 0.67, 40), roof, 0, 12.79 + i * 0.57, 0)
  }
  mesh(site, new T.ConeGeometry(2.23, 2, 18), 0x846146, 0, 18.35, 0)
  box(site, 0x4a4240, 0, 20, 0, 0.156, 3.8, 0.156)
  box(site, 0x4a4240, 0, 20.6, 0, 1.93, 0.18, 0.16)
  for (let i = 0; i < 26; i++) {
    const a = (i * Math.PI) / 13
    const bay = group(site, [0, 0], a)
    if (i > 2 && i < 24) {
      box(bay, 0x473e35, 0, 7.55, 16.65, 0.68, 5.65, 0.31)
      box(bay, 0xad926a, 0, 7.55, 16.835, 0.108, 5.57, 0.083)
    }
    if (i === 5 || i === 10 || i === 16 || i === 21) {
      rod(bay, ivory, 0, 2.65, 16, 5.58, 5.3)
      mesh(bay, new T.ConeGeometry(5.96, 3.6, 24), roof, 0, 7, 16)
    }
  }
  // The front roof folds down towards the porch between the white fins.
  for (let i = 0; i < 30; i++) {
    const t = i / 29
    box(site, i % 2 ? roof : 0x6e4335, 0, 13.55 - 7.9 * t, 15.13 + 5.33 * t, 18.4 - 6.2 * t, 0.34, 0.478)
  }
  box(site, ivory, 0, 2.5, 18.28, 12.4, 5, 5.27)
  for (const s of [-1, 1]) {
    const wing = group(site, [s * 7.51, 16.2], -s * 0.41)
    box(wing, ivory, 0, 5.55, 0, 1.23, 11.1, 8.4)
    box(wing, roof, 0, 11.25, 0, 1.41, 0.37, 8.74)
    box(site, ivory, s * 5.97, 2.68, 20.6, 1, 5.34, 2)
    box(site, 0x3c2c25, s * 1.04, 2, 21.02, 2.04, 4, 0.45)
    box(site, 0xb99556, s * 0.21, 1.8, 21.261, 0.083, 0.67, 0.057)
    box(site, 0x312820, s * 3.78, 2.32, 20.98, 0.79, 2.68, 0.24)
    box(site, 0xdec391, s * 3.78, 2.32, 21.11, 0.072, 2.68, 0.034)
  }
  for (let i = 0; i < 3; i++) box(site, 0xaba294, 0, 0.065 + i * 0.131, 22.3 - i * 0.59, 12, 0.13, 2.6)
  box(site, ivory, 0, 5.18, 20.5, 13.1, 0.69, 4.68)
  box(site, roof, 0, 5.65, 20.5, 13.3, 0.27, 4.75)
  const bell = group(site, [17.5, 12], -0.1)
  box(bell, 0x5b4a40, 0, 10.5, 0, 5.4, 21, 6)
  for (const s of [-1, 1]) {
    const height = s === 1 ? 21 : 23.4
    box(bell, ivory, s * 2.7, height / 2, 0, 1.14, height, 7.15)
    rod(bell, ivory, s * 2.7, height, 0, 3.55, 1.14).rotation.z = Math.PI / 2
  }
  for (let i = 0; i < 26; i++) box(bell, 0x85817a, 0, 7 + 0.53 * i, 3.1, 4.41, 0.22, 0.52)
  box(bell, roof, 0, 22, 0, 6, 0.54, 7).rotation.z = -0.32
}

// WAMED clinic, 1 Jana Pawła II: a two-storey cream block with a pitched slate
// roof set back behind a low, rounded glass storefront bay (reception/pharmacy)
// that wraps the street-facing corner.
function wamed(g: T.Group, b: Building) {
  const y = land(b.p[0]),
    wall = 0xe6ddc7,
    trim = 0x8d8370,
    roof = 0x4b4846,
    glass = 0x3b4650,
    h = 6.35,
    bayH = 3.5
  surface(g, b.p, wall, y - 0.3, h + 0.3)
  const edges = walls(b.p)
  for (const { a, d, yaw } of edges) {
    if (d < 1) continue
    const curved = d < 3
    const f = group(g, a, yaw, y)
    const height = curved ? bayH : h
    box(f, trim, d / 2, height - 0.26, 0.06, d, 0.52, 0.14)
    box(f, 0xcfc6ad, d / 2, 0.09, 0.1, d, 0.18, 0.13)
    if (curved) {
      box(f, glass, d / 2, bayH * 0.46, 0.09, Math.max(0.1, d - 0.08), bayH * 0.82, 0.09)
      continue
    }
    if (d < 2.2) continue
    const bays = Math.max(1, Math.round(d / 2.7)),
      span = d / bays
    for (let j = 0; j < bays; j++) {
      const x = (j + 0.5) * span,
        wnd = Math.min(1.5, span - 0.6)
      for (const row of [2.15, 4.8]) {
        box(f, 0xefece2, x, row, 0.1, wnd + 0.17, 1.42, 0.08)
        box(f, glass, x, row, 0.145, wnd, 1.26, 0.04)
      }
    }
  }
  // Bbox-aligned hip roof over the tall block, cantilevered forward so its
  // eave overhangs the glass bay below (matches the Street View massing).
  const { a: la, b: lb } = edges.reduce((p, e) => (e.d > p.d ? e : p))
  const yaw = angle(la, lb)
  const local = b.p.map(([x, z]) => [
    x * Math.cos(yaw) - z * Math.sin(yaw),
    x * Math.sin(yaw) + z * Math.cos(yaw),
  ])
  const xs = local.map((p) => p[0]),
    zs = local.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs),
    dd = Math.max(...zs) - Math.min(...zs)
  const center = offset([0, 0], yaw, Math.min(...xs) + w / 2, -Math.min(...zs) - dd / 2)
  const site = group(g, center, yaw, y + h)
  for (const s of [-1, 1])
    box(site, roof, s * w * 0.24, w * 0.118, 0, w * 0.56 + 0.3, 0.22, dd * 0.86).rotation.z = -s * 0.46
  rod(site, 0x8d6e5a, w * 0.1, w * 0.236 + 1.1, dd * 0.1, 0.33, 2.2)
  rod(site, 0x8d6e5a, -w * 0.15, w * 0.236 + 1.3, -dd * 0.15, 0.33, 2.6)
  // Entrance steps and an "H" sign at the bay, plus the clinic/optician signage.
  const entrance = edges.find((e) => e.d > 3 && e.d < 8)
  if (entrance) {
    const step = group(g, entrance.a, entrance.yaw, y)
    for (let i = 0; i < 3; i++)
      box(step, 0xb3ac9c, entrance.d / 2, 0.1 + i * 0.16, 0.3 + i * 0.32, entrance.d * 0.7, 0.16, 0.34)
    const plate = group(step, [entrance.d / 2, -0.95])
    oval(plate, 0xb23126, 0, 1.3, 0, 0.5, 0.5, 0.12)
    sign(plate, 'H', '#b23126', '#ffffff', 0.62, 0.62, 1.3, 0.13)
  }
  const bayEdges = edges.filter((e) => e.d > 0.8 && e.d < 2)
  const bayEdge = bayEdges[bayEdges.length >> 1]
  if (bayEdge) {
    const label = group(g, bayEdge.a, bayEdge.yaw, y)
    sign(label, 'WAMED', '#1b4332', '#f2efe3', 3.6, 0.95, bayH + 0.75, 0.16)
    sign(label, 'SALON OPTYCZNY', '#17304a', '#e9e4d4', 3.2, 0.6, bayH - 0.1, 0.16)
  }
}

// Wanacja housing co-op HQ near the Żytnia end — the map's administrative
// anchor building. A squarish three-storey cream block with one chamfered
// corner, a flared tile roof, and the co-op's own sign band on the gable end.
function wanacja(g: T.Group, b: Building) {
  const y = land(b.p[0]),
    wall = 0xd9cdb0,
    trim = 0x7a6a52,
    roof = 0x7a3b2e,
    h = 9.3
  surface(g, b.p, wall, y - 0.3, h + 0.3)
  surface(g, b.p, 0x5c5248, y + h, 0.3)
  const edges = walls(b.p).sort((a, b) => b.d - a.d)
  for (const [i, { a, d, yaw }] of edges.entries()) {
    const f = group(g, a, yaw, y)
    box(f, trim, d / 2, h - 0.3, 0.05, d, 0.5, 0.12)
    box(f, 0xcabd9d, d / 2, 0.08, 0.09, d, 0.16, 0.12)
    const bays = Math.max(1, Math.round(d / 3.1)),
      span = d / bays
    for (let j = 0; j < bays; j++) {
      const x = (j + 0.5) * span,
        wnd = Math.min(1.4, span - 0.7)
      if (wnd < 0.6) continue
      for (let floor = 0; floor < 3; floor++) {
        const row = 2.15 + floor * 2.95
        box(f, 0xf0ead9, x, row, 0.1, wnd + 0.16, 1.55, 0.08)
        box(f, 0x37444c, x, row, 0.145, wnd, 1.4, 0.04)
      }
    }
    if (i === 3) {
      const label = group(f, [d / 2, 0])
      sign(
        label,
        'SPÓŁDZIELNIA MIESZKANIOWA',
        '#4a2f22',
        '#eee3c8',
        Math.min(d - 0.5, 7.5),
        0.55,
        h - 0.6,
        0.15,
      )
      sign(label, 'WANACJA', '#4a2f22', '#eee3c8', 4, 1, h - 1.5, 0.15)
      box(f, 0xdedad0, d / 2 - 1.6, 1.9, 0.12, 2.3, 2.1, 0.09)
      box(f, 0x37444c, d / 2 - 1.6, 1.8, 0.16, 2, 1.7, 0.05)
      sign(group(f, [d / 2 - 1.6, 0]), 'ORTO STUDIO', '#17304a', '#e9e4d4', 1.8, 0.4, 0.95, 0.19)
    }
  }
  const { a: la, b: lb } = edges[0]
  const yaw = angle(la, lb)
  const local = b.p.map(([x, z]) => [
    x * Math.cos(yaw) - z * Math.sin(yaw),
    x * Math.sin(yaw) + z * Math.cos(yaw),
  ])
  const xs = local.map((p) => p[0]),
    zs = local.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs),
    dd = Math.max(...zs) - Math.min(...zs)
  const center = offset([0, 0], yaw, Math.min(...xs) + w / 2, -Math.min(...zs) - dd / 2)
  const site = group(g, center, yaw, y + h)
  for (const s of [-1, 1])
    box(site, roof, s * w * 0.25, w * 0.11, 0, w * 0.55 + 0.3, 0.22, dd * 0.9).rotation.z = -s * 0.5
  rod(site, 0x6b5a48, -w * 0.1, w * 0.22 + 1.2, dd * 0.2, 0.3, 2.4)
}

function services(g: T.Group, b: Building) {
  const y = land(b.p[0]),
    school = b.kind === 'school'
  const h = school ? 10 : 4.53
  surface(g, b.p, school ? 0xe5d3a8 : 0xd1c9b8, y - 0.34, h + 0.34)
  surface(g, b.p, 0x636466, y + h, 0.38)
  const edges = walls(b.p).sort((a, b) => b.d - a.d)
  for (const [index, { a, d, yaw }] of edges.entries()) {
    if (d < 3.4) continue
    const f = group(g, a, yaw, y)
    const trim = school ? 0x975634 : b.id === 261499557 ? 0xa83124 : 0x474e4c
    box(f, trim, d / 2, h - 0.38, 0.07, d, 0.61, 0.18)
    for (let row = 0; row < (school ? 3 : 1); row++)
      for (let x = 1.55; x < d - 0.9; x += 2.55) {
        box(f, 0x485c66, x, 1.83 + row * 3.03, 0.09, 2.27, school ? 1.82 : 2.8, 0.168)
        box(f, cream, x, 1.83 + row * 3.03, 0.2, 0.074, school ? 1.82 : 2.8, 0.1)
      }
    if (index < 3 && b.name && d > 10) {
      const label = group(f, [d / 2, 0])
      sign(
        label,
        b.name,
        school ? '#85352d' : '#bc3025',
        '#fff0b3',
        Math.min(d - 1, school ? 14 : 8),
        1.2,
        school ? h - 1 : 3.67,
        0.32,
      )
    }
  }
}

export function estateBuilding(g: T.Group, b: Building) {
  if (localBuilding(g, b)) return true
  if (miodowaBuilding(g, b)) return true
  if (b.id === 233566339) wamed(g, b)
  else if (b.id === 268627715) wanacja(g, b)
  else if (b.kind === 'apartments') flats(g, b)
  else if (b.id === 254628443) church(g, b.p)
  else if (['school', 'retail', 'commercial', 'kindergarten'].includes(b.kind) || b.id === 213245897)
    services(g, b)
  else return false
  return true
}

// Estate hatchback; car.ts instances the parked ones and lets the player drive them.
function estateCar(t: T.Object3D, c: number) {
  box(t, c, 0, 0.626, 0, 1.78, 0.649, 4.26)
  box(t, 0x384656, 0, 1.177, 0.166, 1.57, 0.481, 2)
  box(t, 0x495761, 0, 1.17, -1.062, 1.56, 0.74, 0.057).rotation.x = 0.855
  box(t, 0x30404b, 0, 1.17, 1.274, 1.56, 0.576, 0.068).rotation.x = -0.477
  box(t, c, 0, 1.452, 0.176, 1.608, 0.091, 2.092)
  box(t, 0x18191b, 0, 0.761, -2.136, 0.69, 0.174, 0.036)
  for (const h of [0.71, 0.77, 0.83]) box(t, 0xa7a098, 0, h, -2.159, 0.651, 0.012, 0.014)
  for (const s of [-1, 1]) {
    box(t, c, 0.79 * s, 1.2, 0.14, 0.064, 0.52, 0.104)
    box(t, c, 0.765 * s, 1.175, -1.064, 0.093, 0.767, 0.073).rotation.x = 0.855
    box(t, c, 0.767 * s, 1.18, 1.278, 0.095, 0.581, 0.084).rotation.x = -0.477
    box(t, c, 0.896 * s, 1.091, -0.878, 0.245, 0.114, 0.174)
    box(t, 0x202121, 0.886 * s, 0.433, 0, 0.036, 0.113, 3.47)
    for (const z of [-0.27, 0.84]) box(t, dark, 0.892 * s, 0.876, z, 0.036, 0.041, 0.19)
    box(t, 0x222427, 0, 0.473, s * 2.13, 1.793, 0.166, 0.101)
    box(t, cream, 0, 0.585, s * 2.156, 0.531, 0.121, 0.038)
    box(t, 0x1f4693, -0.23, 0.585, s * 2.18, 0.055, 0.121, 0.012)
    for (let k = 0; k < 7; k++) box(t, dark, k * 0.059 - 0.17, 0.585, s * 2.182, 0.029, 0.062, 0.012)
    for (const j of [-1, 1]) {
      box(t, s === 1 ? 0xad251b : cream, j * 0.6, 0.811, s * 2.129, 0.452, 0.19, 0.043)
      rod(t, 0x242424, j * 0.847, 0.342, s * 1.37, 0.352, 0.196).rotation.z = Math.PI / 2
      rod(t, 0x90918d, j * 0.951, 0.342, s * 1.37, 0.211, 0.015).rotation.z = Math.PI / 2
      rod(t, 0x383937, j * 0.962, 0.342, s * 1.37, 0.084, 0.019).rotation.z = Math.PI / 2
    }
  }
}
// Cycle through the estate wagon plus every body shape AI traffic and the generic parked rows use.
const kinds = [estateCar, ...carKinds.map((k) => k.model)]
function car(_: T.Group, p: Point, yaw: number, i: number) {
  parkCar(
    p,
    yaw,
    [0x932e29, 0x354555, 0xc5c4b6, 0x3d4e3b, 0x7f888a, 0x253967][i % 6],
    kinds[i % kinds.length],
  )
}

function parking(g: T.Group) {
  for (const path of map.parking) {
    if (path[0][1] > -640 || path[0][0] < 740) continue
    if (path[0][0] > 1179 && path[0][0] < 1370 && path[0][1] > -991 && path[0][1] < -947) continue
    const { a, d, yaw } = walls(path).sort((a, b) => b.d - a.d)[0]
    for (let j = 0; j * 2.81 + 2.8 < d; j++) {
      const p = offset(a, yaw, j * 2.81 + 1.41, 2.47)
      if (!inside(p, path) || solid(p, 1.78)) continue
      if (map.roads.some((r) => nearPath(p, r.p, r.width / 2 + 1.87))) continue
      if (j % 5 !== 2) car(g, p, yaw, j + Math.abs(Math.round(a[0])))
      box(group(g, p, yaw, land(p)), 0xe2dece, 1.4, 0.041, 0, 0.082, 0.011, 4.76)
    }
  }
}

function streets(g: T.Group) {
  const lamps: Point[] = []
  for (const { name, p, kind, width } of map.roads) {
    if (!name || name === 'Joachima Lelewela' || width < 5 || kind === 'service') continue
    const avenue = name.includes('Pawła II') || name === 'Żytnia'
    // Jana Pawła II keeps its avenue treatment all the way to Miodowa.
    const limit = name === 'Aleja Świętego Jana Pawła II' ? -600 : -775
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        len = distance(a, b),
        yaw = angle(a, b)
      if (a[0] < 550 || a[1] > limit || b[1] > limit || len < 1.5) continue
      const lane = group(g, a, yaw, land(a))
      // Street View: rose verge, then the footpath. The real OSM cycleway (map.roads,
      // cycle: true) already runs ~5m out here — don't draw a second paved bike lane over it.
      const janaPawla = name === 'Aleja Świętego Jana Pawła II'
      for (const s of [-1, 1]) {
        box(lane, 0xbbb3a2, s * (width / 2 + 0.08), 0.073, -len / 2, 0.23, 0.14, len + 0.08)
        if (janaPawla) {
          box(lane, 0x6f8f52, s * (width / 2 + 1.5), 0.04, -len / 2, 1.6, 0.07, len + 0.08)
          for (let z = 1; z < len - 1; z += 1.9)
            box(lane, 0xc85a73, s * (width / 2 + 1.1 + (Math.round(z) % 2) * 0.6), 0.075, -z, 0.3, 0.1, 0.32)
          box(lane, 0xa69f92, s * (width / 2 + 7.26), 0.054, -len / 2, 1.92, 0.098, len + 0.08)
        } else box(lane, 0xa69f92, s * (width / 2 + 1.1), 0.054, -len / 2, 1.92, 0.098, len + 0.08)
      }
      if (avenue) for (let z = 2; z < len - 1.5; z += 6) box(lane, 0xeee5c9, 0, 0.053, -z, 0.121, 0.008, 3)
      for (let t = 5; t < len; t += 27) {
        const q = offset(a, yaw, -width / 2 - (janaPawla ? 8.3 : 1.87), t)
        if (solid(q) || lamps.some((l) => distance(l, q) < 17)) continue
        lamps.push(q)
        const pole = group(g, q, yaw, land(q))
        rod(pole, 0x616569, 0, 3.6, 0, 0.082, 7.2)
        beam(pole, 0x616569, [0, 7.1, 0], [1.42, 7.69, 0], 0.067)
        box(pole, 0x515556, 1.73, 7.69, 0, 0.97, 0.164, 0.399)
        box(pole, cream, 1.73, 7.607, 0, 0.82, 0.043, 0.316)
      }
    }
  }
  for (const [x, z] of [
    [1170.4, -1114],
    [1170.6, -1023],
    [1170.7, -998],
    [953, -1169],
  ]) {
    const crossing = group(g, [x, z], x < 1000 ? Math.PI / 2 : 0, 24)
    for (let i = -4; i <= 4; i++) box(crossing, 0xe9dfc7, i * 0.67, 0.057, 0, 0.35, 0.012, 3.14)
  }
  const signpost = group(g, [1167, -1055], 0, 24)
  rod(signpost, dark, 0, 1.57, 0, 0.061, 3.14)
  box(signpost, cream, 0, 2.92, 0, 2.64, 0.67, 0.113)
  sign(signpost, 'ul. Piotra Wysockiego', '#19447a', '#fff9e2', 2.56, 0.582, 2.92, 0.064)
  for (const z of [-1064, -1084, -1115]) {
    const bench = group(g, [1162, z], Math.PI / 2, 24)
    for (const x of [-0.81, 0.81]) box(bench, dark, x, 0.24, 0, 0.114, 0.47, 0.54)
    for (let i = 0; i < 3; i++) box(bench, 0x9a5938, 0, 0.48, i * 0.183 - 0.18, 2.1, 0.091, 0.166)
    for (let j = 0; j < 2; j++) box(bench, 0x9a5938, 0, 0.68 + j * 0.16, -0.251, 2.1, 0.146, 0.091)
    prop('bin', [1163.4, z - 1.2], Math.PI / 2)
    block([1162, z], 0.6, 2.1)
    seats.push({ p: [1162, z], yaw: -Math.PI / 2 })
  }
}

export function streetFurniture(g: T.Group) {
  streets(g)
  parking(g)
  lelewelaStreet(g, car)
  miodowaStreet(g)
  for (const { p, kind } of map.sports) {
    if (p[0][1] > -525 || p.length < 4) continue
    const y = land(p[0])
    surface(g, p, kind === 'playground' ? 0xbe9164 : 0x567861, y + 0.034)
    const { a, d, yaw } = walls(p).sort((a, b) => b.d - a.d)[0]
    const t = group(g, a, yaw, y)
    if (kind === 'playground') {
      for (const s of [-1, 1])
        beam(t, dark, [d * 0.5 + s * 1.84, 0, -3], [d * 0.5 + s * 1.84, 2.55, -3], 0.068)
      box(t, 0xd79125, d * 0.5, 2.5, -3, 4, 0.14, 0.14)
      for (const j of [-0.8, 0.8]) {
        box(t, 0x9e3628, d * 0.5 + j, 0.64, -3, 0.83, 0.108, 0.41)
        for (const s of [-0.34, 0.34]) rod(t, dark, d * 0.5 + j + s, 1.6, -3, 0.019, 1.83)
      }
    } else {
      box(t, cream, d * 0.5, 0.054, -0.34, d - 0.6, 0.02, 0.093)
      box(t, cream, d * 0.5, 0.054, -6, 0.081, 0.02, 11.5)
      for (const s of [1, d - 1]) {
        rod(t, dark, s, 1.68, -6, 0.075, 3.36)
        box(t, cream, s, 3.13, -6, 0.13, 1.14, 1.8)
      }
    }
  }
  for (const stop of map.stops) {
    const p = stop.p
    if (p[1] > -150 || p[0] < 0) continue
    const s = group(g, p, 0, land(p))
    rod(s, dark, 0, 1.5, 0, 0.051, 3)
    box(s, 0x1b4974, 0, 2.73, 0, 0.75, 0.82, 0.064)
    sign(s, 'BUS', '#185292', '#faf5d7', 0.675, 0.58, 2.75, 0.037)
    sign(s, stop.name, '#e7e3d2', '#191818', 2.6, 0.36, 2.06, 0.04)
    prop('bin', offset(p, 0, 1.3, 0.4), 0)
  }
  for (const { p, name } of map.shops) {
    if (p[0] < 900 || p[1] > -600) continue
    const edge = map.structures
      .filter((b) => b.kind === 'retail' && distance(p, b.p[0]) < 100)
      .flatMap((b) => walls(b.p))
      .filter((e) => e.d > 3.5 && nearPath(p, [e.a, e.b], 6))
      .sort(
        (a, b) => distance(a.a, p) + distance(a.b, p) - a.d - (distance(b.a, p) + distance(b.b, p) - b.d),
      )[0]
    if (!edge) continue
    const x = (p[0] - edge.a[0]) * Math.cos(edge.yaw) - (p[1] - edge.a[1]) * Math.sin(edge.yaw)
    const f = group(
      g,
      offset(edge.a, edge.yaw, Math.max(2, Math.min(edge.d - 2, x)), -0.35),
      edge.yaw,
      land(p),
    )
    sign(
      f,
      name,
      name.includes('Apteka') || name === 'Żabka' ? '#137346' : '#22303b',
      '#fff8d2',
      Math.min(edge.d, 4.3),
      0.74,
      3.28,
      0.12,
    )
  }
}

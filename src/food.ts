import * as T from 'three'
import { box, cream, dark, group, mesh, oval, rod, sign, surface } from './art'
import { block, distance, inside, land, map, obstruct, offset, type Path, type Point } from './geo'

// OSM ways 1235839744 (fast food) and 1231918035 (unnamed ice cream).
// Match interior points so a different first vertex doesn't bring back the town roofs.
const bar: Point = [-17, -118]
const ice: Point = [50, -77]
export function isFoodBuilding(path: Path): boolean {
  return inside(bar, path) || inside(ice, path)
}

// Seasonal stalls are approximate, on the grass across Wagnera from the parking steps.
const stalls: Point[] = [
  [-188.5, -96],
  [-184, -109],
]
const stallYaw = -Math.PI / 2 - 0.33
export const foodStops: { name: string; pos: Point }[] = [
  { name: 'Lody i granita', pos: offset(stalls[0], stallYaw, 0, -2.6) },
  { name: 'Zapiekanki', pos: offset(stalls[1], stallYaw, 0, -2.6) },
  { name: 'Beach Bar Lubianka', pos: [-18.5, -110.5] },
  { name: 'Lody i gofry', pos: [46.5, -68] },
]

const oak = 0xb67a48,
  coral = 0xe85553,
  mint = 0x229b99,
  honey = 0xffb839
const parasol = new T.ConeGeometry(1.55, 0.54, 8)
const wafer = new T.ConeGeometry(0.35, 0.8, 10)

function table(g: T.Group, p: Point, yaw: number, color: number) {
  const t = group(g, p, yaw, land(p))
  block(p, 2.1, 1.8, yaw)
  for (const s of [-1, 1]) {
    box(t, oak, 0, 0.46, s * 0.73, 2.1, 0.09, 0.34)
    box(t, dark, s * 0.74, 0.37, 0, 0.1, 0.12, 1.7)
    for (const z of [-0.5, 0.5]) box(t, dark, s * 0.74, 0.3, z, 0.11, 1, 0.11).rotation.x = -z * 0.89
  }
  for (const z of [-0.27, 0, 0.27]) box(t, oak, 0, 0.79, z, 2.1, 0.09, 0.255)
  rod(t, dark, 0, 1.37, 0, 0.036, 2.74)
  mesh(t, parasol, color, 0, 2.5).rotation.y = Math.PI / 8
  rod(t, cream, 0, 2.2, 0, 1.55, 0.09).rotation.y = Math.PI / 8
}

// Local +Z faces the customer. Keep the space beneath the awning walkable.
function counter(g: T.Group, label: string, menu: string, sweet: boolean) {
  const color = sweet ? mint : coral
  box(g, dark, 0, 1.62, 0.04, 4.6, 1.48, 0.12)
  box(g, oak, 0, 1.02, 0.26, 4.9, 0.12, 0.58)
  box(g, cream, 0, 2.91, 0.1, 5.2, 0.81, 0.18)
  sign(g, label, sweet ? '#147b80' : '#942e23', '#fff3d6', 5.08, 0.71, 2.91, 0.2)
  sign(g, menu, '#203146', '#fff3d6', 3.8, 0.34, 1.97, 0.11)
  for (let i = -6; i <= 6; i++) {
    const stripe = i % 2 ? cream : color
    box(g, stripe, i * 0.4, 2.38, 0.62, 0.4, 0.07, 1.32).rotation.x = 0.19
    box(g, stripe, i * 0.4, 2.18, 1.25, 0.4, 0.17, 0.055)
  }
  if (sweet) {
    // Three granita tanks and a soft-serve cone above the roofline.
    box(g, cream, -1.35, 1.2, 0.3, 0.94, 0.24, 0.35)
    for (const [i, c] of [coral, honey, 0x37b5f5].entries()) {
      const x = -1.66 + 0.31 * i
      rod(g, c, x, 1.5, 0.3, 0.141, 0.38)
      rod(g, cream, x, 1.71, 0.3, 0.15, 0.06)
      box(g, dark, x, 1.32, 0.48, 0.055, 0.12, 0.13)
    }
    mesh(g, wafer, honey, 1.97, 3.64, 0.1).rotation.x = Math.PI
    for (let i = 0; i < 4; i++)
      oval(g, i % 2 ? cream : 0xff98ad, 1.97, 4.1 + i * 0.17, 0.1, 0.43 - i * 0.09, 0.21)
  } else {
    for (const [i, c] of [coral, honey, cream].entries()) {
      rod(g, c, 1.4 + i * 0.15, 1.22, 0.34, 0.061, 0.28)
      rod(g, c, 1.4 + i * 0.15, 1.39, 0.34, 0.025, 0.08)
    }
    box(g, dark, -1.4, 1.19, 0.3, 0.82, 0.21, 0.4)
    for (let i = 0; i < 10; i++)
      box(g, honey, -1.74 + i * 0.075, 1.33 + (i % 3) * 0.03, 0.3, 0.055, 0.24, 0.055).rotation.z =
        0.4 - i * 0.08
  }
}

function kiosk(g: T.Group, p: Point, sweet: boolean) {
  const k = group(g, p, stallYaw, land(p))
  block(p, 5.8, 2.8, stallYaw)
  block(offset(p, stallYaw, 0, -1.66), 4.9, 0.54, stallYaw)
  box(k, dark, 0, 0, 0, 5.8, 0.46, 2.8)
  box(k, sweet ? cream : oak, 0, 1.46, 0, 5.8, 2.48, 2.8)
  box(k, sweet ? mint : dark, 0, 2.74, 0, 6.02, 0.16, 3.02)
  for (const s of [-1, 1]) {
    box(k, dark, s * 2.79, 1.45, 1.41, 0.12, 2.5, 0.12)
    for (let j = 0; j < 8; j++)
      box(k, sweet ? mint : dark, s * 2.91, 1.46, j * 0.36 - 1.26, 0.04, 2.44, 0.065)
  }
  const front = group(k, [0, 1.4])
  if (sweet) counter(front, 'LODY WŁOSKIE', 'GRANITA   •   KAWA', true)
  else counter(front, 'ZAPIEKANKI', 'FRYTKI   •   BURGERY', false)
}

function pavilion(g: T.Group, path: Path, sweet: boolean) {
  const [left, right]: Point[] = sweet
    ? [
        [36.1, -74.4],
        [58.5, -66.5],
      ]
    : [
        [-22.8, -114.4],
        [-12.8, -111.6],
      ]
  const center: Point = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2]
  const yaw = -Math.atan2(right[1] - left[1], right[0] - left[0])
  const y = land(center)
  obstruct(path)
  surface(g, path, sweet ? cream : oak, y - 1, 4.38)
  surface(g, path, dark, y + 3.38, 0.2)
  const front = group(g, center, yaw, y)
  block(offset(center, yaw, 0, -0.26), 4.9, 0.58, yaw)
  for (const s of [-1, 1]) {
    for (let x = 3.3; x < distance(left, right) / 2 - 0.65; x += 1.5) {
      box(front, dark, x * s, 1.63, 0.036, 1.46, 2.78, 0.12)
      box(front, 0x456470, x * s, 1.63, 0.101, 1.3, 2.6, 0.035)
      box(front, cream, x * s, 2.42, 0.13, 1.35, 0.07, 0.04)
    }
  }
  if (sweet) counter(front, 'LODY  •  GOFRY', 'DESERY   •   GRANITA   •   KAWA', true)
  else counter(front, 'BEACH BAR LUBIANKA', 'ZAPIEKANKI   •   FRYTKI   •   NAPOJE', false)
}

export function food(g: T.Group) {
  stalls.forEach((p, i) => kiosk(g, p, i === 0))
  for (const p of [
    [-186.3, -102.5],
    [-181.8, -101],
  ] as Point[])
    table(g, p, -0.33, honey)
  for (const path of map.buildings) {
    if (!isFoodBuilding(path)) continue
    const sweet = inside(ice, path)
    pavilion(g, path, sweet)
    if (sweet) {
      for (const x of [-8, -4, 4, 8]) table(g, offset([47.3, -70.45], -0.34, x, -5), -0.34, mint)
    } else {
      // OSM 1235839745: seasonal garden between the two paths in the food court.
      for (const x of [-3.5, 0, 3.5])
        for (const z of [-2, 2]) table(g, offset([-21, -102], -0.33, x, z), -0.33, coral)
    }
  }
}

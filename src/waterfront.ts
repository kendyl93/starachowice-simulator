import * as T from 'three'
import { beam, box, cream, group, mesh, oval, pick, rod, sign, surface } from './art'
import {
  angle,
  block,
  distance,
  land,
  lowerY,
  map,
  obstruct,
  offset,
  stairs,
  stairLength,
  stairYaw,
  upperY,
  type Path,
  type Point,
} from './geo'
import { grain } from './environment'

const steel = 0x313638,
  oak = 0x986441,
  concrete = 0xd4c8b5

function rail(g: T.Group, a: Point, b: Point, y: number) {
  const d = distance(a, b),
    side = group(g, a, angle(a, b), y)
  for (let i = 0; i <= Math.ceil(d / 1.9); i++) {
    const z = (-d * i) / Math.ceil(d / 1.9)
    box(side, steel, 0, 0.51, z, 0.057, 1.045, 0.057)
    box(side, steel, 0, 0.033, z, 0.135, 0.065, 0.135)
    if (i % 3 === 1) rod(side, steel, 0, -y / 2 - 0.42, z, 0.128, y + 1)
  }
  for (let i = 0; i < 6; i++) box(side, steel, 0, 0.145 + i * 0.156, -d / 2, 0.016, 0.016, d)
  box(side, steel, 0, 1, -d / 2, 0.07, 0.059, d)
  box(side, 0xaa7853, 0, 1.055, -d / 2, 0.098, 0.051, d)
}

function port(g: T.Group) {
  const wood = grain('#c79670', 0.34, true)
  wood.map!.rotation = -Math.atan(0.337)
  function deck(p: Path, y: number) {
    surface(g, p, 0x754b34, y - 0.254, 0.243)
    const top = surface(g, p, oak, y)
    top.material = wood
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        d = distance(a, b)
      const edge = group(g, a, angle(a, b), y)
      box(edge, oak, 0, -0.106, -d / 2, 0.096, 0.21, d + 0.011)
      for (let j = 1; j < d; j += 4.5) rod(edge, steel, 0, -y / 2 - 0.32, -j, 0.142, y + 0.49)
    }
  }
  deck(map.lower, lowerY)
  deck(map.upper, upperY)
  for (const [i, t] of [
    [7, 0.53],
    [12, 0.65],
    [1, 0.42],
  ]) {
    const a = map.upper[i],
      b = map.upper[i + 1]
    const yaw = angle(a, b)
    const life = group(g, offset(a, yaw, 0.137, distance(a, b) * t), yaw + Math.PI / 2, upperY + 0.68)
    mesh(life, new T.TorusGeometry(0.325, 0.086, 10, 36), 0xea4615)
    for (let j = 0; j < 4; j++) {
      const stripe = mesh(life, new T.TorusGeometry(0.325, 0.09, 10, 6, 0.324), cream)
      stripe.rotation.z = (j * Math.PI) / 2 + 0.62
    }
  }
  for (let i = 2; i < map.upper.length; i++) {
    const a = map.upper[i - 1],
      b = map.upper[i]
    if (i === 5) rail(g, a, [-188, -0.9], upperY)
    else if (i !== 6) rail(g, a, b, upperY)
  }
  const flight = group(g, stairs, stairYaw)
  for (let i = 0; i < 24; i++) {
    const h = upperY - ((i + 0.5) * (upperY - lowerY)) / 24
    box(
      flight,
      i % 2 ? oak : 0xb8845c,
      0,
      h - 0.131,
      (-(i + 0.5) * stairLength) / 24,
      3.84,
      0.25,
      stairLength / 24 + 0.01,
    )
  }
  for (const s of [-1, 1]) {
    const x = s * 1.94
    for (let j = 0; j < 27; j++) {
      const h = upperY - ((upperY - lowerY) * j) / 26 - lowerY + 1
      box(flight, oak, x, lowerY + h / 2, (-j * stairLength) / 26, 0.132, h, stairLength / 26 - 0.006)
    }
    beam(flight, steel, [x, upperY + 1, 0], [x, lowerY + 1, -stairLength], 0.047)
  }
  // The sculptural timber screen, flagstaff and boat-shaped lower landing.
  const wall = group(g, [-180, 0.46], angle([-180, 0.46], [-175, 2.2]), lowerY)
  for (let i = 0; i < 38; i++)
    box(wall, pick([0x96603e, oak, 0xae744a]), 0, 2.59, -i * 0.138, 0.155, 5.18, 0.13)
  const pole = group(g, [-177.9, 2.19], 0, upperY)
  rod(pole, 0xcacbba, 0, 3.8, 0, 0.053, 7.6)
  beam(pole, steel, [0, 6.64, -1.2], [0, 6.64, 1.2], 0.04)
  for (const s of [-1, 1]) beam(pole, steel, [0, 7.54, 0], [0, 6.64, s * 1.2], 0.011)
  for (let i = 0; i < 16; i++) {
    for (const j of [0, 1])
      box(
        pole,
        j ? 0xb21924 : 0xfff7e5,
        Math.sin(i * 0.54) * 0.16,
        7.17 - j * 0.52 - i * 0.006,
        i * 0.117,
        0.045,
        0.524,
        0.137,
      )
  }
  for (const [x, z] of [
    [-172, 12.9],
    [-164, 12],
    [-157, 11.2],
    [-195, -4.13],
    [-201, -6.9],
  ]) {
    rod(g, steel, x, lowerY + 0.17, z, 0.125, 0.34)
    rod(g, steel, x, lowerY + 0.35, z, 0.163, 0.063)
  }
  for (const path of map.piers) {
    if (path.length > 2) deck(path, lowerY)
    else {
      const [a, b] = path
      const yaw = angle(a, b),
        d = distance(a, b)
      deck(
        [
          offset(a, yaw, -1, 0),
          offset(a, yaw, 1, 0),
          offset(a, yaw, 1, d),
          offset(a, yaw, -1, d),
          offset(a, yaw, -1, 0),
        ],
        lowerY,
      )
    }
  }
  for (const path of map.bridges) {
    const [a, b] = path
    const d = distance(a, b),
      yaw = angle(a, b)
    box(group(g, a, yaw), 0x887b68, 0, lowerY - 0.15, -d / 2, 4.12, 0.3, d + 0.35)
    for (const s of [-2, 2]) rail(g, offset(a, yaw, s, 0), offset(b, yaw, s, 0), lowerY)
  }
}

function pavilion(g: T.Group, path: Path, restaurant: boolean) {
  obstruct(path)
  const a = path[3],
    b = path[4]
  const h = restaurant ? 4.03 : 3.27
  surface(g, path, concrete, 0, h)
  surface(g, path, 0x7a8042, h, 0.12)
  const left = restaurant ? a : path[2],
    right = restaurant ? b : path[3]
  const facade = group(g, left, -Math.atan2(right[1] - left[1], right[0] - left[0]))
  const d = distance(left, right)
  box(facade, 0x343637, d / 2, 1.44, 0.044, d - 1, 2.84, 0.1)
  for (let i = 1; i < d - 1; i += 1.4) {
    box(facade, 0x526367, i, 1.43, 0.1, 1.28, 2.67, 0.069)
    box(facade, steel, i, 2.29, 0.18, 1.41, 0.055, 0.062)
  }
  box(facade, concrete, d / 2, h - 0.36, 0.45, d + 0.28, 1.03, 1.14)
  for (const x of [0.18, d - 0.18]) box(facade, concrete, x, 1.7, 0.47, 0.38, 3.4, 1.16)
  sign(
    group(facade, [d / 2, 0]),
    restaurant ? 'P R O M E N A D A   R 3' : 'W O P R     /     W C',
    '#d4c8b5',
    '#212c2e',
    8.7,
    0.78,
    h - 0.41,
    1.028,
  )
  if (restaurant)
    for (const x of [3, 8.3, 13.6, 18.9, 24]) {
      rod(facade, steel, x, 1.3, 3.9, 0.04, 2.6)
      box(facade, cream, x, 2.6, 3.9, 4.53, 0.122, 3.94)
      rod(facade, 0x745643, x, 0.73, 3.9, 0.941, 0.082)
      for (const dx of [-1, 1]) box(facade, steel, x + dx, 0.23, 3.9, 0.445, 0.46, 0.61)
    }
}

function amphitheatre(g: T.Group) {
  const stage = group(g, [-155, -31], -0.335)
  for (let i = 0; i < 8; i++) {
    const d = i * 3.25
    const p = offset([-155, -31], -0.335, 0, d)
    const row = group(g, p, -0.335, land(p))
    for (const x of [-11.6, 0, 11.6]) {
      box(row, concrete, x, 0.22, 0, 9.36, 0.453, 1.1)
      box(row, 0x8a8547, x, 0.456, -0.21, 9.36, 0.049, 0.83)
    }
  }
  for (const x of [-6, 6]) box(stage, concrete, x, 2.95, 0, 0.66, 5.94, 2.29)
  box(stage, concrete, 0, 5.71, 0, 12.64, 0.68, 2.29)
  box(stage, 0xcab89c, 0, 0.183, 0.22, 14, 0.36, 4.65)
  for (const x of [-11, 11])
    for (let i = 0; i < 9; i++) box(stage, 0x989387, x, 0.211 * i, -i * 0.47, 2, 0.23, 0.51)
}

export function waterfront(g: T.Group) {
  port(g)
  for (const p of map.buildings) {
    const x = p[0][0],
      z = p[0][1]
    if (x < -160 && x > -199 && z > -70 && z < -42) pavilion(g, p, true)
    if (x < -100 && x > -125 && z > -30 && z < -20) pavilion(g, p, false)
  }
  amphitheatre(g)
  for (const [x, z] of [
    [-190, -39],
    [-163, -30],
    [-133, -15],
    [-106, -9],
    [-84, -6],
    [18, 4],
    [57, 32],
  ]) {
    const p: Point = [x, z],
      m = group(g, p, -0.35, land(p))
    rod(m, steel, -2.1, 2.4, 0, 0.068, 4.8)
    box(m, steel, -2.1, 4.74, 0.3, 0.28, 0.116, 0.79)
    for (const s of [-1, 1]) box(m, steel, s, 0.25, 0, 0.084, 0.461, 0.58)
    for (let j = 0; j < 4; j++) box(m, oak, 0, 0.48, j * 0.151 - 0.224, 2.36, 0.067, 0.146)
    block(p, 2.39, 0.64, -0.35)
  }
  for (const x of [-72, -10]) {
    const z = x === -72 ? 22 : 36
    const tower = group(g, [x, z], -0.34)
    for (const s of [-1, 1]) for (const j of [-1, 1]) box(tower, cream, s * 0.79, 1.68, j * 0.68, 0.103, 3.36)
    box(tower, 0xd5c0a1, 0, 2, 0, 2.13, 0.145, 1.96)
    box(tower, 0xb82e22, 0, 3.38, 0, 2.38, 0.178, 2.19)
    sign(tower, 'RATOWNIK', '#ab251d', '#fffae3', 1.75, 0.43, 2.53, 0.72)
  }
  for (let j = 0; j < 26; j++)
    oval(g, j % 2 ? 0xb32620 : cream, -76 + 3.6 * j, 0.02, 56 + j * 0.89, 0.15, 0.16, 0.15)
  for (let j = 0; j < 3; j++) {
    const court = group(g, [57 + j * 15, 48 + j * 5], -0.335)
    for (const s of [-1, 1]) rod(court, cream, 0, 1.23, s * 5, 0.058, 2.46)
    for (let k = 0; k <= 8; k++) box(court, k ? steel : cream, 0, 2.4 - k * 0.105, 0, 0.02, 0.034, 10)
  }
}

export function yacht(scene: T.Scene, p: Point, yaw: number, color: number) {
  const b = group(scene, p, yaw)
  const hull = oval(b, cream, 0, 0.013, 0, 1.43, 0.78, 4.94)
  hull.geometry = new T.SphereGeometry(1, 16, 8)
  oval(b, color, 0, 0.128, 0, 1.47, 0.4, 5.03)
  box(b, 0xe5dec6, 0, 0.69, 0.36, 1.87, 0.42, 3.69)
  for (const s of [-1, 1]) {
    box(b, 0x33414a, 0.947 * s, 0.77, 0.42, 0.034, 0.188, 2.74)
    beam(b, steel, [0, 10, 0], [s * 1.22, 0.41, 1.1], 0.013)
    for (const z of [-2, -0.67, 0.67, 2]) rod(b, cream, 1.31 * s, 0.24, z, 0.132, 0.613)
  }
  rod(b, 0xdad3bd, 0, 5.3, 0, 0.051, 10.56)
  beam(b, steel, [0, 10.5, 0], [0, 0.25, -4.47], 0.017)
  beam(b, steel, [0, 10.5, 0], [0, 0.31, 4.42], 0.012)
  box(b, color, 0, 2.25, 1.82, 0.26, 0.248, 3.69)
  return b
}

import * as T from 'three'
import { box, cream, dark, rod, sign } from './art'

// ZEC Starachowice runs 12 m MAN Lion's City buses: the new electric fleet in white with flush
// black glazing, the older diesels in yellow with a blue skirt. Forward is -z, the doors are on
// the right (+x). Paint parts use colour c.
export const LENGTH = 12,
  WIDTH = 2.55
const glass = 0x161b21,
  blue = 0x1f4ea6
function shell(g: T.Object3D, c: number, skirt: number) {
  box(g, c, 0, 0.78, 0, WIDTH, 0.92, LENGTH)
  box(g, skirt, 0, 0.45, 0, WIDTH + 0.02, 0.26, LENGTH + 0.02)
  box(g, glass, 0, 1.87, 0, WIDTH - 0.02, 1.26, LENGTH - 0.04)
  box(g, c, 0, 2.75, 0, WIDTH, 0.5, LENGTH)
  // Pillars between the side windows, clear of the doors on the right.
  for (let z = -4.1; z < 5.6; z += 1.45)
    for (const s of [-1, 1])
      if (s < 0 || ![-5.05, -0.6, 3.6].some((d) => Math.abs(z - d) < 0.75))
        box(g, c, s * 1.27, 1.87, z, 0.02, 1.26, 0.14)
  // Windscreen down to the bumper line, the dark sign box above it.
  box(g, glass, 0, 1.12, -5.99, 2.35, 0.36, 0.05)
  box(g, glass, 0, 2.77, -5.99, 2.3, 0.34, 0.05)
  box(g, glass, 0, 2.77, 5.99, 0.9, 0.34, 0.05)
  for (const s of [-1, 1]) {
    box(g, cream, s * 0.92, 0.74, -6.005, 0.42, 0.13, 0.03)
    box(g, 0xed472f, s * 1.13, 1.02, 6.005, 0.2, 0.56, 0.03)
    // Ram's-horn mirrors hang forward of the windscreen.
    box(g, glass, s * 1.33, 2.62, -6.02, 0.2, 0.05, 0.12)
    box(g, glass, s * 1.42, 2.28, -6.08, 0.07, 0.44, 0.14)
    for (const z of [-3.35, 2.6]) {
      box(g, 0x1b1f25, s * 1.282, 0.62, z, 0.02, 0.6, 1.24)
      rod(g, dark, s * 1.12, 0.5, z, 0.5, 0.32).rotation.z = Math.PI / 2
    }
  }
  for (const z of [-5.05, -0.6, 3.6]) box(g, glass, 1.282, 1.41, z, 0.02, 2.16, 1.25)
}
export function electricBus(g: T.Object3D, c: number) {
  shell(g, c, c)
  box(g, glass, 0, 0.6, -6.005, 1.7, 0.26, 0.03)
  // Battery packs along the roof.
  box(g, c, 0, 3.12, -2.6, 2.1, 0.24, 4.2)
  box(g, c, 0, 3.12, 2.4, 2.1, 0.24, 2.6)
}
export function dieselBus(g: T.Object3D, c: number) {
  shell(g, c, blue)
  box(g, blue, 0, 0.5, -6.005, WIDTH, 0.36, 0.04)
  box(g, c, 0, 3.12, -1.2, 1.8, 0.26, 2.2)
}
export const paints = [0xf1f1ec, 0xf0aa1e]

// Amber LED destination signs: front, rear and the first side window. Built once per line.
const signs = new Map<string, T.Group>()
export function destination(ref: string, to: string) {
  const key = `${ref}|${to}`
  if (!signs.has(key)) {
    const g = new T.Group(),
      front = new T.Group(),
      side = new T.Group()
    front.rotation.y = Math.PI
    side.rotation.y = Math.PI / 2
    side.position.z = -3.6
    g.add(front, side)
    sign(front, `${ref}  ${to}`, '#0e1013', '#ffb21c', 2.2, 0.27, 2.77, 6.02)
    sign(g, ref, '#0e1013', '#ffb21c', 0.8, 0.27, 2.77, 6.02)
    sign(side, `${ref}  ${to}`, '#0e1013', '#ffb21c', 1.5, 0.2, 2.42, 1.287)
    signs.set(key, g)
  }
  const g = signs.get(key)!.clone()
  g.rotation.order = 'YXZ'
  return g
}

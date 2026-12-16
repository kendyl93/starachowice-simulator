import * as T from 'three'
import { box, dark, group, rod, sign, surface } from './art'
import { showCar, TAXI } from './car'
import { angle, block, distance, land, map, offset, type Path, type Point } from './geo'
import { taxis } from './taxis'

// The Komis is the real car mechanic Auto Tech on Jelenia (OSM building 489610855). Its long wall facing
// the nearest street gets the lot: three cars for sale in a row along the wall, a pave under them and a
// KOMIS pylon at the east end. Everything is placed from that wall, so it follows the map data.
const BUILDING = 489610855,
  DEPTH = 5.4, // how far the pave and the walk-up zone reach from the wall
  ROW = 2.6, // centre line of the cars, from the wall
  LOT_ZONE = { before: 2, after: 2, out: 8 }

const building = map.structures.find((b) => b.id === BUILDING)!
const streets = map.roads.filter((r) => r.width >= 3)

function nearest(p: Point, path: Path) {
  let best = { d: Infinity, q: p }
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]],
      len = distance(a, b) ** 2 || 1,
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len)),
      q: Point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
      d = distance(p, q)
    if (d < best.d) best = { d, q }
  }
  return best
}

const front = building.p
  .slice(1)
  .map((b, i) => {
    const a = building.p[i],
      mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      road = streets.map((r) => nearest(mid, r.p)).sort((u, v) => u.d - v.d)[0]
    return { a, b, mid, length: distance(a, b), road }
  })
  .filter((e) => e.length > 10)
  .sort((u, v) => u.road.d - v.road.d)[0]

const yaw = angle(front.a, front.b),
  length = front.length,
  // +1 when "right" of the wall's direction points at the street.
  side =
    Math.sign(
      Math.cos(yaw) * (front.road.q[0] - front.mid[0]) - Math.sin(yaw) * (front.road.q[1] - front.mid[1]),
    ) || 1
// A point `along` the wall from its start and `out` from it, towards the street.
const at = (along: number, out: number) => offset(front.a, yaw, side * out, along)

export const komis = {
  yaw,
  length,
  at,
  // Where the player stands to look at the cars, between them and the street.
  door: at(length / 2, DEPTH - 0.1),
  centre: at(length / 2, ROW),
  // Where the taxi you just bought or picked waits: on the street side of the pave, within reach of where you stand at the door.
  parking: { p: at(length / 2 + 3, DEPTH + 1), yaw },
  // Cars for sale, west to east: city car, SUV, sports car.
  cars: [3.3, length / 2, length - 3.3].map((along, i) => ({
    p: at(along, ROW),
    model: [taxis.city, taxis.suv, taxis.sports][i].model,
  })),
  // In front of the wall, over its length and a little past both ends.
  near([x, z]: Point) {
    const along = (x - front.a[0]) * -Math.sin(yaw) + (z - front.a[1]) * -Math.cos(yaw),
      out = side * ((x - front.a[0]) * Math.cos(yaw) - (z - front.a[1]) * Math.sin(yaw))
    return along > -LOT_ZONE.before && along < length + LOT_ZONE.after && out > -0.5 && out < LOT_ZONE.out
  },
}

// Added to the scene, not to a district tile: the tile's batching would merge the car meshes.
export function komisLot(scene: T.Scene) {
  const pave = surface(
    scene,
    [at(-1, 0.2), at(length + 1, 0.2), at(length + 1, DEPTH), at(-1, DEPTH)],
    0x85817a,
    0.03,
  )
  const pos = pave.geometry.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setY(i, land([pos.getX(i), pos.getZ(i)]))
  for (const { p, model } of komis.cars) showCar(scene, p, yaw, model)

  const p = at(length + 1.3, 1),
    out = [side * Math.cos(yaw), -side * Math.sin(yaw)],
    pylon = group(scene, p, Math.atan2(out[0], out[1]), land(p))
  rod(pylon, dark, 0, 2.3, 0, 0.07, 4.6)
  box(pylon, 0x16130e, 0, 4.25, 0, 3.7, 1.15, 0.14)
  for (const turn of [0, Math.PI]) {
    const face = group(pylon, [0, 0], turn)
    sign(face, 'KOMIS', '#' + TAXI.toString(16), '#16130e', 3.5, 0.95, 4.25, 0.075)
  }
  block(p, 0.3)
}

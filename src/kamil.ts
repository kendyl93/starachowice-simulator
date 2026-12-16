import { distance, land, map, type Point } from './geo'

export const kamilAt: Point = [1264.2, -931.2]

const SHOP_RANGE = 4,
  streets = map.roads.filter((r) => r.width >= 3)

function onStreet(from: Point): Point {
  let best = { d: Infinity, q: from }
  for (const { p } of streets)
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]],
        len = distance(a, b) ** 2 || 1,
        t = Math.max(
          0,
          Math.min(1, ((from[0] - a[0]) * (b[0] - a[0]) + (from[1] - a[1]) * (b[1] - a[1])) / len),
        ),
        q: Point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
        d = distance(from, q)
      if (d < best.d) best = { d, q }
    }
  return best.q
}

export const kamil = {
  at: kamilAt,
  stop: onStreet(kamilAt),
  near: (p: Point, floor: number) =>
    distance(p, kamilAt) < SHOP_RANGE && Math.abs(land(kamilAt) - floor) < 1.9,
}

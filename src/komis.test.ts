import { describe, expect, it } from 'vitest'
import { distance, inside, map, type Path, type Point } from './geo'
import { komis } from './komis'

const building = map.structures.find((b) => b.id === 489610855)!
const streets = map.roads.filter((r) => r.width >= 3)
function reach(p: Point, path: Path) {
  let best = Infinity
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]],
      len = distance(a, b) ** 2 || 1,
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len))
    best = Math.min(best, distance(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]))
  }
  return best
}

describe('Komis', () => {
  it('stands at the Auto Tech building on Jelenia', () => {
    expect(building.name).toBe('Auto-Tech')
    expect(distance(komis.centre, [908, -279])).toBeLessThan(15)
  })
  it('puts three cars on the street side, clear of the wall, each other and the road', () => {
    expect(komis.cars).toHaveLength(3)
    for (const { p } of komis.cars) {
      expect(inside(p, building.p)).toBe(false)
      expect(reach(p, building.p)).toBeGreaterThan(1.8)
      for (const road of streets) expect(reach(p, road.p)).toBeGreaterThan(road.width / 2 + 1.5)
    }
    for (const [i, { p }] of komis.cars.entries())
      for (const { p: q } of komis.cars.slice(i + 1)) expect(distance(p, q)).toBeGreaterThan(5.5)
  })
  it('opens the panel near the cars, not behind the building', () => {
    expect(komis.near(komis.door)).toBe(true)
    expect(komis.near(komis.centre)).toBe(true)
    for (const { p } of komis.cars) expect(komis.near(p)).toBe(true)
    expect(komis.near([908, -300])).toBe(false)
    expect(komis.near([1175, -1040])).toBe(false)
  })
  it('keeps the standing spot free of the building', () => {
    expect(inside(komis.door, building.p)).toBe(false)
    expect(reach(komis.door, building.p)).toBeGreaterThan(4)
  })
})

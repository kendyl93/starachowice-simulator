import assert from 'node:assert/strict'
import { runnerImport } from 'vite'

// Run after refreshing OSM: pier and shoreline edits can strand the player.
const { module: geo } = await runnerImport('./src/geo.ts')
const { map, start, route, upperY, lowerY, land, distance, elevation, canMove, promenade, estateStart } = geo

function traverse(points, height) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const steps = Math.ceil(distance(a, b) / 0.1)
    for (let j = 1; j <= steps; j++) {
      const p = a.map((v, k) => v + ((b[k] - v) * j) / steps)
      assert(canMove(p, height), `Unreachable from ${a} to ${b} at ${p}, elevation ${height}`)
      height = elevation(p, height)
    }
  }
  return height
}

assert(
  map.lake.every((p) => land(p) === 0),
  'The slope must not encroach on the water',
)
assert(!canMove([0, 110]), 'Open water should block movement')
assert.equal(traverse([start, ...route], upperY), lowerY)
assert.equal(traverse([route.at(-1), ...route.slice(0, -1).reverse(), start], lowerY), upperY)
traverse([start, [-220, -11], [-200, -73], [-199, -79]], upperY)
traverse([route.at(-1), [-175, 6], [-186, -2.5], [-191, -3.6], [-222, -12], [-212, -46]], lowerY)
for (const crossing of map.bridges) traverse(crossing, lowerY)
for (const footprint of map.buildings) geo.obstruct(footprint)
assert(map.structures.some((b) => b.street === 'Piotra Wysockiego' && b.number === '3'))
assert(map.structures.some((b) => b.id === 254628443 && b.kind === 'church'))
assert.equal(traverse(promenade, upperY), land(estateStart))
assert.equal(traverse([...promenade].reverse(), land(estateStart)), upperY)
const {
  module: { lelewela },
} = await runnerImport('./src/lelewela.ts')
const street = map.roads.find((r) => r.name === 'Joachima Lelewela')
traverse(street.p, land(street.p[0]))
assert.equal(lelewela.flatMap((b) => b.stairs).length, 12)
for (const { number, degrees, stairs } of lelewela) {
  const building = map.structures.find((b) => b.street === street.name && b.number === number)
  for (const { door } of stairs) {
    assert(
      building.p.some((p) => distance(p, door) < 0.15),
      `Missing entrance at Lelewela ${number}`,
    )
    const path = map.roads.find((r) => r.kind === 'footway' && distance(r.p[0], door) < 0.15)
    assert(path, `No entrance path at Lelewela ${number}`)
    geo.addStoop(door, (-degrees * Math.PI) / 180)
    const landing = geo.offset(door, geo.angle(door, path.p[1]), 0, 0.6)
    assert(traverse([path.p[1], landing], land(path.p[1])) > land(door) + 0.6)
  }
}
console.log('Shoreline, pier and estate routes, Lelewela and all 12 stairwell paths passed.')

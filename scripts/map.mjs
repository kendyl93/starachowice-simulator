import { writeFile } from 'node:fs/promises'

// Only needed to refresh the bundled snapshot. Coordinates are metres east/south.
const url = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=21.033,51.022,21.070,51.0405'
const response = await fetch(url, {
  headers: { 'User-Agent': 'StarachowiceSimulator/0.1 (local map prototype)' },
})
if (!response.ok) throw Error(`OSM: ${response.status}`)
const { elements } = await response.json()
const nodes = new Map()
const map = {
  attribution: '© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright',
  origin: [51.0274, 21.0475],
  lake: [],
  roads: [],
  buildings: [],
  beach: [],
  piers: [],
  bridges: [],
  trees: [],
  parking: [],
  forest: [],
  stops: [],
  sports: [],
  shops: [],
}
const round = (x) => Math.round(x * 10) / 10
const near = ([x, z]) => x > -990 && x < 1560 && z > -1430 && z < 564
for (const { type, id, lat, lon, tags } of elements) {
  if (type !== 'node') continue
  const point = [round((lon - map.origin[1]) * 70160), round((map.origin[0] - lat) * 111250)]
  nodes.set(id, point)
  if (tags?.natural === 'tree' && near(point)) map.trees.push(point)
  if (!tags || !near(point)) continue
  if (tags.highway === 'bus_stop' && tags.name) map.stops.push({ p: point, name: tags.name })
  if (
    tags.name &&
    (tags.shop || ['restaurant', 'pharmacy', 'fast_food', 'post_office'].includes(tags.amenity))
  )
    map.shops.push({ p: point, name: tags.name })
}
for (const { type, id, nodes: ids, tags: t } of elements) {
  if (type !== 'way' || !t) continue
  const p = ids.map((i) => nodes.get(i))
  if (!p.some(near)) continue
  if (id === 195959284) map.lake = p
  else if (t.man_made === 'pier') map.piers.push({ id, p })
  else if (t.highway && t.bridge === 'yes' && !t.name && p[0][1] > 0 && (p[0][0] < -300 || p[0][0] > 300))
    map.bridges.push(p)
  else if (t.building && t.building !== 'roof' && p.length >= 4) {
    const apartment = t.building === 'apartments' || +t['building:levels'] > 3
    map.buildings.push({
      id,
      p,
      kind: t.building,
      levels: parseInt(t['building:levels']) || undefined,
      name: t.name,
      number: apartment ? t['addr:housenumber'] : undefined,
      street: apartment ? t['addr:street'] : undefined,
    })
  } else if (t.leisure === 'pitch' || t.leisure === 'playground')
    map.sports.push({ p, kind: t.sport || t.leisure })
  else if (t.natural === 'beach' || t.natural === 'sand') map.beach.push(p)
  else if (t.amenity === 'parking') map.parking.push(p)
  else if (t.landuse === 'forest' || t.natural === 'wood') map.forest.push(p)
  else if (t.highway && !t.bridge && !['proposed', 'construction'].includes(t.highway)) {
    const widths = { footway: 2, pedestrian: 5, path: 1.6, steps: 2, cycleway: 2.4, track: 3, service: 3.5 }
    map.roads.push({
      p,
      width: parseFloat(t.width) || widths[t.highway] || 6,
      name: t.name,
      kind: t.highway,
      cycle: t.highway === 'cycleway' || undefined,
    })
  }
}
// The two overlapping footprints are separate floors, not one flat obstacle.
for (const [key, id] of [
  ['upper', 1170365242],
  ['lower', 1170365243],
]) {
  map[key] = map.piers.find((pier) => pier.id === id)?.p
}
map.piers = map.piers.filter(({ p }) => p !== map.upper && p !== map.lower).map(({ p }) => p)
if (!map.lake.length || !map.buildings.some((b) => b.id === 254628443) || !map.upper || !map.lower)
  throw Error('Missing required map geometry')
console.log(Object.entries(map).map(([k, v]) => [k, v.length]))
await writeFile('src/lubianka.json', JSON.stringify(map))

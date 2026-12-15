import { writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fromArrayBuffer } from 'geotiff'
import { readOsmPbf } from './osmpbf.mjs'

// Builds the R5 terrain backdrop's two data files from public sources:
//  - public/terrain/heightmap.bin + heightmap.json: a 256x256 relative-height
//    grid from the Copernicus DEM GLO-30, covering 5km in every direction
//    from the map origin.
//  - public/terrain/cover.json: forest canopy points and building footprints
//    in that same square but outside the playable town, from OpenStreetMap
//    (via a Geofabrik .osm.pbf extract, parsed locally — Overpass's public
//    mirrors were too unreliable from here to depend on for a repo asset).
// Re-run after changing HALF_EXTENT or GRID; everything else is cached in
// scripts/.cache so a re-run only costs the time to resample and re-query.

const ORIGIN_LAT = 51.0274,
  ORIGIN_LON = 21.0475 // game x=0,z=0 (docs/street-view-playbook.md "Coordinates")
const HALF_EXTENT = 5000 // metres: the heightmap covers ±5km around the origin
const GRID = 256 // output heightmap resolution

const x2lon = (x) => ORIGIN_LON + x / 70160
const z2lat = (z) => ORIGIN_LAT - z / 111250

const CACHE = new URL('.cache/terrain/', import.meta.url)
await mkdir(CACHE, { recursive: true })
const OUT = new URL('../public/terrain/', import.meta.url)
await mkdir(OUT, { recursive: true })

async function fetchCached(url, filename) {
  const path = new URL(filename, CACHE)
  if (existsSync(path)) return readFile(path)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(path, buf)
  return buf
}

// --- DEM: Copernicus GLO-30, public on AWS Open Data (no login) -----------

// Tiles are 1x1 degree, named by their SW corner, e.g. N51_00_E021_00.
function demTileKey(lat, lon) {
  const latTile = Math.floor(lat),
    lonTile = Math.floor(lon)
  const ns = latTile >= 0 ? 'N' : 'S',
    ew = lonTile >= 0 ? 'E' : 'W'
  const latStr = String(Math.abs(latTile)).padStart(2, '0')
  const lonStr = String(Math.abs(lonTile)).padStart(3, '0')
  return `Copernicus_DSM_COG_10_${ns}${latStr}_00_${ew}${lonStr}_00_DEM`
}

const tileCache = new Map()
async function loadTile(lat, lon) {
  const key = demTileKey(lat, lon)
  if (tileCache.has(key)) return tileCache.get(key)
  const url = `https://copernicus-dem-30m.s3.amazonaws.com/${key}/${key}.tif`
  const buf = await fetchCached(url, `${key}.tif`)
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  const image = await tiff.getImage()
  const tile = {
    data: (await image.readRasters())[0],
    width: image.getWidth(),
    height: image.getHeight(),
    bbox: image.getBoundingBox(), // [west, south, east, north]
  }
  tileCache.set(key, tile)
  return tile
}

async function elevationAt(lat, lon) {
  const tile = await loadTile(lat, lon)
  const [west, south, east, north] = tile.bbox
  const fx = ((lon - west) / (east - west)) * tile.width
  const fy = ((north - lat) / (north - south)) * tile.height
  const x0 = Math.min(tile.width - 2, Math.max(0, Math.floor(fx))),
    y0 = Math.min(tile.height - 2, Math.max(0, Math.floor(fy)))
  const tx = fx - x0,
    ty = fy - y0
  const at = (x, y) => tile.data[y * tile.width + x]
  const a = at(x0, y0),
    b = at(x0 + 1, y0),
    c = at(x0, y0 + 1),
    d = at(x0 + 1, y0 + 1)
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

console.log('Sampling the DEM...')
const elevationAtOrigin = await elevationAt(ORIGIN_LAT, ORIGIN_LON)
const heights = new Int16Array(GRID * GRID)
for (let j = 0; j < GRID; j++) {
  const z = (j / (GRID - 1) - 0.5) * 2 * HALF_EXTENT
  for (let i = 0; i < GRID; i++) {
    const x = (i / (GRID - 1) - 0.5) * 2 * HALF_EXTENT
    const e = await elevationAt(z2lat(z), x2lon(x))
    // Decimetres relative to the origin: plenty of range and precision for a
    // lowland backdrop, and keeps the file a flat 128KB.
    heights[j * GRID + i] = Math.round((e - elevationAtOrigin) * 10)
  }
}
await writeFile(new URL('heightmap.bin', OUT), Buffer.from(heights.buffer))
await writeFile(
  new URL('heightmap.json', OUT),
  JSON.stringify({
    size: GRID,
    halfExtent: HALF_EXTENT,
    unit: 'decimetre, relative to the map origin',
    elevationAtOrigin,
    attribution: 'Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018',
  }),
)
console.log(`heightmap.bin written (${heights.length * 2} bytes)`)

// --- Cover: forest canopy points and building footprints, from OSM --------

const south = z2lat(HALF_EXTENT),
  north = z2lat(-HALF_EXTENT),
  west = x2lon(-HALF_EXTENT),
  east = x2lon(HALF_EXTENT)
// The playable town (docs/v2-spec.md's "about ±600m around the lake", widened
// a bit) already gets its own code-built buildings and trees; this cover is
// only for the backdrop beyond it.
const PLAYABLE = { left: -950, right: 1500, top: -1395, bottom: 525 }
const inPlayable = (x, z) =>
  x > PLAYABLE.left && x < PLAYABLE.right && z > PLAYABLE.top && z < PLAYABLE.bottom

const PBF_URL = 'https://download.geofabrik.de/europe/poland/swietokrzyskie-latest.osm.pbf'
const pbfPath = new URL('swietokrzyskie.osm.pbf', CACHE)
if (!existsSync(pbfPath)) await writeFile(pbfPath, await fetchCached(PBF_URL, 'swietokrzyskie.osm.pbf'))
const pbf = await readFile(pbfPath)

console.log('Reading the OSM extract...')
const margin = 0.02 // degrees: keeps nodes for ways whose vertices straddle the bbox edge
const nodes = new Map()
const forestWays = [],
  buildingWays = []
readOsmPbf(pbf, {
  onNode(id, lat, lon) {
    if (lat >= south - margin && lat <= north + margin && lon >= west - margin && lon <= east + margin)
      nodes.set(id, [(lon - ORIGIN_LON) * 70160, (ORIGIN_LAT - lat) * 111250])
  },
  onWay(id, refs, tags) {
    if (tags.building) buildingWays.push({ refs, tags })
    else if (tags.landuse === 'forest' || tags.landuse === 'wood' || tags.natural === 'wood')
      forestWays.push({ refs, tags })
  },
})

function polygon(refs) {
  const p = refs.map((id) => nodes.get(id)).filter(Boolean)
  return p.length >= 3 ? p : undefined
}
function area(p) {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i],
      [x2, z2] = p[(i + 1) % p.length]
    a += x1 * z2 - x2 * z1
  }
  return Math.abs(a) / 2
}
function inside([x, z], p) {
  let result = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i],
      [c, d] = p[j]
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) result = !result
  }
  return result
}

// One canopy point per ~130m^2 of forest, rejection-sampled against each
// polygon's bbox; capped so a big forest doesn't bloat the file or the
// instance count the placeholder canopy has to draw. Dense enough that the
// oversized canopy instances in terrain.ts overlap into a solid tree line
// instead of reading as sparse individual trees.
const DENSITY = 130
const MAX_FOREST_POINTS = 16000
const forestPoints = []
for (const { refs } of forestWays) {
  const p = polygon(refs)
  if (!p) continue
  const xs = p.map((q) => q[0]),
    zs = p.map((q) => q[1])
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const count = Math.min(400, Math.round(area(p) / DENSITY))
  for (let i = 0; i < count && forestPoints.length < MAX_FOREST_POINTS; i++) {
    const q = [minX + Math.random() * (maxX - minX), minZ + Math.random() * (maxZ - minZ)]
    if (!inPlayable(q[0], q[1]) && inside(q, p)) forestPoints.push([Math.round(q[0]), Math.round(q[1])])
  }
}

// Building footprints for the distant town silhouette: outside the playable
// area, inside the backdrop square, simplified to {footprint, height}. Small
// sheds and garages don't read at silhouette distance, so drop them, then
// stride-sample evenly rather than truncating (which would just keep one
// corner of the square) to cap the merge cost and the file size.
const MIN_FOOTPRINT = 30 // m^2
const MAX_BUILDINGS = 3000
let buildings = []
for (const { refs, tags } of buildingWays) {
  const p = polygon(refs)
  if (!p || p.some(([x, z]) => inPlayable(x, z)) || p.some(([x, z]) => Math.hypot(x, z) > HALF_EXTENT))
    continue
  if (area(p) < MIN_FOOTPRINT) continue
  const levels = parseInt(tags['building:levels']) || 2
  buildings.push({
    p: p.map(([x, z]) => [Math.round(x), Math.round(z)]),
    h: Math.round(Math.min(5, levels) * 2.85),
  })
}
const stride = Math.max(1, Math.ceil(buildings.length / MAX_BUILDINGS))
buildings = buildings.filter((_, i) => i % stride === 0)

await writeFile(
  new URL('cover.json', OUT),
  JSON.stringify({
    attribution: '© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright',
    forestPoints,
    buildings,
  }),
)
console.log(`cover.json written: ${forestPoints.length} forest points, ${buildings.length} buildings`)

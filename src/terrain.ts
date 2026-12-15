import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rand } from './art'

// R5 terrain backdrop: a non-drivable DEM ring beyond the modelled town,
// covered in a forest placeholder and a low-poly silhouette of the real
// buildings out there. Data comes from scripts/terrain.mjs (DEM + OSM),
// committed under public/terrain/. See docs/v2-spec.md's Terrain row.

type HeightmapMeta = { size: number; halfExtent: number; elevationAtOrigin: number }
type Cover = { forestPoints: [number, number][]; buildings: { p: [number, number][]; h: number }[] }

// Clears every corner of the existing flat ground in environment.ts's
// ground() (the "floor"/"inland"/"town" meshes reach about 3.1-3.2km from
// the origin in places, well past the lake-side ±600m the town itself
// occupies) — not the nominal playable radius, the actual modelled extent,
// so the ring never overlaps or z-fights with it.
const RING_INNER = 3400
const RING_FEATHER = 500 // blends down to the flat ground's y=0 over this band
const RADIAL_RINGS = 28
const ANGULAR_SEGMENTS = 96

async function loadJSON<T>(path: string) {
  return (await (await fetch(`${import.meta.env.BASE_URL}terrain/${path}`)).json()) as T
}

function heightSampler(meta: HeightmapMeta, heights: Int16Array) {
  const { size, halfExtent } = meta
  return (x: number, z: number) => {
    const fx = ((x + halfExtent) / (2 * halfExtent)) * (size - 1),
      fz = ((z + halfExtent) / (2 * halfExtent)) * (size - 1)
    const x0 = Math.min(size - 2, Math.max(0, Math.floor(fx))),
      z0 = Math.min(size - 2, Math.max(0, Math.floor(fz)))
    const tx = Math.min(1, Math.max(0, fx - x0)),
      tz = Math.min(1, Math.max(0, fz - z0))
    const at = (i: number, j: number) => heights[j * size + i] / 10
    const a = at(x0, z0),
      b = at(x0 + 1, z0),
      c = at(x0, z0 + 1),
      d = at(x0 + 1, z0 + 1)
    return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz
  }
}

// Ground colour by relative height: lowland green through to bare upland
// grey-brown, the same palette a hazy hillside reads as from a few km off.
const low = new T.Color(0x5f6e3f),
  mid = new T.Color(0x6c6448),
  high = new T.Color(0x8b8575)
function groundColor(h: number) {
  return h < 40 ? low.clone().lerp(mid, h / 40) : mid.clone().lerp(high, Math.min(1, (h - 40) / 80))
}

function backdropRing(sample: (x: number, z: number) => number, outer: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  // Radii step out geometrically: dense just past the flat ground, coarse
  // towards the haze, which is where "resolution falling off with distance"
  // actually buys anything (the outer rings are already mostly fog).
  const radii: number[] = []
  for (let i = 0; i <= RADIAL_RINGS; i++)
    radii.push(RING_INNER + (outer - RING_INNER) * (i / RADIAL_RINGS) ** 1.8)
  for (const r of radii) {
    const feather = Math.min(1, Math.max(0, (r - RING_INNER) / RING_FEATHER))
    for (let j = 0; j <= ANGULAR_SEGMENTS; j++) {
      const a = (j / ANGULAR_SEGMENTS) * Math.PI * 2
      const x = Math.sin(a) * r,
        z = Math.cos(a) * r
      const h = sample(x, z) * feather
      positions.push(x, h, z)
      const c = groundColor(h)
      colors.push(c.r, c.g, c.b)
    }
  }
  const stride = ANGULAR_SEGMENTS + 1
  for (let i = 0; i < radii.length - 1; i++) {
    for (let j = 0; j < ANGULAR_SEGMENTS; j++) {
      const a = i * stride + j,
        b = a + stride
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
  const mesh = new T.Mesh(geo, mat)
  mesh.castShadow = mesh.receiveShadow = false // well outside the sun's shadow frustum; fog hides it anyway
  mesh.frustumCulled = false // one mesh spanning the whole horizon ring
  return mesh
}

// A simple instanced canopy stand-in for the backdrop forest, kept behind
// this one function so the parallel R4 PR's billboard impostors can replace
// it later by swapping this body for a call into its forestImpostors API.
export function forestImpostors(points: [number, number][], sample: (x: number, z: number) => number) {
  const geo = new T.ConeGeometry(1, 1, 6)
  const mat = new T.MeshStandardMaterial({ color: 0x3c4a2a, flatShading: true, roughness: 1 })
  const canopy = new T.InstancedMesh(geo, mat, points.length)
  canopy.castShadow = canopy.receiveShadow = false
  const m = new T.Object3D()
  points.forEach(([x, z], i) => {
    const h = 6 + rand() * 9
    m.position.set(x, sample(x, z) + h / 2, z)
    m.scale.set(h * (0.4 + rand() * 0.2), h, h * (0.4 + rand() * 0.2))
    m.rotation.y = rand() * Math.PI
    m.updateMatrix()
    canopy.setMatrixAt(i, m.matrix)
  })
  return canopy
}

// Merged low-poly boxes: the real town's silhouette beyond the map, seen
// only as shapes in the haze, so flat extrusions read fine from here.
function townSilhouette(buildings: Cover['buildings'], sample: (x: number, z: number) => number) {
  const parts = buildings.map(({ p, h }) => {
    const shape = new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)))
    const geo = new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2)
    const [x0, z0] = p[0]
    geo.translate(0, sample(x0, z0), 0)
    return geo
  })
  const mesh = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ color: 0x766f63, flatShading: true, roughness: 1 }),
  )
  mesh.castShadow = mesh.receiveShadow = false
  mesh.frustumCulled = false
  return mesh
}

export async function terrain(scene: T.Scene) {
  const [meta, cover] = await Promise.all([
    loadJSON<HeightmapMeta>('heightmap.json'),
    loadJSON<Cover>('cover.json'),
  ])
  const bin = await fetch(`${import.meta.env.BASE_URL}terrain/heightmap.bin`)
  const heights = new Int16Array(await bin.arrayBuffer())
  const sample = heightSampler(meta, heights)
  const group = new T.Group()
  group.add(backdropRing(sample, meta.halfExtent))
  group.add(townSilhouette(cover.buildings, sample))
  group.add(forestImpostors(cover.forestPoints, sample))
  scene.add(group)
  return group
}

import * as T from 'three'
import { MeshStandardNodeMaterial, RenderTarget, type WebGPURenderer } from 'three/webgpu'
import { attribute, hash, instanceIndex, positionLocal, sin, time, uv, vec3 } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import treeManifest from './trees.generated.json'
import { rand, pick } from './art'
import { texture, sunlight } from './environment'
import { block, inside, map, nearPath, solid, land, type Point } from './geo'
import type { Preset } from './presets'

export type Species = 'pine' | 'birch' | 'linden' | 'maple' | 'oak'
const ALL_SPECIES: Species[] = ['pine', 'birch', 'linden', 'maple', 'oak']
const FOREST_SPECIES: Species[] = ['pine', 'birch']
// Oak isn't pinned to a particular place by the spec, so it shares the
// non-forest spots (yards, streets, the estate) with linden and maple.
const STREET_SPECIES: Species[] = ['linden', 'maple', 'oak']
const VARIANTS = 3

// Bark is a tinted version of the existing wood-grain material (environment.ts's
// grain(), the same texture technique already used for every wooden surface in
// the game); leaves get their own small procedural tuft sprite below. Neither
// is a photo texture: ez-tree's own bark/leaf textures carry an unclear licence
// (texturecan.com) for two of the four bark types, and reaching for ambientCG
// or Poly Haven photos instead would make trees the one PBR-textured thing in
// a game where every other surface is canvas-procedural (and would need R3's
// not-yet-landed KTX2 pipeline to ship responsibly). Procedural sidesteps both.
const BARK_TINT: Record<Species, string> = {
  pine: '#6b5a46',
  birch: '#e8e2d6',
  linden: '#8a7c66',
  oak: '#6d5c46',
  maple: '#7a6850',
}
const LEAF_PALETTE: Record<Species, string[]> = {
  pine: ['#202a1c', '#2c3a24', '#3a4a2c', '#4a5c37'],
  birch: ['#5a6b22', '#7c8f33', '#9aab43', '#b9c35a'],
  linden: ['#2f4518', '#425c22', '#5e7a30', '#769440'],
  oak: ['#2c3a16', '#3d4e1f', '#51632a', '#687c37'],
  maple: ['#5a3012', '#7a4018', '#b0632e', '#d98a3d'],
}

// Shared sway driving both tree leaves and grass: a per-instance hashed phase
// (so a stand doesn't wave in lockstep) blended with the node's own wind
// weight (uv.y on a leaf card, a 'wind' attribute on a grass blade - 0 at the
// base, up to 1 at the tip, same convention ez-tree itself uses), scaled by a
// per-kind strength.
// TSL's generic types don't track a graph built across several calls this
// deep (see environment.ts's sky() for the same issue); `any` through the
// graph keeps this function's own signature meaningful without fighting the
// node builder's overload resolution.
const windPhase: any = hash(instanceIndex).mul(62.83)
function sway(weight: any, strength: number) {
  const t: any = time.mul(1.4).add(windPhase)
  const s: any = sin(t)
    .mul(0.6)
    .add(sin(t.mul(2.2).add(1.1)).mul(0.4))
    .mul(weight)
    .mul(strength)
  return vec3(s, s.mul(0.1), s.mul(0.55)) as any
}

function leafTuftTexture(species: Species) {
  const palette = LEAF_PALETTE[species]
  const needles = species === 'pine'
  return texture(128, (c) => {
    for (let i = 0; i < (needles ? 85 : 24); i++) {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * 58
      const x = 64 + Math.cos(a) * d,
        y = 64 + Math.sin(a) * d * (needles ? 1 : 0.86)
      c.fillStyle = pick(palette)
      if (needles) {
        c.save()
        c.translate(x, y)
        c.rotate(a)
        c.fillRect(-1, 0, 2, 9 + rand() * 7)
        c.restore()
      } else {
        const r = 11 + rand() * 15
        c.beginPath()
        c.ellipse(x, y, r, r * 0.78, rand() * Math.PI, 0, Math.PI * 2)
        c.fill()
      }
    }
  })
}

function leafMaterial(species: Species) {
  const mat = new MeshStandardNodeMaterial({
    map: leafTuftTexture(species),
    alphaTest: 0.5,
    side: T.DoubleSide,
    roughness: 0.92,
  })
  mat.positionNode = positionLocal.add(sway(uv().y, 0.4))
  return mat
}

function barkMaterial(species: Species) {
  return new T.MeshStandardMaterial({ color: BARK_TINT[species], roughness: 0.95, flatShading: true })
}

type Variant = {
  branches: T.BufferGeometry
  leaves: T.BufferGeometry
  mid: { branches: T.BufferGeometry; leaves: T.BufferGeometry }
  height: number
  radius: number
}
type SpeciesAssets = { variants: Variant[]; bark: T.Material; leaf: T.Material; impostor: T.Material[] }
export type VegetationAssets = Record<Species, SpeciesAssets>

const manifest = treeManifest as Record<
  Species,
  {
    variants: {
      seed: number
      height: number
      radius: number
      lods: Record<'full' | 'mid', { file: string }>
    }[]
  }
>

// ez-tree's exported "branches"/"leaves" nodes carry their own position/scale
// (the trunk base offset and an overall size factor) rather than shipping
// pre-baked into the geometry; grabbing `.geometry` alone silently drops that
// transform; and instancing every tree at the node's own local scale instead.
function bakedGeometry(scene: T.Object3D, name: string): T.BufferGeometry {
  const node = scene.getObjectByName(name) as T.Mesh
  node.updateWorldMatrix(true, false)
  return node.geometry.clone().applyMatrix4(node.matrixWorld)
}

async function loadSpecies(loader: GLTFLoader, species: Species): Promise<SpeciesAssets> {
  const variants: Variant[] = []
  for (const v of manifest[species].variants) {
    const [full, mid] = await Promise.all(
      (['full', 'mid'] as const).map((lod) =>
        loader.loadAsync(`${import.meta.env.BASE_URL}trees/${v.lods[lod].file}`),
      ),
    )
    variants.push({
      branches: bakedGeometry(full.scene, 'branches'),
      leaves: bakedGeometry(full.scene, 'leaves'),
      mid: { branches: bakedGeometry(mid.scene, 'branches'), leaves: bakedGeometry(mid.scene, 'leaves') },
      height: v.height,
      radius: v.radius,
    })
  }
  return { variants, bark: barkMaterial(species), leaf: leafMaterial(species), impostor: [] }
}

// Bakes a crossed-billboard impostor from the real baked mesh, so its colour
// and silhouette match close up: a directional light at the game's fixed sun
// angle lights an orthographic front view into a small transparent texture,
// reused on two perpendicular quads exactly like the old foliage() billboard.
function bakeImpostor(renderer: WebGPURenderer, v: Variant, bark: T.Material, leaf: T.Material) {
  const size = 96
  const rt = new RenderTarget(size, size, { depthBuffer: true })
  const scene = new T.Scene()
  scene.add(new T.Mesh(v.branches, bark), new T.Mesh(v.leaves, leaf))
  scene.add(new T.AmbientLight(0xffffff, 0.75))
  const sun = new T.DirectionalLight(0xffffff, 2.2)
  sun.position.copy(sunlight)
  scene.add(sun)
  const half = Math.max(v.radius, v.height / 2) * 1.08
  const cam = new T.OrthographicCamera(-half, half, v.height + 0.3, -0.1, 0.01, half * 4)
  cam.position.set(0, v.height / 2, half * 2)
  cam.lookAt(0, v.height / 2, 0)
  const prevTarget = renderer.getRenderTarget()
  const prevClear = new T.Color()
  renderer.getClearColor(prevClear)
  const prevAlpha = renderer.getClearAlpha()
  renderer.setRenderTarget(rt)
  renderer.setClearColor(0x000000, 0)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.setRenderTarget(prevTarget)
  renderer.setClearColor(prevClear, prevAlpha)
  return new T.MeshBasicMaterial({ map: rt.texture, transparent: true, alphaTest: 0.4, side: T.DoubleSide })
}

export async function loadVegetation(renderer: WebGPURenderer): Promise<VegetationAssets> {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  const entries = await Promise.all(ALL_SPECIES.map(async (s) => [s, await loadSpecies(loader, s)] as const))
  const assets = Object.fromEntries(entries) as VegetationAssets
  for (const species of ALL_SPECIES) {
    const a = assets[species]
    a.impostor = a.variants.map((v) => bakeImpostor(renderer, v, a.bark, a.leaf))
  }
  return assets
}

// --- Placement ---------------------------------------------------------------

type Place = { p: Point; species: Species; variant: number }

// Same scatter regions and densities as the old woods(): a hand-tuned mix of
// explicit points and random fills, inside the lake/forest polygons and clear
// of roads, parking, sports pitches and the beach. Only the final species
// pick changes - real instanced trees now stand in for billboard quads.
function scatterPlaces(): Place[] {
  const places: Place[] = []
  const nearRoad = new Map<string, typeof map.roads>()
  for (const r of map.roads) {
    const xs = r.p.map((p) => p[0]),
      zs = r.p.map((p) => p[1])
    for (let i = Math.floor((Math.min(...xs) - 7) / 80); i <= (Math.max(...xs) + 7) / 80; i++)
      for (let j = Math.floor((Math.min(...zs) - 7) / 80); j <= (Math.max(...zs) + 7) / 80; j++) {
        const key = `${i}:${j}`
        if (!nearRoad.has(key)) nearRoad.set(key, [])
        nearRoad.get(key)!.push(r)
      }
  }
  function add(p: Point, forest: boolean, conifer: boolean) {
    if (inside(p, map.lake) || solid(p) || map.beach.some((a) => inside(p, a))) return
    if (
      nearRoad
        .get(`${Math.floor(p[0] / 80)}:${Math.floor(p[1] / 80)}`)
        ?.some((r) => nearPath(p, r.p, r.width / 2 + 1.1))
    )
      return
    if (map.parking.some((a) => inside(p, a)) || map.sports.some((s) => inside(p, s.p))) return
    const species = forest ? (conifer ? 'pine' : 'birch') : pick(STREET_SPECIES)
    places.push({ p, species, variant: Math.floor(rand() * VARIANTS) })
    block(p, 0.28)
  }
  for (const p of map.trees) add(p, false, false)
  for (const p of [
    [1178, -941],
    [1199, -913],
    [1216, -911],
    [1235, -911],
    [1252, -912],
    [1262, -906],
    [1281, -915],
    [1306, -918],
    [1343, -904],
    [1384, -917],
    [1199, -969],
    [1207, -972],
    [1229, -962],
    [1255, -964],
    [1269, -966],
    [1288, -986],
    [1290, -981],
    [1340, -980],
    [1357, -976],
  ] as Point[])
    add(p, false, false)
  for (let i = 0; i < 6300; i++) {
    const p: Point = [rand() * 2650 - 1030, rand() * 1320 - 1570]
    if (p[0] > 1172 && p[0] < 1380 && p[1] > -987 && p[1] < -902) continue
    if (p[0] < -280 || map.forest.some((a) => inside(p, a))) add(p, true, rand() > 0.48)
    else add(p, false, false)
  }
  for (let i = 0; i < 10600; i++) {
    const p: Point = [rand() * 1740 - 1050, rand() * 900 - 284]
    const dense = p[1] > 135 || p[0] < -320 || map.forest.some((a) => inside(p, a))
    if (p[0] > -290 && p[0] < 145 && p[1] > -84 && p[1] < 125) continue
    if (!dense && rand() > 0.43) continue
    add(p, dense, dense && rand() < 0.53)
  }
  for (let i = 1; i < map.lake.length; i++) {
    const p = map.lake[i],
      q = map.lake[i - 1]
    if (p[0] > -310 && p[0] < 203 && p[1] < 130) continue
    const n = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.8
    for (let j = 0; j < n; j++) {
      const x = p[0] + ((q[0] - p[0]) * j) / n,
        z = p[1] + ((q[1] - p[1]) * j) / n
      add([x + rand() * 26 - 13, z + rand() * 26 - 13], true, rand() < 0.45)
    }
  }
  for (const p of [
    [-143, -38],
    [-138, -41],
    [-128, -43],
    [-114, -36],
    [-77, -12],
    [-8, 5],
    [1, 10],
    [6, 12],
    [9, 16],
    [45, 32],
    [111, 32],
    [-250, -46],
    [-260, -59],
    [-280, -51],
  ] as Point[])
    add(p, false, false)
  for (const x of [-146, -121, -88, -71, -21, 27, 54, 75, 100])
    for (let j = 0; j < 5; j++) add([x + rand() * 11, -50 + rand() * 18], false, false)
  // Lelewela's old weeping-willow spots, replanted with the same two street
  // species used everywhere else on the avenue (src/lelewela.ts).
  for (const p of [
    [1226, -960],
    [1201, -975],
  ] as Point[])
    add(p, false, false)
  return places
}

type Grid = { cellSize: number; cells: Map<string, Place[]> }
function cellKey(p: Point, size: number) {
  return `${Math.floor(p[0] / size)},${Math.floor(p[1] / size)}`
}
function buildGrid(places: Place[], cellSize: number): Grid {
  const cells = new Map<string, Place[]>()
  for (const place of places) {
    const key = cellKey(place.p, cellSize)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(place)
  }
  return { cellSize, cells }
}

// --- Impostors -----------------------------------------------------------------

// Standalone so R5/R6's distant DEM backdrop can reuse it for its own forest
// (docs/v2-spec.md's R4 row). `variant` lets our own near/mid pools agree with
// the impostor on which baked tree a place is; external callers can omit it.
export function forestImpostors(
  points: { p: Point; species?: Species; variant?: number }[],
  assets: VegetationAssets,
): T.Object3D {
  const group = new T.Group()
  const dummy = new T.Object3D()
  const byKey = new Map<string, Point[]>()
  const keyOf = (species: Species, variant: number) => `${species}:${variant}`
  for (const { p, species, variant } of points) {
    const key = keyOf(species ?? pick(FOREST_SPECIES), variant ?? Math.floor(rand() * VARIANTS))
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key)!.push(p)
  }
  for (const [key, list] of byKey) {
    const [species, variantStr] = key.split(':') as [Species, string]
    const v = assets[species].variants[Number(variantStr)]
    const mat = assets[species].impostor[Number(variantStr)]
    const plane = new T.PlaneGeometry(v.radius * 2, v.height)
    const mesh = new T.InstancedMesh(plane, mat, list.length * 2)
    // Instances are scattered across the whole map via per-instance matrices;
    // the default frustum check only looks at the base geometry's bounding
    // sphere (centred at local origin), which would cull every instance the
    // moment the camera isn't pointed at the origin. Disabled everywhere below
    // for the same reason, rather than paying to keep a bounding
    // sphere/box in sync with instance counts that change every refresh.
    mesh.frustumCulled = false
    list.forEach((p, i) => {
      dummy.position.set(p[0], land(p) + v.height / 2, p[1])
      const yaw = rand() * Math.PI
      for (let j = 0; j < 2; j++) {
        dummy.rotation.y = yaw + (j * Math.PI) / 2
        dummy.updateMatrix()
        mesh.setMatrixAt(i * 2 + j, dummy.matrix)
      }
    })
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }
  return group
}

// --- Near/mid LOD pools ---------------------------------------------------------

type Pair = { branches: T.InstancedMesh; leaves: T.InstancedMesh }

// A fixed-capacity instanced pair (full mesh + mid mesh) per species variant,
// refreshed only when the camera has moved far enough to matter, so the
// budget stays flat no matter how large the forest is. The impostor layer
// (above) keeps drawing everywhere regardless, including under a promoted
// tree; at the ranges a tree gets promoted, its own geometry fully covers the
// flat billboard behind it, so the extra draw is free in practice and this
// avoids a second, error-prone bookkeeping layer to hide specific instances.
class NearPool {
  private full: Pair[]
  private mid: Pair[]
  private lastRefresh: Point = [Infinity, Infinity]
  private dummy = new T.Object3D()
  constructor(
    private assets: SpeciesAssets,
    private capacity: number,
    private fullRange: number,
    private midRange: number,
  ) {
    this.full = assets.variants.map((v) => this.pair(v.branches, v.leaves, false))
    this.mid = assets.variants.map((v) => this.pair(v.mid.branches, v.mid.leaves, true))
  }
  private pair(branchGeo: T.BufferGeometry, leafGeo: T.BufferGeometry, mid: boolean): Pair {
    const branches = new T.InstancedMesh(branchGeo, this.assets.bark, this.capacity)
    branches.castShadow = !mid
    branches.receiveShadow = true
    branches.count = 0
    branches.frustumCulled = false
    const leaves = new T.InstancedMesh(leafGeo, this.assets.leaf, this.capacity)
    leaves.castShadow = !mid
    leaves.count = 0
    leaves.frustumCulled = false
    return { branches, leaves }
  }
  meshes(): T.Object3D[] {
    return [...this.full, ...this.mid].flatMap((p) => [p.branches, p.leaves])
  }
  // Rebuild pool membership from the places already known to be nearby
  // (pre-filtered to this species by a coarse grid lookup). Infrequent and
  // bounded by `capacity`, so cost never grows with total forest size.
  refresh(camXZ: Point, nearby: Place[]) {
    if (Math.hypot(camXZ[0] - this.lastRefresh[0], camXZ[1] - this.lastRefresh[1]) < this.midRange * 0.25)
      return
    this.lastRefresh = [...camXZ]
    const byVariant: Place[][] = this.assets.variants.map(() => [])
    for (const place of nearby) {
      const d = Math.hypot(place.p[0] - camXZ[0], place.p[1] - camXZ[1])
      if (d <= this.midRange) byVariant[place.variant].push(place)
    }
    const perVariantCap = Math.max(1, Math.floor(this.capacity / this.assets.variants.length))
    byVariant.forEach((list, variant) => {
      let fullCount = 0,
        midCount = 0
      for (const place of list.slice(0, perVariantCap)) {
        const d = Math.hypot(place.p[0] - camXZ[0], place.p[1] - camXZ[1])
        this.dummy.position.set(place.p[0], land(place.p), place.p[1])
        this.dummy.rotation.y = rand() * Math.PI * 2
        this.dummy.scale.setScalar(1)
        this.dummy.updateMatrix()
        const { branches, leaves } = d < this.fullRange ? this.full[variant] : this.mid[variant]
        const index = d < this.fullRange ? fullCount++ : midCount++
        branches.setMatrixAt(index, this.dummy.matrix)
        leaves.setMatrixAt(index, this.dummy.matrix)
      }
      this.full[variant].branches.count = this.full[variant].leaves.count = fullCount
      this.full[variant].branches.instanceMatrix.needsUpdate = this.full[
        variant
      ].leaves.instanceMatrix.needsUpdate = true
      this.mid[variant].branches.count = this.mid[variant].leaves.count = midCount
      this.mid[variant].branches.instanceMatrix.needsUpdate = this.mid[
        variant
      ].leaves.instanceMatrix.needsUpdate = true
    })
  }
}

// --- Grass ---------------------------------------------------------------------

function bladeGeometry() {
  // A thin bent blade: base at y=0, tip leaning forward. 'wind' is 0 at the
  // base and 1 at the tip, the same convention as the leaf cards' uv.y weight.
  const positions = [-0.05, 0, 0, 0.05, 0, 0, -0.035, 0.42, 0.12, 0.035, 0.42, 0.12, 0, 0.62, 0.22]
  const wind = [0, 0, 0.55, 0.55, 1]
  const colors: number[] = []
  for (const t of wind) {
    const c = 0.3 + t * 0.35
    colors.push(c * 0.6, c, c * 0.45)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('wind', new T.Float32BufferAttribute(wind, 1))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4])
  geo.computeVertexNormals()
  return geo
}

function grassEligible(p: Point) {
  if (inside(p, map.lake) || solid(p) || map.beach.some((a) => inside(p, a))) return false
  if (map.parking.some((a) => inside(p, a)) || map.sports.some((s) => inside(p, s.p))) return false
  for (const r of map.roads) if (nearPath(p, r.p, r.width / 2 + 0.6)) return false
  return true
}

const hidden = new T.Matrix4().makeScale(0, 0, 0)

class GrassField {
  mesh: T.InstancedMesh
  private slots: (Point | undefined)[]
  private cursor = 0
  private dummy = new T.Object3D()
  constructor(
    private capacity: number,
    private radius: number,
  ) {
    const mat = new MeshStandardNodeMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.85 })
    mat.positionNode = positionLocal.add(sway(attribute('wind'), 0.22))
    this.mesh = new T.InstancedMesh(bladeGeometry(), mat, capacity)
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3)
    this.mesh.count = capacity
    this.mesh.frustumCulled = false
    this.slots = new Array(capacity)
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, hidden)
  }
  // Recycle a rolling slice of slots each call instead of the whole field, so
  // per-frame cost stays flat (~capacity/40 slots) regardless of pool size.
  update(center: Point) {
    const perTick = Math.ceil(this.capacity / 40)
    for (let n = 0; n < perTick; n++) {
      const i = this.cursor
      this.cursor = (this.cursor + 1) % this.capacity
      const p = this.slots[i]
      if (p && Math.hypot(p[0] - center[0], p[1] - center[1]) <= this.radius) continue
      let candidate: Point | undefined
      for (let tries = 0; tries < 6 && !candidate; tries++) {
        const a = rand() * Math.PI * 2,
          d = Math.sqrt(rand()) * this.radius
        const q: Point = [center[0] + Math.cos(a) * d, center[1] + Math.sin(a) * d]
        if (grassEligible(q)) candidate = q
      }
      if (!candidate) {
        this.slots[i] = undefined
        this.mesh.setMatrixAt(i, hidden)
        continue
      }
      this.slots[i] = candidate
      this.dummy.position.set(candidate[0], land(candidate), candidate[1])
      this.dummy.rotation.y = rand() * Math.PI * 2
      const scale = 0.75 + rand() * 0.6
      this.dummy.scale.set(scale, scale * (0.8 + rand() * 0.5), scale)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
      this.mesh.setColorAt(i, new T.Color().setScalar(0.85 + rand() * 0.3))
    }
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}

// --- Entry point -----------------------------------------------------------------

export type VegetationPreset = {
  nearCapacity: number
  fullRange: number
  midRange: number
  grassCapacity: number
  grassRadius: number
}
// Low cuts both density and range hard (docs/v2-spec.md's "known risk": trees
// and grass on phones), keeping the win mostly in the always-on impostor layer.
export const VEGETATION_PRESETS: Record<Preset, VegetationPreset> = {
  low: { nearCapacity: 40, fullRange: 14, midRange: 32, grassCapacity: 500, grassRadius: 10 },
  medium: { nearCapacity: 70, fullRange: 18, midRange: 42, grassCapacity: 1400, grassRadius: 16 },
  high: { nearCapacity: 100, fullRange: 22, midRange: 55, grassCapacity: 2400, grassRadius: 22 },
  ultra: { nearCapacity: 140, fullRange: 28, midRange: 70, grassCapacity: 3400, grassRadius: 28 },
}

export type Vegetation = { update: (t: number, camera: T.Camera) => void }

export function plantVegetation(
  scene: T.Scene,
  assets: VegetationAssets,
  settings: () => VegetationPreset,
): Vegetation {
  const places = scatterPlaces()
  const grid = buildGrid(places, 100)
  scene.add(forestImpostors(places, assets))
  const initial = settings()
  const pools = Object.fromEntries(
    ALL_SPECIES.map((species) => {
      const pool = new NearPool(assets[species], initial.nearCapacity, initial.fullRange, initial.midRange)
      for (const mesh of pool.meshes()) scene.add(mesh)
      return [species, pool]
    }),
  ) as Record<Species, NearPool>
  const grass = new GrassField(initial.grassCapacity, initial.grassRadius)
  scene.add(grass.mesh)
  let lastCell = ''
  let nearbyByCell: Place[] = []
  return {
    update(_t, camera) {
      const camXZ: Point = [camera.position.x, camera.position.z]
      grass.update(camXZ)
      const key = cellKey(camXZ, grid.cellSize)
      if (key !== lastCell) {
        lastCell = key
        const [cx, cz] = key.split(',').map(Number)
        nearbyByCell = []
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) nearbyByCell.push(...(grid.cells.get(`${cx + i},${cz + j}`) ?? []))
      }
      for (const species of ALL_SPECIES)
        pools[species].refresh(
          camXZ,
          nearbyByCell.filter((p) => p.species === species),
        )
    },
  }
}

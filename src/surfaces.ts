import * as T from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import {
  float,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture as textureNode,
  transformNormalToView,
  triplanarTexture,
  vec3,
} from 'three/tsl'
import type { Preset } from './presets'

// R3 (docs/v2-spec.md): real CC0 PBR sets for ground, roads, walls and roofs, sampled in world
// space so the code-built geometry in art.ts/world.ts/environment.ts needs no UVs. Sources and
// licences are in CREDITS.md; scripts/fetch-textures.mjs and encode-textures.mjs rebuild
// public/textures/ from them.
export type SurfaceKind =
  | 'asphalt'
  | 'asphaltWorn'
  | 'concrete'
  | 'pavers'
  | 'kerb'
  | 'grass'
  | 'dirt'
  | 'plaster1'
  | 'plaster2'
  | 'plaster3'
  | 'roofSheet'
  | 'roofTile'
// The subset of SurfaceKind that art.ts's batch() can tag a roof mesh's userData.surface with.
export type RoofSurfaceKind = 'roofSheet' | 'roofTile'

const FOLDER: Record<SurfaceKind, string> = {
  asphalt: 'asphalt',
  asphaltWorn: 'asphalt-worn',
  concrete: 'concrete',
  pavers: 'pavers',
  kerb: 'kerb',
  grass: 'grass',
  dirt: 'dirt',
  plaster1: 'plaster-1',
  plaster2: 'plaster-2',
  plaster3: 'plaster-3',
  roofSheet: 'roof-sheet',
  roofTile: 'roof-tile',
}
// Texture repeats per metre of world space (tuned by eye against the reference shots).
const SCALE: Record<SurfaceKind, number> = {
  asphalt: 0.25,
  asphaltWorn: 0.25,
  concrete: 0.32,
  pavers: 0.6,
  kerb: 0.45,
  grass: 0.3,
  dirt: 0.28,
  plaster1: 0.33,
  plaster2: 0.33,
  plaster3: 0.33,
  roofSheet: 0.4,
  roofTile: 0.5,
}
const SIZE_FOR_PRESET: Record<Preset, '512' | '1k' | '2k'> = {
  low: '512',
  medium: '1k',
  high: '2k',
  ultra: '2k',
}
// Nearest/most visible surfaces first, so the flat-colour -> textured swap starts with what the
// player is already looking at (the spec's streaming-by-priority rule).
const LOAD_ORDER: SurfaceKind[] = [
  'asphalt',
  'grass',
  'concrete',
  'asphaltWorn',
  'dirt',
  'pavers',
  'kerb',
  'plaster1',
  'plaster2',
  'plaster3',
  'roofTile',
  'roofSheet',
]

type MapSet = { albedo: T.CompressedTexture; normal: T.CompressedTexture; roughness: T.CompressedTexture }
const ready = new Map<SurfaceKind, MapSet>()
const waiting = new Map<SurfaceKind, Array<(m: MapSet) => void>>()
let loader: KTX2Loader | undefined
let anisotropy = 1

export function initSurfaceLoader(renderer: WebGPURenderer) {
  loader = new KTX2Loader()
  loader.setTranscoderPath(`${import.meta.env.BASE_URL}basis/`)
  // KTX2Loader's types expect a WebGLRenderer; WebGPURenderer duck-types the bits it reads
  // (same workaround main.ts/presets.ts already lean on for the WebGPU/WebGL2-fallback split).
  loader.detectSupport(renderer as unknown as T.WebGLRenderer)
  anisotropy = renderer.getMaxAnisotropy()
  return loader
}

function loadTexture(path: string, srgb: boolean) {
  return new Promise<T.CompressedTexture>((resolve, reject) => {
    loader!.load(
      path,
      (tex) => {
        tex.wrapS = tex.wrapT = T.RepeatWrapping
        tex.anisotropy = anisotropy
        if (srgb) tex.colorSpace = T.SRGBColorSpace
        resolve(tex)
      },
      undefined,
      reject,
    )
  })
}

// Streams every set at the preset's size, in priority order, resolving each kind's `onReady`
// callbacks (and therefore the materials already built from it) as it lands. Call once per
// preset change; a later call re-streams at the new size (presets only change via a full
// settings-button reload path today, so sets are never downloaded twice per session).
export async function streamSurfaces(
  renderer: WebGPURenderer,
  scene: T.Scene,
  camera: T.Camera,
  preset: Preset,
) {
  const size = SIZE_FOR_PRESET[preset]
  for (const kind of LOAD_ORDER) {
    const base = `${import.meta.env.BASE_URL}textures/${FOLDER[kind]}`
    const [albedo, normal, roughness] = await Promise.all([
      loadTexture(`${base}/albedo-${size}.ktx2`, true),
      loadTexture(`${base}/normal-${size}.ktx2`, false),
      loadTexture(`${base}/roughness-${size}.ktx2`, false),
    ])
    const maps = { albedo, normal, roughness }
    ready.set(kind, maps)
    waiting.get(kind)?.forEach((cb) => cb(maps))
    waiting.delete(kind)
    // Pre-warm the pipeline for the materials this just updated, off the render path, so the
    // first frame that actually draws them doesn't stall on shader compilation.
    await renderer.compileAsync(scene, camera)
  }
}

function onReady(kind: SurfaceKind, cb: (m: MapSet) => void) {
  const maps = ready.get(kind)
  if (maps) return cb(maps)
  if (!waiting.has(kind)) waiting.set(kind, [])
  waiting.get(kind)!.push(cb)
}

// Two world-space projections, picked per surface. Walls and roofs are code-built box geometry
// with no meaningful UVs and faces on every axis, so they need the full 3-plane triplanar blend.
// Ground and roads are near-flat (normal ~= up almost everywhere), so a single top-down sample is
// visually the same for a third of the cost — measured with scripts' own `?benchrun`, the
// all-triplanar first draft added ~9ms/frame here (well over budget); this got it back down.
// `any`, as in environment.ts's sky(): TSL's node types don't track a Fn graph this deep.
type Project = (tex: T.Texture, scale: number) => any
const triplanar: Project = (tex, scale) =>
  triplanarTexture(textureNode(tex), null, null, float(scale), positionWorld, normalWorld)
const planar: Project = (tex, scale) => textureNode(tex, positionWorld.xz.mul(scale))
// Walls are vertical box faces, so their geometric normal never has a meaningful Y component —
// the triplanar blend's Y-axis plane would always weight to ~0, so it's dropped here rather than
// sampled and thrown away; one fewer fetch per map, on the surface with the most screen coverage.
const biplanar: Project = (tex, scale) => {
  const bf = normalWorld.abs().xz.toVar()
  const w = bf.div(bf.x.add(bf.y).max(0.0001))
  return textureNode(tex, positionWorld.yz.mul(scale))
    .mul(w.x)
    .add(textureNode(tex, positionWorld.xy.mul(scale)).mul(w.y))
}

// Same decoded-normal sample at every triplanar axis (we reuse one texture for X/Y/Z), so a
// correct per-axis tangent rotation would buy little here; box geometry is almost always
// single-axis-dominant anyway (blending across axes only happens at slopes), so the sample is
// just folded in as a world-space offset around the geometric normal.
function bumpedNormal(project: Project, normalTex: T.Texture, scale: number) {
  const offset = project(normalTex, scale).rgb.mul(2).sub(1)
  return transformNormalToView(normalWorld.add(vec3(offset.x, offset.y, offset.z.sub(1))).normalize())
}

function applySingle(material: T.MeshStandardMaterial, kind: SurfaceKind, project: Project) {
  const scale = SCALE[kind]
  onReady(kind, ({ albedo, normal, roughness }) => {
    material.colorNode = project(albedo, scale)
    material.normalNode = bumpedNormal(project, normal, scale)
    material.roughnessNode = project(roughness, scale).r
    material.needsUpdate = true
  })
}

// Blends two sets' albedo by a large-scale world-space noise field (patches tens of metres
// across), so neither tiles visibly from the air; normal/roughness stay on the base set to keep
// this to 2 samples instead of 3. `patchScale` is the noise frequency, in cycles/metre.
function applyBlended(
  material: T.MeshStandardMaterial,
  base: SurfaceKind,
  variant: SurfaceKind,
  patchScale: number,
  project: Project,
) {
  const scale = SCALE[base]
  onReady(base, (a) =>
    onReady(variant, (b) => {
      const w = smoothstep(-0.2, 0.2, mx_noise_float(positionWorld.xz.mul(patchScale)))
      material.colorNode = mix(project(a.albedo, scale), project(b.albedo, SCALE[variant]), w)
      material.normalNode = bumpedNormal(project, a.normal, scale)
      material.roughnessNode = project(a.roughness, scale).r
      material.needsUpdate = true
    }),
  )
}

// `color` is only ever seen before the real texture streams in (colorNode fully replaces it once
// set) — picked to match the flat colour each surface used pre-R3, so the first frame looks the
// same as today, per the spec's streaming rule.
function surfaceMaterial(color: number) {
  return new T.MeshStandardMaterial({ color, roughness: 1 })
}

// Singletons: one shared material per role, reused by every mesh of that role (ground tiles,
// every cell's merged building walls, every cell's instanced roofs, ...). Reactive assignment
// via onReady() above means it doesn't matter whether a mesh is built before or after its set
// has streamed in — it gets textured the moment the set (and, for blends, both sets) are ready.
const ground = surfaceMaterial(0x838248)
applyBlended(ground, 'grass', 'dirt', 0.05, planar)

const roadAsphalt = surfaceMaterial(0x5a5855)
applyBlended(roadAsphalt, 'asphalt', 'asphaltWorn', 0.015, planar)
const roadCycle = surfaceMaterial(0x9c6050)
applySingle(roadCycle, 'pavers', planar)
const roadFootpath = surfaceMaterial(0xb09d78)
applySingle(roadFootpath, 'concrete', planar)
const parking = surfaceMaterial(0x797570)
applySingle(parking, 'kerb', planar)

// vertexColors carries the per-building/per-street tint (art.ts's batch() bakes each building's
// picked colour into this attribute); flatShading matches the pre-R3 buildings material.
const wallBase = () => new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
const plasters = [wallBase(), wallBase(), wallBase()]
applySingle(plasters[0], 'plaster1', biplanar)
applySingle(plasters[1], 'plaster2', biplanar)
applySingle(plasters[2], 'plaster3', biplanar)

const roofs: Record<RoofSurfaceKind, T.MeshStandardMaterial> = {
  // White: the instance colour (house()'s picked roof colour) multiplies in regardless of
  // colorNode, same as the plasters' vertexColors above, so white is the identity fallback.
  roofSheet: surfaceMaterial(0xffffff),
  roofTile: surfaceMaterial(0xffffff),
}
applySingle(roofs.roofSheet, 'roofSheet', triplanar)
applySingle(roofs.roofTile, 'roofTile', triplanar)

export function groundMaterial() {
  return ground
}
export type RoadKind = 'asphalt' | 'cycle' | 'footpath'
export function roadMaterial(kind: RoadKind) {
  return kind === 'asphalt' ? roadAsphalt : kind === 'cycle' ? roadCycle : roadFootpath
}
export function parkingMaterial() {
  return parking
}
// Picked per building cluster (art.ts's batch() keys walls by a 96m cell) rather than per
// building, since a cell's walls are merged into one draw call sharing one material — a stable
// hash of the cell key keeps the same cluster on the same plaster across reloads.
export function wallMaterial(clusterKey: string) {
  let h = 0
  for (let i = 0; i < clusterKey.length; i++) h = (Math.imul(h, 31) + clusterKey.charCodeAt(i)) | 0
  return plasters[(h >>> 0) % plasters.length]
}
export function roofMaterial(kind: RoofSurfaceKind) {
  return roofs[kind]
}

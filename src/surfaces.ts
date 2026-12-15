import * as T from 'three'
import { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import {
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture as textureNode,
  transformNormalToView,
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
// No 2k tier: High/Ultra share the 1k set (an external host can add a 2k tier back later without
// touching this file's shape — only this map and encode-textures.mjs would grow a size).
const SIZE_FOR_PRESET: Record<Preset, '512' | '1k'> = { low: '512', medium: '1k', high: '1k', ultra: '1k' }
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

// A 1x1 placeholder, so every material's colorNode/normalNode/roughnessNode is built exactly
// once, synchronously, before the material is ever used. Swapping it out later for a real KTX2
// texture is just a `.value` write on the same node (see `slot` below) — NOT a `material.colorNode
// = ...` reassignment. That distinction matters: reassigning colorNode/normalNode after a material
// has already rendered once needs `material.needsUpdate = true` to take effect, and that rebuild
// silently breaks the material's shadow-receiving (confirmed by bisecting: a material that's never
// rebuilt keeps correct shadows; the same material does not, with nothing else different). Building
// the full node graph up front with a swappable placeholder sidesteps the rebuild entirely.
function solidTexture(r: number, g: number, b: number, srgb: boolean) {
  const tex = new T.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, T.RGBAFormat)
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}
const FLAT_NORMAL = solidTexture(128, 128, 255, false)
const DEFAULT_ROUGHNESS = solidTexture(230, 230, 230, false)

// `.sample(uv)` clones the node but keeps reading `.value` off the original (its `referenceNode`),
// so writing `slot.set(tex)` below updates every sampled use of it at once, with no rebuild.
type Slot = { node: any; set: (tex: T.Texture) => void }
function slot(placeholder: T.Texture): Slot {
  const node: any = textureNode(placeholder)
  return { node, set: (tex) => (node.value = tex) }
}

// Ground and roads are near-flat (normal ~= up almost everywhere) and roof slopes in this game are
// gentle, so a single top-down sample reads fine on all of them for a third the cost of a full
// triplanar blend — measured with the repo's own `?benchrun`, an all-triplanar first draft added
// ~9ms/frame here (well over budget).
type Project = (base: Slot, scale: number) => any // `any`, as in environment.ts's sky(): TSL's node types don't track a Fn graph this deep.
const planar: Project = (base, scale) => base.node.sample(positionWorld.xz.mul(scale))
// Walls are vertical box faces, so their geometric normal never has a meaningful Y component —
// biplanar (X- and Z-facing planes only) drops the always-zero third term, on the surface with the
// most screen coverage.
const biplanar: Project = (base, scale) => {
  const bf = normalWorld.abs().xz.toVar()
  const w = bf.div(bf.x.add(bf.y).max(0.0001))
  return base.node
    .sample(positionWorld.yz.mul(scale))
    .mul(w.x)
    .add(base.node.sample(positionWorld.xy.mul(scale)).mul(w.y))
}

// Top-down (planar) tangent frame: U=world X, V=world Z, so the normal map's R/G/B channels
// perturb X/Z/Y respectively.
function bumpedNormal(project: Project, normal: Slot, scale: number) {
  const offset = project(normal, scale).rgb.mul(2).sub(1)
  return transformNormalToView(normalWorld.add(vec3(offset.x, offset.z.sub(1), offset.y)).normalize())
}

function buildSingle(
  color: number,
  kind: SurfaceKind,
  project: Project,
  opts: { tint?: number; vertexColors?: boolean; flatShading?: boolean } = {},
) {
  const albedo = slot(solidTexture((color >> 16) & 255, (color >> 8) & 255, color & 255, true))
  const normal = slot(FLAT_NORMAL)
  const roughness = slot(DEFAULT_ROUGHNESS)
  const scale = SCALE[kind]
  const material = new MeshStandardNodeMaterial({ roughness: 1, ...opts })
  const albedoNode = project(albedo, scale)
  material.colorNode = opts.tint ? albedoNode.mul(opts.tint) : albedoNode
  material.normalNode = bumpedNormal(project, normal, scale)
  material.roughnessNode = project(roughness, scale).r
  onReady(kind, (m) => {
    albedo.set(m.albedo)
    normal.set(m.normal)
    roughness.set(m.roughness)
  })
  return material
}

// Blends two sets' albedo by a large-scale world-space noise field (patches tens of metres
// across), so neither tiles visibly from the air; normal/roughness stay on the base set to keep
// this to 2 samples instead of 3. `patchScale` is the noise frequency, in cycles/metre. Both
// albedo placeholders start at `color` (the pre-load flat colour), so the blend is invisible until
// the real textures arrive.
function buildBlended(
  color: number,
  base: SurfaceKind,
  variant: SurfaceKind,
  patchScale: number,
  project: Project,
  tint?: number,
) {
  const rgb: [number, number, number] = [(color >> 16) & 255, (color >> 8) & 255, color & 255]
  const albedoBase = slot(solidTexture(...rgb, true))
  const albedoVariant = slot(solidTexture(...rgb, true))
  const normal = slot(FLAT_NORMAL)
  const roughness = slot(DEFAULT_ROUGHNESS)
  const scaleBase = SCALE[base]
  const material = new MeshStandardNodeMaterial({ roughness: 1 })
  const w = smoothstep(-0.2, 0.2, mx_noise_float(positionWorld.xz.mul(patchScale)))
  const albedoNode = mix(project(albedoBase, scaleBase), project(albedoVariant, SCALE[variant]), w)
  material.colorNode = tint ? albedoNode.mul(tint) : albedoNode
  material.normalNode = bumpedNormal(project, normal, scaleBase)
  material.roughnessNode = project(roughness, scaleBase).r
  onReady(base, (m) => {
    albedoBase.set(m.albedo)
    normal.set(m.normal)
    roughness.set(m.roughness)
  })
  onReady(variant, (m) => albedoVariant.set(m.albedo))
  return material
}

// Singletons: one shared material per role, reused by every mesh of that role (ground tiles,
// every cell's merged building walls, every cell's instanced roofs, ...), built once up front (see
// the comment on `solidTexture`) so streamed-in textures only ever update a texture `.value`, never
// the material's node graph.
const ground = buildBlended(0x838248, 'grass', 'dirt', 0.05, planar)
// Real asphalt reads lighter than the old flat tint once lit; darkened back down for contrast
// against pavements and kerbs (ambientCG's source photo is a sunnier grey than this game's asphalt).
const roadAsphalt = buildBlended(0x5a5855, 'asphalt', 'asphaltWorn', 0.015, planar, 0.33)
const roadCycle = buildSingle(0x9c6050, 'pavers', planar)
const roadFootpath = buildSingle(0xb09d78, 'concrete', planar)
const parking = buildSingle(0x797570, 'kerb', planar)

// vertexColors carries the per-building/per-street tint (art.ts's batch() bakes each building's
// picked colour into this attribute); flatShading matches the pre-R3 buildings material. White
// base colour: vertex colour multiplies in regardless of colorNode, so white is the identity.
const plasters = [
  buildSingle(0xffffff, 'plaster1', biplanar, { vertexColors: true, flatShading: true }),
  buildSingle(0xffffff, 'plaster2', biplanar, { vertexColors: true, flatShading: true }),
  buildSingle(0xffffff, 'plaster3', biplanar, { vertexColors: true, flatShading: true }),
]

// White: the instance colour (house()'s picked roof colour) multiplies in regardless of colorNode,
// same as the plasters above. Planar, like ground/roads: this game's roof slopes are gentle enough
// that a top-down sample reads fine, and it's cheaper than the walls' own biplanar.
const roofs: Record<RoofSurfaceKind, MeshStandardNodeMaterial> = {
  roofSheet: buildSingle(0xffffff, 'roofSheet', planar),
  roofTile: buildSingle(0xffffff, 'roofTile', planar),
}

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

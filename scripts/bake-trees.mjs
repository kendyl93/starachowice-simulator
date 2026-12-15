// Bakes ez-tree's procedural branch/leaf geometry to Meshopt-compressed glTF,
// once, at build time. `Tree.generate()` is a synchronous CPU loop (a few ms
// per tree); baking means paying that cost here instead of on every page
// load or in a worker, so runtime cost is just decoding a compressed mesh
// buffer, same as any other streamed asset (see the R4 PR body for the
// load-time-vs-bake comparison). Bark/leaf textures are not baked in: ez-tree
// ships them for its own demo app under an unclear licence (texturecan.com),
// so src/vegetation.ts paints the baked geometry with its own procedural
// canvas textures instead, matching every other texture in this game.
import { mkdir, writeFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

// ez-tree's module eagerly loads its bundled bark/leaf textures via
// THREE.TextureLoader on import (we never use them - see above), so it needs
// just enough of a DOM shim to no-op instead of crashing under plain Node.
const stubElement = () => ({
  style: {},
  addEventListener() {},
  removeEventListener() {},
  setAttribute() {},
  getContext: () => null,
  src: '',
})
globalThis.document = { createElementNS: stubElement, createElement: stubElement }
// GLTFExporter's binary path reads its merged Blob back through a FileReader;
// Node has no FileReader, but its Blob already has arrayBuffer() natively.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result
      this.onloadend?.()
    })
  }
}
const { Tree, TreeType, LeafType } = await import('@dgreenheck/ez-tree')

const force = { direction: { x: 0, y: 1, z: 0 }, strength: 0.01 }
// Tuned down hard from ez-tree's own defaults (a default Oak preset runs to
// ~25k triangles): full LOD lands around 1.2-2.5k tris, mid around 0.2-0.4k,
// well inside the per-tree slice of the 2.5ms / 150-draw-call budget once
// instanced (see docs/v2-spec.md's Performance section).
const SPECIES = {
  pine: {
    type: TreeType.Evergreen,
    branch: {
      levels: 2,
      angle: { 1: 40, 2: 40 },
      children: { 0: 9, 1: 5 },
      gnarliness: { 0: 0.05, 1: 0.1, 2: 0.1 },
      length: { 0: 11, 1: 2.6, 2: 1.2 },
      radius: { 0: 0.4, 1: 0.14, 2: 0.08 },
      sections: { 0: 4, 1: 3, 2: 3 },
      segments: { 0: 6, 1: 4, 2: 3 },
      start: { 1: 0.4, 2: 0.3 },
      taper: { 0: 0.7, 1: 0.7, 2: 0.7 },
      twist: { 0: 0, 1: 0, 2: 0 },
      force,
    },
    bark: { tint: 0x8a7158 },
    leaves: {
      type: LeafType.Pine,
      billboard: 'double',
      count: 1,
      size: 0.9,
      sizeVariance: 0.3,
      start: 0,
      angle: 10,
      alphaTest: 0.5,
      tint: 0x3c4f30,
    },
  },
  birch: {
    type: TreeType.Deciduous,
    branch: {
      levels: 2,
      angle: { 1: 45, 2: 55 },
      children: { 0: 5, 1: 3 },
      gnarliness: { 0: 0.15, 1: 0.25, 2: 0.3 },
      length: { 0: 11, 1: 3.5, 2: 1.5 },
      radius: { 0: 0.3, 1: 0.14, 2: 0.1 },
      sections: { 0: 5, 1: 4, 2: 3 },
      segments: { 0: 6, 1: 5, 2: 4 },
      start: { 1: 0.4, 2: 0.3 },
      taper: { 0: 0.7, 1: 0.7, 2: 0.7 },
      twist: { 0: 0, 1: 0, 2: 0 },
      force,
    },
    bark: { tint: 0xe8e2d6 },
    leaves: {
      type: LeafType.Aspen,
      billboard: 'double',
      count: 1,
      size: 1.1,
      sizeVariance: 0.5,
      start: 0,
      angle: 10,
      alphaTest: 0.5,
      tint: 0xb9c35a,
    },
  },
  linden: {
    type: TreeType.Deciduous,
    branch: {
      levels: 2,
      angle: { 1: 55, 2: 50 },
      children: { 0: 8, 1: 5 },
      gnarliness: { 0: 0.15, 1: 0.25, 2: 0.3 },
      length: { 0: 7.5, 1: 4, 2: 1.8 },
      radius: { 0: 0.5, 1: 0.26, 2: 0.2 },
      sections: { 0: 5, 1: 4, 2: 3 },
      segments: { 0: 6, 1: 5, 2: 4 },
      start: { 1: 0.4, 2: 0.3 },
      taper: { 0: 0.7, 1: 0.7, 2: 0.7 },
      twist: { 0: 0, 1: 0, 2: 0 },
      force,
    },
    bark: { tint: 0x9a8f7c },
    leaves: {
      type: LeafType.Ash,
      billboard: 'double',
      count: 2,
      size: 1.3,
      sizeVariance: 0.4,
      start: 0,
      angle: 10,
      alphaTest: 0.5,
      tint: 0x6f8a3d,
    },
  },
  oak: {
    type: TreeType.Deciduous,
    branch: {
      levels: 2,
      angle: { 1: 60, 2: 55 },
      children: { 0: 7, 1: 4 },
      gnarliness: { 0: 0.25, 1: 0.3, 2: 0.3 },
      length: { 0: 8, 1: 4.5, 2: 2 },
      radius: { 0: 0.6, 1: 0.32, 2: 0.26 },
      sections: { 0: 5, 1: 4, 2: 3 },
      segments: { 0: 6, 1: 5, 2: 4 },
      start: { 1: 0.4, 2: 0.3 },
      taper: { 0: 0.7, 1: 0.7, 2: 0.7 },
      twist: { 0: 0, 1: 0, 2: 0 },
      force,
    },
    bark: { tint: 0x7d6a52 },
    leaves: {
      type: LeafType.Oak,
      billboard: 'double',
      count: 1,
      size: 1.5,
      sizeVariance: 0.6,
      start: 0,
      angle: 10,
      alphaTest: 0.5,
      tint: 0x5a6b2e,
    },
  },
  maple: {
    type: TreeType.Deciduous,
    branch: {
      levels: 2,
      angle: { 1: 52, 2: 50 },
      children: { 0: 7, 1: 5 },
      gnarliness: { 0: 0.15, 1: 0.25, 2: 0.3 },
      length: { 0: 7.8, 1: 4, 2: 1.8 },
      radius: { 0: 0.5, 1: 0.27, 2: 0.2 },
      sections: { 0: 5, 1: 4, 2: 3 },
      segments: { 0: 6, 1: 5, 2: 4 },
      start: { 1: 0.4, 2: 0.3 },
      taper: { 0: 0.7, 1: 0.7, 2: 0.7 },
      twist: { 0: 0, 1: 0, 2: 0 },
      force,
    },
    bark: { tint: 0x8c7a5c },
    leaves: {
      type: LeafType.Ash,
      billboard: 'double',
      count: 2,
      size: 1.3,
      sizeVariance: 0.5,
      start: 0,
      angle: 10,
      alphaTest: 0.5,
      tint: 0xa85a2e,
    },
  },
}
const VARIANTS = 3

// A reduced recursion depth and fewer sections/segments per level: a genuine
// lower-poly regeneration from the same preset, not a decimated full mesh, so
// each LOD stays a clean manifold without needing a mesh simplifier.
function midOptions(full) {
  const mid = structuredClone(full)
  mid.branch.levels = Math.max(1, full.branch.levels - 1)
  for (let level = 0; level <= mid.branch.levels; level++) {
    mid.branch.sections[level] = Math.max(3, full.branch.sections[level] - 1)
    mid.branch.segments[level] = Math.max(3, full.branch.segments[level] - 1)
  }
  mid.leaves.size *= 1.3
  return mid
}

function buildTree(options, seed) {
  const tree = new Tree()
  tree.options.copy({ ...options, seed })
  tree.options.bark.textured = false
  tree.generate()
  // ez-tree's leaf material always carries a `map` (no "textured" toggle like
  // bark has), pointing at an Image our DOM stub left empty; swap in plain,
  // texture-less materials so the exporter has real geometry only to write -
  // src/vegetation.ts paints both meshes with its own materials at runtime.
  tree.branchesMesh.name = 'branches'
  tree.branchesMesh.material = new T.MeshStandardMaterial()
  tree.branchesMesh.castShadow = tree.branchesMesh.receiveShadow = true
  tree.leavesMesh.name = 'leaves'
  tree.leavesMesh.material = new T.MeshStandardMaterial()
  tree.leavesMesh.castShadow = true
  return tree
}

const exporter = new GLTFExporter()
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  .setLogger(new Logger(Logger.Verbosity.WARN))

async function bakeGLB(tree) {
  const arrayBuffer = await exporter.parseAsync(tree, { binary: true, truncateDrawRange: true })
  const document = await io.readBinary(new Uint8Array(arrayBuffer))
  await document.transform(meshopt({ encoder: MeshoptEncoder }))
  return io.writeBinary(document)
}

const outDir = new URL('../public/trees/', import.meta.url)
await mkdir(outDir, { recursive: true })

const manifest = {}
for (const [species, full] of Object.entries(SPECIES)) {
  const mid = midOptions(full)
  const variants = []
  for (let v = 0; v < VARIANTS; v++) {
    const seed = v * 97 + 1
    const fullTree = buildTree(full, seed)
    const box = new T.Box3().setFromObject(fullTree)
    const files = {}
    for (const [lod, options, tree] of [
      ['full', full, fullTree],
      ['mid', mid, buildTree(mid, seed)],
    ]) {
      const triangles = (tree.branchesMesh.geometry.index.count + tree.leavesMesh.geometry.index.count) / 3
      const glb = await bakeGLB(tree)
      const file = `${species}-${v}-${lod}.glb`
      await writeFile(new URL(file, outDir), glb)
      files[lod] = { file, triangles, bytes: glb.byteLength }
    }
    variants.push({
      seed,
      height: Math.round((box.max.y - box.min.y) * 100) / 100,
      radius: Math.round(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.5 * 100) / 100,
      lods: files,
    })
  }
  manifest[species] = { variants }
}

await writeFile(
  new URL('../src/trees.generated.json', import.meta.url),
  JSON.stringify(manifest, null, 2) + '\n',
)

let totalBytes = 0,
  totalTris = 0
for (const { variants } of Object.values(manifest))
  for (const { lods } of variants)
    for (const { bytes, triangles } of Object.values(lods)) {
      totalBytes += bytes
      totalTris += triangles
    }
console.log(
  `baked ${Object.keys(manifest).length} species x ${VARIANTS} variants x 2 LODs ` +
    `(${(totalBytes / 1024).toFixed(0)} KB, ${totalTris} triangles total)`,
)

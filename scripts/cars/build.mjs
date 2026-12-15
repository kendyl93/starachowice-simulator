// Rebuilds public/models/cars/*.glb from the five source models in scripts/cars/sources/.
// Re-run with `npm run cars:build` whenever a source model or this script changes — nothing
// under public/models/cars/ should be hand-edited.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import {
  cloneDocument,
  dedup,
  getBounds,
  meshopt,
  prune,
  simplify,
  unpartition,
  weld,
} from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { mkdir, writeFile } from 'node:fs/promises'
import {
  addBox,
  centreWheelOnHub,
  findNode,
  mergeMaterials,
  renameNode,
  rotateY,
  scaleNode,
  splitWheelPair,
  triangleCount,
  worldSize,
} from './lib.mjs'

await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const OUT = new URL('../../public/models/cars/', import.meta.url)
await mkdir(OUT, { recursive: true })

// Quaternius's two models share one rig convention: a lone body node plus three sibling wheel
// nodes (one merging both rear wheels), everything already at 1:1 scale, front = +Z.
function quaterniusFixups(doc, { bodyNode, paint, frontLeft, frontRight, backPair }) {
  mergeMaterials(doc, [paint], 'paint')
  mergeMaterials(doc, ['Windows'], 'glass')
  // The city car has a leftover unnamed-interior slot ("Material.007") the SUV doesn't; folding
  // it in here is a no-op for models that lack it.
  mergeMaterials(doc, ['Black', 'Grey', 'Material.007'], 'trim')
  mergeMaterials(doc, ['Headlights'], 'headlight')
  mergeMaterials(doc, ['TailLights'], 'taillight')
  renameNode(doc, frontLeft, 'wheel_fl')
  renameNode(doc, frontRight, 'wheel_fr')
  const scene = doc.getRoot().listScenes()[0]
  // Positive local X is the left side in this rig (matches the front wheels' own naming).
  splitWheelPair(doc, findNode(doc, backPair), scene, { leftName: 'wheel_rl', rightName: 'wheel_rr' })
  // The four wheel nodes are scene-level siblings of the body, not its children — give every
  // one of them a parent so a single node carries the model's scale instead of five.
  const root = doc.createNode('root')
  for (const node of [...scene.listChildren()]) {
    scene.removeChild(node)
    root.addChild(node)
  }
  scene.addChild(root)
  for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) centreWheelOnHub(findNode(doc, name))
  return root
}

// The two Lousberg models (hatchback, stationwagon) are a single untextured-split body mesh
// plus four correctly-named wheel meshes — CC0, but with none of the glass/light geometry the
// brief wants, so greenhouse and lamp boxes are authored here from scratch. Sized as fractions
// of the body's own post-scale length, same proportions `src/traffic.ts`'s procedural builders
// use for comparable cars.
function lousbergFixups(doc, { bodyNode, length, greenhouseEnd }) {
  mergeMaterials(doc, ['citybits_texture'], 'paint')
  // Unlike the Quaternius/van rigs, this source model has no separate wheel material at all —
  // body and wheels share the one merged 'paint' slot above, so without this the wheels render
  // in the car's own paint colour and all but vanish against the wheel arch's shadow.
  const trim = doc.createMaterial('trim').setBaseColorFactor([0.07, 0.07, 0.08, 1]).setRoughnessFactor(0.6)
  for (const side of ['front_left', 'rear_left', 'front_right', 'rear_right']) {
    const to = {
      front_left: 'wheel_fl',
      rear_left: 'wheel_rl',
      front_right: 'wheel_fr',
      rear_right: 'wheel_rr',
    }[side]
    renameNode(doc, `${bodyNode}_wheel_${side}`, to)
    centreWheelOnHub(findNode(doc, to))
    for (const prim of findNode(doc, to).getMesh().listPrimitives()) prim.setMaterial(trim)
  }
  const root = findNode(doc, bodyNode)
  const glass = doc.createMaterial('glass').setBaseColorFactor([0.1, 0.16, 0.2, 0.35]).setAlphaMode('BLEND')
  const headlight = doc
    .createMaterial('headlight')
    .setBaseColorFactor([0.9, 0.92, 0.85, 1])
    .setEmissiveFactor([3, 2.8, 2.2])
  const taillight = doc
    .createMaterial('taillight')
    .setBaseColorFactor([0.5, 0.05, 0.03, 1])
    .setEmissiveFactor([3, 0.15, 0.08])
  // Local units here are the body's own pre-scale ones (same ones its wheel meshes already use).
  // The root already carries the source's own baked scale (FBX cm→m, ×100) — fold in the extra
  // factor the main loop is about to apply on top, so a world-metre spec divides out the *total*
  // scale this model will finish at, not just the delta.
  const finalScale = root.getScale()[2] * (length / worldSize(doc).size[2])
  // FBX2glTF bakes a Z-up→Y-up fix as a -90°-about-X rotation directly on this body node, so a
  // (height, forward) offset I actually want in the final scene has to be handed to addBox as
  // local (y, z) = (-forward, height) — this node's own rotation, not addBox, puts it back.
  const at = (x, height, forward) => [x / finalScale, -forward / finalScale, height / finalScale]
  const extent = (hx, hHeight, hForward) => [hx / finalScale, hForward / finalScale, hHeight / finalScale]
  addBox(
    doc,
    root,
    'glass',
    glass,
    at(0, 1.05, (greenhouseEnd - 0.55) / 2),
    extent(0.78, 0.22, greenhouseEnd / 2 + 0.3),
  )
  // This rig's own wheel_fl/fr sit at +Z (matching the file's +Z-front convention), so the
  // headlight belongs at +Z (front) and the taillight at -Z (rear) — the reverse of what the
  // offsets below might suggest at a glance.
  for (const side of [-1, 1]) {
    addBox(
      doc,
      root,
      'headlight',
      headlight,
      at(side * 0.62, 0.58, length / 2 - 0.14),
      extent(0.18, 0.1, 0.03),
    )
    addBox(
      doc,
      root,
      'taillight',
      taillight,
      at(side * 0.62, 0.6, -length / 2 + 0.1),
      extent(0.16, 0.14, 0.03),
    )
  }
  return root
}

function vanFixups(doc) {
  mergeMaterials(doc, ['bodywork'], 'paint')
  mergeMaterials(doc, ['plastic', 'details', 'back_plate.001', 'front_plate', 'wheel', 'kidney'], 'trim')
  mergeMaterials(doc, ['front_lights', 'front_lights_down'], 'headlight')
  mergeMaterials(doc, ['back_lights'], 'taillight')
  renameNode(doc, 'wheel_front_left', 'wheel_fl')
  renameNode(doc, 'wheel_back_left', 'wheel_rl')
  renameNode(doc, 'wheel_front_right', 'wheel_fr')
  renameNode(doc, 'wheel_front_right.001', 'wheel_rr')
  const root = findNode(doc, 'Cube')
  // This rig's front wheels sit at the more negative local X, i.e. its own "forward" is -X —
  // rotate +90° about Y so forward becomes +Z, the convention every other model already uses.
  rotateY(root, 90)
  for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) centreWheelOnHub(findNode(doc, name))
  return root
}

const MODELS = [
  {
    name: 'cityCar',
    source: 'city-car.glb',
    targetLength: 3.8,
    fixup: (doc) =>
      quaterniusFixups(doc, {
        bodyNode: 'NormalCar2_Cube.002',
        paint: 'LightBlue',
        frontLeft: 'NormalCar2_FrontLeftWheel_Cylinder.015',
        frontRight: 'NormalCar2_FrontRightWheel_Cylinder.016',
        backPair: 'NormalCar2_BackWheels_Cylinder.003',
      }),
  },
  {
    name: 'suv',
    source: 'suv.glb',
    targetLength: 4.4,
    fixup: (doc) =>
      quaterniusFixups(doc, {
        bodyNode: 'SUV_Cube',
        paint: 'White',
        frontLeft: 'SUV_FrontLeftWheel_Cylinder.010',
        frontRight: 'SUV_FrontRightWheel_Cylinder.005',
        backPair: 'SUV_BackWheels_Cylinder.009',
      }),
  },
  {
    name: 'hatchback',
    source: 'hatchback.glb',
    targetLength: 4.2,
    fixup: (doc) => lousbergFixups(doc, { bodyNode: 'car_hatchback', length: 4.2, greenhouseEnd: 0.9 }),
  },
  {
    name: 'estate',
    source: 'estate.glb',
    targetLength: 4.5,
    fixup: (doc) => lousbergFixups(doc, { bodyNode: 'car_stationwagon', length: 4.5, greenhouseEnd: 1.7 }),
  },
  { name: 'van', source: 'van.glb', targetLength: 5.2, fixup: (doc) => vanFixups(doc) },
]

// Hub position of a named wheel node, in metres, after every fixup above has run.
function wheelHub(doc, name) {
  const n = findNode(doc, name)
  return n.getWorldTranslation()
}

const report = []
for (const cfg of MODELS) {
  const doc = await io.read(new URL(`sources/${cfg.source}`, import.meta.url).pathname)
  const root = cfg.fixup(doc)
  // Every fixup above (including the van's +90° rotation) leaves the model facing +Z.
  const before = worldSize(doc).size[2]
  scaleNode(root, cfg.targetLength / before)

  await doc.transform(weld(), dedup(), prune())

  const lod0Tris = triangleCount(doc)
  const lod1Doc = cloneDocument(doc)
  if (lod0Tris > 2500) {
    await lod1Doc.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, 4000 / lod0Tris), error: 0.01 }),
    )
  }
  const lod1Tris = triangleCount(lod1Doc)

  await doc.transform(meshopt({ encoder: MeshoptEncoder }), unpartition())
  await lod1Doc.transform(meshopt({ encoder: MeshoptEncoder }), unpartition())

  const lod0Path = new URL(`${cfg.name}.glb`, OUT)
  const lod1Path = new URL(`${cfg.name}-lod1.glb`, OUT)
  await writeFile(lod0Path, await io.writeBinary(doc))
  await writeFile(lod1Path, await io.writeBinary(lod1Doc))

  const size = worldSize(doc).size
  const front = wheelHub(doc, 'wheel_fl')
  const rear = wheelHub(doc, 'wheel_rl')
  const left = wheelHub(doc, 'wheel_fl')
  const right = wheelHub(doc, 'wheel_fr')
  report.push({
    name: cfg.name,
    lod0Tris,
    lod1Tris,
    size: size.map((v) => +v.toFixed(3)),
    wheelbase: +Math.hypot(front[0] - rear[0], front[2] - rear[2]).toFixed(3),
    track: +Math.hypot(left[0] - right[0], left[2] - right[2]).toFixed(3),
  })
}

console.table(report)

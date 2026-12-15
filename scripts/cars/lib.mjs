// Shared helpers for scripts/cars/build.mjs. All geometry math assumes the glTF convention
// (Y up, right-handed); car models face +Z unless a model's own rig faces another axis, in
// which case the per-model config rotates it to match before anything else runs.
import { getBounds } from '@gltf-transform/functions'

export function findNode(doc, name) {
  for (const n of doc.getRoot().listNodes()) if (n.getName() === name) return n
  throw new Error(`node not found: ${name}`)
}

export function renameNode(doc, oldName, newName) {
  findNode(doc, oldName).setName(newName)
}

function quatMul([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

// Rotates this node an extra `deg` degrees about the parent's Y axis, composed on top of
// whatever rotation it already carries (FBX2glTF bakes a Z-up→Y-up fix into these root nodes,
// so overwriting it outright would tip the model onto its side).
export function rotateY(node, deg) {
  const h = (deg * Math.PI) / 360
  node.setRotation(quatMul([0, Math.sin(h), 0, Math.cos(h)], node.getRotation()))
}

// Multiplies every attribute accessor shared only by this node's own mesh by an extra uniform
// scale, on top of whatever scale the node already carries — the brief's "real model
// measurements" come from this final, combined scale.
export function scaleNode(node, factor) {
  node.setScale(node.getScale().map((s) => s * factor))
}

// World-space bounding box size, for picking scale factors and reporting final dimensions.
export function worldSize(doc) {
  const { min, max } = getBounds(doc.getRoot().listScenes()[0])
  return { min, max, size: max.map((v, i) => v - min[i]) }
}

// Renames every material in `names` to `canonical`, merging them into a single Material so
// runtime code (and future re-colouring/emissive logic) only has one object per slot to find.
export function mergeMaterials(doc, names, canonical) {
  const all = doc.getRoot().listMaterials()
  const matches = all.filter((m) => names.includes(m.getName()))
  if (!matches.length) return
  const survivor = matches[0]
  survivor.setName(canonical)
  const rest = matches.slice(1)
  for (const prim of doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())) {
    if (rest.includes(prim.getMaterial())) prim.setMaterial(survivor)
  }
  for (const m of rest) m.dispose()
}

// A wheel mesh's local hub: the centroid of its own vertices, in the mesh's own local space
// (before the node's translation/rotation/scale). Good enough for these near-cylindrical wheels.
function localCentroid(mesh) {
  const c = [0, 0, 0]
  let n = 0
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    for (let i = 0; i < pos.getCount(); i++) {
      const v = pos.getElement(i, [])
      c[0] += v[0]
      c[1] += v[1]
      c[2] += v[2]
      n++
    }
  }
  return c.map((v) => v / n)
}

function shiftMeshPositions(mesh, [dx, dy, dz]) {
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const arr = pos.getArray().slice()
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] -= dx
      arr[i + 1] -= dy
      arr[i + 2] -= dz
    }
    pos.setArray(arr)
  }
}

// A local offset in a node's own space lands at `t + linearPartOf(localMatrix) * offset` in the
// parent's space — the translation column (indices 12/13/14) is dropped since it's the origin's
// contribution, already counted in `t`.
function applyLinear(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]
}

// Recentres a wheel node's geometry onto its own hub, so rotating the node spins the wheel in
// place instead of around some off-centre point baked into the source art. A couple of these
// rigs give individual wheels their own small rotation/mirror (not just a translation), so the
// hub offset has to go through the node's full local matrix, not just its scale. The van also
// reuses one mesh on both sides of an axle — shift that shared geometry only once (cached per
// mesh), but still compensate every node that points at it, or the second node ends up off by
// the shift.
const hubCentroids = new WeakMap()
export function centreWheelOnHub(node) {
  const mesh = node.getMesh()
  let centroid = hubCentroids.get(mesh)
  if (!centroid) {
    centroid = localCentroid(mesh)
    shiftMeshPositions(mesh, centroid)
    hubCentroids.set(mesh, centroid)
  }
  const t = node.getTranslation()
  const offset = applyLinear(node.getMatrix(), centroid)
  node.setTranslation([t[0] + offset[0], t[1] + offset[1], t[2] + offset[2]])
}

// Splits a single mesh holding both left and right wheels (Quaternius's rear axle) into two
// standalone meshes, partitioned by local X sign, each re-hosted on its own new node.
export function splitWheelPair(doc, node, parent, { leftName, rightName }) {
  const mesh = node.getMesh()
  const base = node.getTranslation()

  function half(sidePositive) {
    const newMesh = doc.createMesh(sidePositive ? leftName : rightName)
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')
      const indices = prim.getIndices()
      const keepVertex = new Map()
      const newPos = []
      const remap = new Int32Array(pos.getCount()).fill(-1)
      for (let i = 0; i < pos.getCount(); i++) {
        const v = pos.getElement(i, [])
        if (sidePositive !== v[0] >= 0) continue
        remap[i] = newPos.length / 3
        newPos.push(...v)
      }
      const newIndices = []
      const triCount = indices.getCount() / 3
      for (let t = 0; t < triCount; t++) {
        const a = indices.getScalar(t * 3),
          b = indices.getScalar(t * 3 + 1),
          c = indices.getScalar(t * 3 + 2)
        if (remap[a] < 0 || remap[b] < 0 || remap[c] < 0) continue
        newIndices.push(remap[a], remap[b], remap[c])
      }
      if (!newIndices.length) continue
      const posAccessor = doc.createAccessor().setType('VEC3').setArray(new Float32Array(newPos))
      const idxAccessor = doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(newPos.length / 3 > 65535 ? new Uint32Array(newIndices) : new Uint16Array(newIndices))
      const newPrim = doc.createPrimitive().setAttribute('POSITION', posAccessor).setIndices(idxAccessor)
      if (prim.getMaterial()) newPrim.setMaterial(prim.getMaterial())
      newMesh.addPrimitive(newPrim)
    }
    const centroid = localCentroid(newMesh)
    shiftMeshPositions(newMesh, centroid)
    const newNode = doc
      .createNode(sidePositive ? leftName : rightName)
      .setMesh(newMesh)
      .setTranslation([base[0] + centroid[0], base[1] + centroid[1], base[2] + centroid[2]])
    parent.addChild(newNode)
  }
  half(true)
  half(false)
  node.setMesh(null)
  parent.removeChild(node)
  node.dispose()
  mesh.dispose()
}

// A minimal axis-aligned box mesh/primitive, used to author glass/headlight/taillight geometry
// for the two Lousberg models that ship with none at all. 8 verts, hard-edged via duplicated
// corners so normals stay flat per face.
export function addBox(doc, parentNode, name, material, center, half) {
  const [cx, cy, cz] = center,
    [hx, hy, hz] = half
  const corners = []
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) corners.push([cx + sx * hx, cy + sy * hy, cz + sz * hz])
  // 6 faces × 4 corners (indices into the 8-corner cube above), wound outward.
  const faces = [
    [0, 1, 3, 2], // -x
    [4, 6, 7, 5], // +x
    [0, 4, 5, 1], // -y
    [2, 3, 7, 6], // +y
    [0, 2, 6, 4], // -z
    [1, 5, 7, 3], // +z
  ]
  const positions = [],
    indices = []
  for (const face of faces) {
    const base = positions.length / 3
    for (const ci of face) positions.push(...corners[ci])
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions))
  const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices))
  const prim = doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx).setMaterial(material)
  const mesh = doc.createMesh(name).addPrimitive(prim)
  const node = doc.createNode(name).setMesh(mesh)
  parentNode.addChild(node)
  return node
}

export function triangleCount(doc) {
  let tris = 0
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) tris += (prim.getIndices()?.getCount() ?? 0) / 3
  return tris
}

// Bakes six Kenney "Car Kit" models (CC0, https://kenney.nl/assets/car-kit) into src/cars.glb.
//
//   node scripts/cars/build.mjs <path to the unzipped pack>/Models/"GLB format"
//
// What it does to each car, so the game can instance it like the old box cars:
//  - drops the colour texture: every vertex gets its colour baked from the pack's palette;
//  - splits the body into `paint` (the body-colour panels, a grey shade the game tints per car)
//    and `rest` (glass, bumpers, lights, trim);
//  - turns the car round (the pack faces +z, the game faces -z) and stretches it to the footprint
//    of the old box car, keeping the wheel arches round;
//  - stores the four wheels apart from the body (two shared meshes, one per side), so the
//    player's car can steer and spin them.
import { Document, NodeIO } from '@gltf-transform/core'
import { PNG } from 'pngjs'
import { MeshoptSimplifier } from 'meshoptimizer'
import { writeFile } from 'node:fs/promises'

await MeshoptSimplifier.ready
const dir = process.argv[2]
if (!dir) throw new Error('Pass the pack folder: Models/GLB format')

// Wheel radius of every pack car, and the one the game's cars have had so far.
const SRC_WHEEL = 0.3,
  WHEEL = 0.35,
  SW = WHEEL / SRC_WHEEL
// The pack's wheels have ~330 triangles each; four of them would outweigh the whole body, and
// there can be dozens of cars on screen, so they are cut down to this many.
const WHEEL_TRIS = 120
// Half-length of the stretch-free zone around an axle, in pack units.
const ARCH = 0.4
// L and W are the car's length and width in metres: the old collision box minus a little air.
const models = [
  { name: 'sedan', src: 'sedan', L: 4.18, W: 1.8 },
  { name: 'pickup', src: 'truck', L: 5.1, W: 1.96 },
  { name: 'hatch', src: 'hatchback-sports', L: 3.44, W: 1.66 },
  { name: 'coupe', src: 'sedan-sports', L: 4.5, W: 1.9 },
  { name: 'suv', src: 'suv', L: 4.2, W: 1.84 },
  { name: 'van', src: 'van', L: 4.2, W: 1.84 },
]

const io = new NodeIO()
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('cars')

let png
function texel(u, v) {
  const x = Math.min(png.width - 1, Math.max(0, Math.floor(u * png.width)))
  const y = Math.min(png.height - 1, Math.max(0, Math.floor(v * png.height)))
  const i = (y * png.width + x) * 4
  return [lin(png.data[i]), lin(png.data[i + 1]), lin(png.data[i + 2])]
}
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
// The palette is 8 × 4 swatches, each a short gradient.
const swatch = (u, v) => [Math.floor(u * 8), Math.floor(v * 4)]
const brightest = new Map()
function brightestOf([cx, cy]) {
  const key = `${cx},${cy}`
  if (!brightest.has(key)) {
    let best = 0
    const w = png.width / 8,
      h = png.height / 4
    for (let y = cy * h; y < (cy + 1) * h; y += 4)
      for (let x = cx * w; x < (cx + 1) * w; x += 2)
        best = Math.max(best, lum(texel(x / png.width, y / png.height)))
    brightest.set(key, best)
  }
  return brightest.get(key)
}

function accessor(type, array) {
  return doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
}
function meshOf(name, pos, col, idx) {
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(pos)))
    .setAttribute('COLOR_0', accessor('VEC3', new Float32Array(col)))
    .setIndices(accessor('SCALAR', new Uint16Array(idx)))
  return doc.createMesh(name).addPrimitive(prim)
}

// Cuts a mesh down to about `tris` triangles, keeping the colours where the tyre meets the hub.
function simplify(pos, col, idx, tris) {
  // The pack splits vertices for its normals and texture seams, which pins the simplifier; weld
  // them by position first (a welded vertex keeps its first colour).
  const weld = new Map(),
    to = []
  for (let v = 0; v < pos.length / 3; v++) {
    const key = pos
      .slice(v * 3, v * 3 + 3)
      .map((n) => n.toFixed(4))
      .join()
    if (!weld.has(key)) weld.set(key, v)
    to.push(weld.get(key))
  }
  const [kept] = MeshoptSimplifier.simplify(
    new Uint32Array(idx.map((v) => to[v])),
    new Float32Array(pos),
    3,
    tris * 3,
    0.1,
    ['Sparse'],
  )
  const remap = new Map(),
    outPos = [],
    outCol = []
  const out = Array.from(kept, (v) => {
    if (!remap.has(v)) {
      remap.set(v, outPos.length / 3)
      outPos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
      outCol.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2])
    }
    return remap.get(v)
  })
  return [out, outPos, outCol]
}

// Reads one pack mesh as world-space triangles, applying its node's translation.
function read(node) {
  const prim = node.getMesh().listPrimitives()[0]
  const pos = prim.getAttribute('POSITION'),
    uv = prim.getAttribute('TEXCOORD_0'),
    ix = prim.getIndices()
  const t = node.getTranslation()
  const verts = []
  for (let i = 0; i < pos.getCount(); i++) {
    const p = pos.getElement(i, []),
      c = uv.getElement(i, [])
    verts.push({ p: [p[0] + t[0], p[1] + t[1], p[2] + t[2]], uv: c })
  }
  const tris = []
  for (let i = 0; i < ix.getCount(); i += 3)
    tris.push([ix.getScalar(i), ix.getScalar(i + 1), ix.getScalar(i + 2)])
  return { verts, tris }
}

// Wheel meshes: from the sedan, once per side, centred on the axle, scaled and turned round.
const wheelSide = {}
const root = doc.createNode('cars')
scene.addChild(root)

let totalTris = 0
for (const spec of models) {
  const src = await io.read(`${dir}/${spec.src}.glb`)
  png = PNG.sync.read(Buffer.from(src.getRoot().listTextures()[0].getImage()))
  brightest.clear()
  const nodes = src.getRoot().listNodes()
  const body = read(nodes.find((n) => n.getName() === 'body'))
  // The SUV also has a spare wheel on its tailgate; it is left off.
  const wheels = nodes.filter((n) => /^wheel-(front|back)-(left|right)$/.test(n.getName()))

  const zs = body.verts.map((v) => v.p[2]),
    xs = body.verts.map((v) => v.p[0])
  const zmin = Math.min(...zs),
    zmax = Math.max(...zs)
  const sx = spec.W / (Math.max(...xs) - Math.min(...xs))
  const axles = [...new Set(wheels.map((w) => w.getTranslation()[2]))].sort((a, b) => a - b)
  const [rear, front] = [axles[0], axles.at(-1)]
  // Piecewise z map: the zones around the axles keep the wheel's scale, the rest stretch to fit.
  const zones = [zmin, rear - ARCH, rear + ARCH, front - ARCH, front + ARCH, zmax]
  const kArch = SW * 1.12
  const flexSrc = zones[1] - zones[0] + (zones[3] - zones[2]) + (zones[5] - zones[4])
  const kFlex = (spec.L - 4 * ARCH * kArch) / flexSrc
  const k = [kFlex, kArch, kFlex, kArch, kFlex]
  const dest = [-spec.L / 2]
  for (let i = 0; i < 5; i++) dest.push(dest[i] + (zones[i + 1] - zones[i]) * k[i])
  const zmap = (z) => {
    let i = 0
    while (i < 4 && z > zones[i + 1]) i++
    return dest[i] + (z - zones[i]) * k[i]
  }
  // Pack cars face +z and the game's face -z, so turn the car half way round.
  const place = ([x, y, z]) => [-x * sx, y * SW, -zmap(z)]

  const paintCount = new Map()
  for (const [a, b, c] of body.tris) {
    const [u, v] = [0, 1].map((i) => (body.verts[a].uv[i] + body.verts[b].uv[i] + body.verts[c].uv[i]) / 3)
    const [cx, cy] = swatch(u, v)
    if (cy === 1) paintCount.set(cx, (paintCount.get(cx) ?? 0) + 1)
  }
  const paintSwatch = [...paintCount].sort((a, b) => b[1] - a[1])[0][0]

  const parts = {
    paint: { pos: [], col: [], idx: [], map: new Map() },
    rest: { pos: [], col: [], idx: [], map: new Map() },
  }
  let top = 0
  for (const tri of body.tris) {
    const centre = [0, 1].map((i) => tri.reduce((s, n) => s + body.verts[n].uv[i], 0) / 3)
    const [cx, cy] = swatch(...centre)
    const isPaint = cy === 1 && cx === paintSwatch
    const part = isPaint ? parts.paint : parts.rest
    for (const n of tri) {
      if (!part.map.has(n)) {
        const v = body.verts[n]
        const p = place(v.p)
        top = Math.max(top, p[1])
        part.map.set(n, part.pos.length / 3)
        part.pos.push(...p)
        if (isPaint) {
          // A grey shade of the palette's own gradient: the game multiplies the car's colour by it.
          const shade = Math.min(1, Math.max(0.6, lum(texel(...v.uv)) / brightestOf([cx, cy])))
          part.col.push(shade, shade, shade)
        } else {
          // The pack's glass is pale lavender; real windows read dark from the street.
          const [col, row] = swatch(...v.uv)
          const glass = col === 0 && row === 3 ? 0.22 : 1
          part.col.push(...texel(...v.uv).map((c) => c * glass))
        }
      }
      part.idx.push(part.map.get(n))
    }
  }
  totalTris += parts.paint.idx.length / 3 + parts.rest.idx.length / 3

  const node = doc.createNode(spec.name)
  node.addChild(
    doc
      .createNode('paint')
      .setMesh(meshOf(`${spec.name}-paint`, parts.paint.pos, parts.paint.col, parts.paint.idx)),
  )
  node.addChild(
    doc
      .createNode('rest')
      .setMesh(meshOf(`${spec.name}-rest`, parts.rest.pos, parts.rest.col, parts.rest.idx)),
  )
  const spots = wheels.map((w) => {
    const [x, , z] = w.getTranslation()
    const [px, py, pz] = place([x, SRC_WHEEL, z])
    if (!wheelSide[Math.sign(px)]) {
      // Wheel mesh vertices relative to its axle, turned and scaled like the body.
      const { verts, tris } = read({ getMesh: () => w.getMesh(), getTranslation: () => [0, 0, 0] })
      const pos = [],
        col = []
      for (const v of verts) {
        pos.push(-v.p[0] * SW, v.p[1] * SW, -v.p[2] * SW)
        col.push(...texel(...v.uv))
      }
      const [simple, spos, scol] = simplify(pos, col, tris.flat(), WHEEL_TRIS)
      wheelSide[Math.sign(px)] = meshOf(`wheel_${px > 0 ? 'pos' : 'neg'}`, spos, scol, simple)
      console.log(`wheel ${px > 0 ? '+' : '-'}: ${tris.length} -> ${simple.length / 3} tris`)
    }
    return { x: +px.toFixed(3), y: +py.toFixed(3), z: +pz.toFixed(3) }
  })
  node.setExtras({
    source: spec.src,
    length: spec.L,
    width: spec.W,
    roof: +top.toFixed(3),
    wheel: WHEEL,
    wheels: spots,
  })
  root.addChild(node)
  console.log(
    `${spec.name.padEnd(7)} <- ${spec.src.padEnd(17)} paint swatch ${paintSwatch}, roof ${top.toFixed(2)}, ${parts.paint.idx.length / 3} + ${parts.rest.idx.length / 3} tris`,
  )
}
for (const side of [1, -1])
  root.addChild(doc.createNode(`wheel_${side > 0 ? 'pos' : 'neg'}`).setMesh(wheelSide[side]))

const glb = await io.writeBinary(doc)
await writeFile(new URL('../../src/cars.glb', import.meta.url), glb)
console.log(`${totalTris} body triangles, src/cars.glb ${(glb.length / 1024).toFixed(0)} KB`)

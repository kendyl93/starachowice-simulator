import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'

// Low-end fallback for real-time GTAO: darkens corners, eaves and wall-to-ground
// contact once, at build time, by baking occlusion into each batch's own vertex
// colours. Spread across animation frames (a budgeted slice per frame) so neither
// the big load-time batch nor a neighbourhood streaming in mid-drive costs one
// long frame.
const RAY_COUNT = 6
const RAY_MAX_DIST = 5.5
const RAY_BIAS = 0.02
const DARKEST = 0.22 // never fully black: AO leaves room for sky/bounce light
const BUDGET_MS = 6

// A fixed, well-spread set of hemisphere directions around local +Y, reused for
// every vertex via a per-vertex tangent basis (cheaper and less noisy than random
// sampling per vertex, since there is no temporal accumulation to denoise it).
const SAMPLE_DIRS: T.Vector3[] = (() => {
  const dirs: T.Vector3[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < RAY_COUNT; i++) {
    const y = 0.35 + (0.65 * (i + 0.5)) / RAY_COUNT
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const a = golden * i
    dirs.push(new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r))
  }
  return dirs
})()

function tangentBasis(n: T.Vector3) {
  const up = Math.abs(n.y) > 0.99 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)
  const t = new T.Vector3().crossVectors(up, n).normalize()
  return { t, b: new T.Vector3().crossVectors(n, t) }
}

// World-space positions only, index expanded away: three-mesh-bvh builds its own
// tree over this, and it only ever gets raycast against, never rendered.
function positionsOnly(geometries: T.BufferGeometry[]): T.BufferGeometry {
  const chunks: Float32Array[] = []
  for (const g of geometries) {
    const pos = g.getAttribute('position')
    const index = g.getIndex()
    const out = new Float32Array((index ? index.count : pos.count) * 3)
    for (let i = 0; i < out.length / 3; i++) {
      const v = index ? index.getX(i) : i
      out[i * 3] = pos.getX(v)
      out[i * 3 + 1] = pos.getY(v)
      out[i * 3 + 2] = pos.getZ(v)
    }
    chunks.push(out)
  }
  const merged = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of chunks) {
    merged.set(c, o)
    o += c.length
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(merged, 3))
  return geo
}

// A flat plane sized to the occluders' own footprint, standing in for the ground
// so wall bases pick up contact AO without needing the real (separate) ground mesh.
function groundProxy(box: T.Box3): T.BufferGeometry {
  const pad = 4
  const geo = new T.PlaneGeometry(box.max.x - box.min.x + pad * 2, box.max.z - box.min.z + pad * 2)
  geo.rotateX(-Math.PI / 2)
  geo.translate((box.min.x + box.max.x) / 2, box.min.y + 0.01, (box.min.z + box.max.z) / 2)
  return geo
}

export type AOTarget = { position: T.BufferAttribute; normal: T.BufferAttribute; color: T.BufferAttribute }

// `occluders` and each target's geometry are in world space already (as `batch()`
// leaves them after `applyMatrix4(matrixWorld)`). Occlusion only considers this
// batch's own geometry plus the ground proxy, not the rest of the world: eaves,
// corners and ground contact are local effects, and a global BVH would cost far
// more than the few seconds this is budgeted for.
export function bakeVertexAO(occluders: T.BufferGeometry[], targets: AOTarget[]): Promise<void> {
  if (!occluders.length || !targets.length) return Promise.resolve()
  // One ground proxy per occluder (not one global plane): a single batch() call can
  // span the whole static world, at varying elevation, so each source geometry's own
  // local footprint stands in for the ground under it.
  const proxies = occluders.map((g) => {
    g.computeBoundingBox()
    return groundProxy(g.boundingBox!)
  })
  const raycastGeo = positionsOnly([...occluders, ...proxies])
  proxies.forEach((g) => g.dispose())
  const bvh = new MeshBVH(raycastGeo, { targetLeafSize: 4 })
  const ray = new T.Ray()
  const p = new T.Vector3(),
    n = new T.Vector3(),
    dir = new T.Vector3()
  let targetIndex = 0,
    vertIndex = 0
  return new Promise((resolve) => {
    function step() {
      const start = performance.now()
      while (performance.now() - start < BUDGET_MS) {
        if (targetIndex >= targets.length) {
          raycastGeo.dispose()
          return resolve()
        }
        const target = targets[targetIndex]
        if (vertIndex >= target.position.count) {
          target.color.needsUpdate = true
          targetIndex++
          vertIndex = 0
          continue
        }
        p.fromBufferAttribute(target.position, vertIndex)
        n.fromBufferAttribute(target.normal, vertIndex).normalize()
        const { t, b } = tangentBasis(n)
        let hits = 0
        for (const s of SAMPLE_DIRS) {
          dir.copy(t).multiplyScalar(s.x).addScaledVector(b, s.z).addScaledVector(n, s.y).normalize()
          ray.origin.copy(p).addScaledVector(n, RAY_BIAS)
          ray.direction.copy(dir)
          if (bvh.raycastFirst(ray, T.DoubleSide, 0, RAY_MAX_DIST)) hits++
        }
        const ao = Math.max(DARKEST, 1 - (hits / SAMPLE_DIRS.length) * (1 - DARKEST))
        target.color.setX(vertIndex, target.color.getX(vertIndex) * ao)
        target.color.setY(vertIndex, target.color.getY(vertIndex) * ao)
        target.color.setZ(vertIndex, target.color.getZ(vertIndex) * ao)
        vertIndex++
      }
      requestAnimationFrame(step)
    }
    step()
  })
}

import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bakeVertexAO, type AOTarget } from './ao'
import type { Path, Point } from './geo'
import { roofMaterial, wallMaterial, type RoofSurfaceKind } from './surfaces'

let seed = 176
export const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
export const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]
export const dark = 0x203146
export const cream = 0xfff3d6
export const orange = 0xff5623
const paints = new Map<string, T.MeshStandardMaterial>()
// Flat for boxes, so corners stay crisp; smooth for anything curved or chamfered,
// so the new lighting (CSM, env map) reads it as rounded rather than faceted.
function paint(color: number, smooth = false) {
  const key = `${smooth}:${color}`
  if (!paints.has(key))
    paints.set(key, new T.MeshStandardMaterial({ color, flatShading: !smooth, roughness: 0.94 }))
  return paints.get(key)!
}
const cube = new T.BoxGeometry()
const ball = new T.DodecahedronGeometry(1)
const cylinder = new T.CylinderGeometry(1, 1, 1, 10)
// A unit box with its 4 vertical corners chamfered, for building-scale bevels
// (roof slabs, corners) where a hard 45° facet is cheap and reads well at a
// distance; cheaper and more batch-friendly than RoundedBoxGeometry's fillets.
function chamferedBox(cut: number): T.BufferGeometry {
  const s = 0.5
  const shape = new T.Shape(
    [
      [s - cut, -s],
      [s, -s + cut],
      [s, s - cut],
      [s - cut, s],
      [-s + cut, s],
      [-s, s - cut],
      [-s, -s + cut],
      [-s + cut, -s],
    ].map(([x, y]) => new T.Vector2(x, y)),
  )
  const geo = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2)
  geo.center()
  return geo
}
export function group(parent: T.Object3D, [x, z]: Point = [0, 0], yaw = 0, y = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  g.rotation.y = yaw
  parent.add(g)
  return g
}
export function mesh(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  c: number,
  x = 0,
  y = 0,
  z = 0,
  smooth = false,
) {
  const m = new T.Mesh(geometry, paint(c, smooth))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  return m
}
function part(shape: T.BufferGeometry, smooth = false) {
  return (g: T.Object3D, c: number, x: number, y: number, z: number, w: number, h: number, d = w) => {
    const m = mesh(g, shape, c, x, y, z, smooth)
    m.scale.set(w, h, d)
    return m
  }
}
export const box = part(cube),
  oval = part(ball, true),
  rod = part(cylinder, true)
// Unlike box/oval/rod, this builds a fresh geometry per call rather than sharing
// one: it is an ExtrudeGeometry, and batch() merges those (building walls, via
// surface()) by baking each mesh's own world matrix into its geometry in place,
// which would corrupt a shared buffer used at several different scales.
export function bevel(
  g: T.Object3D,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d = w,
) {
  const m = mesh(g, chamferedBox(0.16), c, x, y, z)
  m.scale.set(w, h, d)
  return m
}
export function beam(
  g: T.Object3D,
  c: number,
  a: [number, number, number],
  b: [number, number, number],
  r: number,
) {
  const dir = new T.Vector3(...b).sub(new T.Vector3(...a))
  const m = rod(g, c, 0, 0, 0, r, dir.length())
  m.position.set(...a).addScaledVector(dir, 0.5)
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize())
  return m
}
export function surface(g: T.Object3D, path: Path, c: number, y: number, height = 0) {
  const shape = new T.Shape(path.map(([x, z]) => new T.Vector2(x, -z)))
  const geo = height
    ? new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    : new T.ShapeGeometry(shape)
  const m = mesh(g, geo.rotateX(-Math.PI / 2), c, 0, y)
  m.castShadow = !!height
  return m
}
export function sign(
  g: T.Object3D,
  label: string,
  bg: string,
  fg: string,
  w: number,
  h: number,
  y: number,
  z: number,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = Math.round((768 * h) / w)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 768, canvas.height)
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.font = `1000 ${canvas.height * 0.78}px "Barlow Condensed", sans-serif`
  ctx.fillText(label, 384, canvas.height * 0.77, 720)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex }))
  m.position.set(0, y, z)
  g.add(m)
}

// Keep the modelling helpers simple, then instance repeated shapes by neighbourhood.
export async function batch(root: T.Group) {
  root.updateMatrixWorld(true)
  const groups = new Map<string, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]>()
  const buildings = new Map<string, T.BufferGeometry[]>()
  const remove: T.Mesh[] = []
  root.traverse((m) => {
    if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return
    if (m.material.map) return
    if (m.geometry instanceof T.ExtrudeGeometry) {
      const geo = m.geometry.applyMatrix4(m.matrixWorld)
      geo.computeBoundingSphere()
      const { x, z } = geo.boundingSphere!.center
      const key = `${Math.floor(x / 96)},${Math.floor(z / 96)}`
      const color = m.material.color
      const colors = new T.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3)
      for (let j = 0; j < colors.count; j++) colors.setXYZ(j, color.r, color.g, color.b)
      geo.setAttribute('color', colors)
      if (!buildings.has(key)) buildings.set(key, [])
      buildings.get(key)!.push(geo)
      remove.push(m)
      return
    }
    const pos = m.matrixWorld.elements
    // Roofs carry a surface tag (world.ts's house()) so they land in their own bucket, textured
    // separately from whatever else shares their geometry and cell (lamp posts, dormers, ...).
    const surface = m.userData.surface as RoofSurfaceKind | undefined
    const key = `${m.geometry.id}:${Math.floor(pos[12] / 96)},${Math.floor(pos[14] / 96)}:${surface ?? ''}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(m)
  })
  remove.forEach((m) => m.removeFromParent())
  const aoOccluders: T.BufferGeometry[] = [],
    aoTargets: AOTarget[] = []
  for (const [key, list] of buildings) {
    // One shared plaster material per 96m cluster (art.ts/surfaces.ts: wallMaterial hashes the
    // key), textured and tinted by this vertex-colour attribute via surfaces.ts.
    const geo = mergeGeometries(list)
    const combined = new T.Mesh(geo, wallMaterial(key))
    combined.castShadow = combined.receiveShadow = true
    root.add(combined)
    aoOccluders.push(geo)
    aoTargets.push({
      position: geo.getAttribute('position') as T.BufferAttribute,
      normal: geo.getAttribute('normal') as T.BufferAttribute,
      color: geo.getAttribute('color') as T.BufferAttribute,
    })
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const surface = list[0].userData.surface as RoofSurfaceKind | undefined
    const combined = new T.InstancedMesh(
      list[0].geometry,
      surface ? roofMaterial(surface) : paint(0xffffff),
      list.length,
    )
    list.forEach((m, i) => {
      combined.setMatrixAt(i, m.matrixWorld)
      combined.setColorAt(i, m.material.color)
      m.removeFromParent()
    })
    combined.castShadow = combined.receiveShadow = true
    root.add(combined)
  }
  const empty: T.Group[] = []
  root.traverse((m) => {
    if (m instanceof T.Group && m !== root && !m.children.length) empty.push(m)
  })
  empty.forEach((m) => m.removeFromParent())
  await bakeVertexAO(aoOccluders, aoTargets)
  // Everything left is scenery that is never moved again: skip recomposing its local and
  // world matrix every frame (root and its instanced/merged meshes alike all sit at identity).
  root.traverse((o) => {
    o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false
  })
}

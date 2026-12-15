import * as T from 'three'
import { batch, bevel, box, cream, dark, group, pick, rod, sign, surface } from './art'
import { angle, distance, land, map, obstruct, offset, type Point, type Building } from './geo'
import { atmosphere, ground, woods } from './environment'
import { waterfront, yacht } from './waterfront'
import { food, isFoodBuilding } from './food'
import { estateBuilding, streetFurniture } from './poludnie'
import { parkCar } from './car'
import { carKinds } from './traffic'
import { parkingMaterial, roadMaterial, type RoadKind } from './surfaces'

// One mesh per real surface (asphalt, cycle paths' pavers, narrow paths' concrete) rather than
// one blended-by-vertex-colour mesh, so each bucket can carry its own PBR material.
function roads(g: T.Group, clutter: T.Group) {
  const lanes: Record<RoadKind, number[]> = { asphalt: [], cycle: [], footpath: [] }
  const named = new Set<string>()
  for (const { p, width, name, cycle, kind } of map.roads) {
    const bucket = lanes[cycle ? 'cycle' : width < 2 ? 'footpath' : 'asphalt']
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        d = distance(a, b),
        yaw = angle(a, b)
      if (!d || Math.abs(a[0]) > 2200 || Math.abs(a[1]) > 2100) continue
      const n = Math.ceil(d / 2.5)
      for (let j = 0; j < n; j++) {
        const from = (j * d) / n - 0.27,
          to = ((j + 1) * d) / n + 0.27
        for (const [side, s] of [
          [-1, from],
          [1, from],
          [1, to],
          [-1, from],
          [1, to],
          [-1, to],
        ]) {
          const q = offset(a, yaw, (side * width) / 2, s)
          bucket.push(q[0], land(q) + 0.036 + width * 0.002, q[1])
        }
      }
      if (
        name &&
        name !== 'Miodowa' &&
        !named.has(name) &&
        d > 4 &&
        kind !== 'service' &&
        a[0] < 1510 &&
        a[1] > -1400
      ) {
        const p = offset(a, yaw, width / 2 + 0.62, 0)
        const post = group(clutter, p, yaw, land(p))
        rod(post, dark, 0, 1.34, 0, 0.052, 2.68)
        box(post, cream, 0, 2.45, 0, 2.46, 0.515, 0.094)
        sign(
          post,
          name.replace('Aleja Świętego', 'al. św.').replace('generała Józefa Ludwika', 'gen.'),
          '#164677',
          '#fff8df',
          2.39,
          0.449,
          2.45,
          0.053,
        )
        named.add(name)
      }
    }
  }
  for (const [kind, positions] of Object.entries(lanes) as [RoadKind, number[]][]) {
    if (!positions.length) continue
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, roadMaterial(kind))
    mesh.receiveShadow = true
    g.add(mesh)
  }
  for (const p of map.parking) {
    const patch = surface(g, p, 0xffffff, 0.019)
    ;(patch as T.Mesh).material = parkingMaterial()
    const pos = patch.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) pos.setY(i, land([pos.getX(i), pos.getZ(i)]))
  }
}

function house(g: T.Group, building: Building) {
  const path = building.p
  const [x, z] = path[0]
  const shed = ['garage', 'garages', 'shed', 'outbuilding'].includes(building.kind)
  const base = land([x, z]),
    h = shed ? 2.8 : building.levels ? Math.min(5, building.levels) * 2.85 : pick([3.48, 5.28, 6.43])
  surface(g, path, pick([0xd1ad81, 0xe3dabf, 0xcebea3, 0xd19474, 0xc5c6ae]), base - 1, h + 1)
  const c = pick([0x944c37, 0x493d38, 0x7d3826, 0x514b48])
  const edges = path.slice(1).map((b, i) => ({ a: path[i], b, d: distance(path[i], b) }))
  const { a, b } = edges.reduce((a, b) => (a.d > b.d ? a : b))
  const yaw = angle(a, b)
  const local = path.map(([x, z]) => [
    x * Math.cos(yaw) - z * Math.sin(yaw),
    x * Math.sin(yaw) + z * Math.cos(yaw),
  ])
  const xs = local.map((p) => p[0]),
    zs = local.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs),
    d = Math.max(...zs) - Math.min(...zs)
  const center = offset([0, 0], yaw, Math.min(...xs) + w / 2, -Math.min(...zs) - d / 2)
  const roof = group(g, center, yaw, base + h)
  if (!shed && w < 17 && d < 26) {
    for (const s of [-1, 1]) {
      const slope = bevel(roof, c, s * w * 0.25, w * 0.124, 0, w * 0.59 + 0.31, 0.245, d + 0.65)
      slope.rotation.z = -s * 0.473
      slope.userData.surface = 'roofTile'
      const end = rod(roof, 0xbda486, 0, 0, s * d * 0.49, w * 0.5, 0.17, w * 0.25)
      end.rotation.x = Math.PI / 2
    }
    box(roof, 0x894c3c, 0.19 * w, w * 0.22, d * 0.23, 0.63, w * 0.32, 0.73)
  } else bevel(roof, c, 0, 0, 0, w + 0.47, 0.49, d + 0.46).userData.surface = 'roofSheet'
  if (shed) return
  for (const { a, b, d } of edges) {
    const wall = group(g, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], angle(a, b), base)
    for (let j = 1.7; j < d - 1; j += 3.25)
      for (let y = 1.81; y < h; y += 2.62) {
        box(wall, 0x384349, 0, y, j - d / 2, 0.133, 1.43, 1.4)
        box(wall, cream, 0, y, j - d / 2, 0.16, 1.43, 0.06)
      }
  }
}

// Index collisions immediately. Construct and instance the actual façades
// only for nearby streets, keeping the pier light on the first frame.
function neighborhoods(scene: T.Scene, drawDistance: () => number) {
  const cells = new Map<string, { x: number; z: number; buildings: Building[]; model?: T.Group }>()
  for (const building of map.structures) {
    const [x, z] = building.p[0]
    if ((x > -205 && x < -80 && z > -70 && z < 0) || isFoodBuilding(building.p)) continue
    obstruct(building.p)
    const cx = Math.floor(x / 160) * 160 + 80,
      cz = Math.floor(z / 160) * 160 + 80
    const key = `${cx},${cz}`
    if (!cells.has(key)) cells.set(key, { x: cx, z: cz, buildings: [] })
    cells.get(key)!.buildings.push(building)
  }
  // `batch()` is not actually cheap to *start*: before its AO bake (which is
  // genuinely spread across frames) it does one synchronous geometry-merge pass
  // over the whole tile. Calling it inline, once per newly-in-range cell, meant
  // several cells crossing the draw-distance threshold on the same frame (e.g.
  // right after a teleport, or sprinting past a cell boundary) stacked their
  // merge passes into a single frame — the review-round-3 benchrun's p99 spike.
  // Queuing and draining one tile's `batch()` at a time, each on its own frame,
  // keeps that cost to at most one tile per frame no matter how many stream in.
  const pending: T.Group[] = []
  let draining = false
  function drainQueue() {
    if (draining) return
    const tile = pending.shift()
    if (!tile) return
    draining = true
    void batch(tile).then(() => {
      draining = false
      requestAnimationFrame(drainQueue)
    })
  }
  return (camera: T.Camera) => {
    const range = drawDistance()
    for (const cell of cells.values()) {
      const d = Math.hypot(camera.position.x - cell.x, camera.position.z - cell.z)
      if (d < range && !cell.model) {
        const tile = group(scene)
        for (const building of cell.buildings) if (!estateBuilding(tile, building)) house(tile, building)
        // Geometry shows immediately; batch() (merge + the vertex-AO bake) is queued
        // and runs one tile at a time, so streaming in several cells at once never
        // costs more than one tile's merge in a single frame.
        pending.push(tile)
        cell.model = tile
      }
      if (cell.model) cell.model.visible = d < range
    }
    drainQueue()
  }
}
function parkedCars() {
  for (const origin of [
    [-183, -201],
    [-58, -159],
    [-270, -132],
    [-90, -89],
    [-133, -98],
  ] as Point[]) {
    for (const i of [0, 1, 3, 4]) {
      const p = offset(origin, -0.33, i * 3, 0)
      parkCar(p, -0.33, pick([0x497aa0, 0x9f312b, cream, 0x2d4558, 0x53615b]), pick(carKinds).model)
    }
  }
}

export async function world(scene: T.Scene, drawDistance: () => number) {
  const updateSky = atmosphere(scene)
  const staticWorld = group(scene)
  ground(staticWorld)
  // Signs, bus stops, benches and playground gear: too small and numerous to
  // justify their own shadow-casting cost, so they're batched apart from
  // buildings/trees and have castShadow stripped below. They still receive
  // shadows cast onto them from above.
  const clutter = group(staticWorld)
  roads(staticWorld, clutter)
  const updateTown = neighborhoods(scene, drawDistance)
  parkedCars()
  waterfront(staticWorld)
  food(staticWorld)
  streetFurniture(clutter)
  woods(staticWorld)
  await batch(staticWorld)
  await batch(clutter)
  clutter.traverse((m) => {
    if (m instanceof T.Mesh) m.castShadow = false
  })
  const boats = [
    yacht(scene, [-169, 16], 1.64, 0x263c5b),
    yacht(scene, [-159, 15.1], 1.64, 0x893535),
    yacht(scene, [-194, 8], -0.46, 0x2f4868),
    yacht(scene, [11, 105], 1.21, 0x6b3731),
    yacht(scene, [-180, 153], 2.1, 0x354465),
  ]
  return (t: number, camera: T.Camera) => {
    updateTown(camera)
    updateSky(t, camera)
    boats.forEach((b, i) => {
      b.rotation.z = 0.032 * Math.cos(t + i)
      b.position.y = -0.27 + 0.055 * Math.sin(t * 1.34 + i)
    })
  }
}

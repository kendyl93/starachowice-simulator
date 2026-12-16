import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import url from './cars.glb?url'

// The car bodies are Kenney's CC0 Car Kit, baked by scripts/cars/build.mjs into one small file.
// It is parsed once here; every car on the road, parked or driven shares these geometries.
export type Wheel = { x: number; y: number; z: number; front: boolean; side: number }
export type Model = {
  // Body-colour panels: a grey shade the car's own colour is multiplied by.
  paint: T.BufferGeometry
  // Glass, bumpers, lights and trim, colours baked in. `fixed` adds the wheels.
  trim: T.BufferGeometry
  fixed: T.BufferGeometry
  // One wheel mesh per side, centred on its axle, for cars whose wheels turn.
  wheel: Record<number, T.BufferGeometry>
  wheels: Wheel[]
  roof: number
  radius: number
}

const gltf = await new GLTFLoader().loadAsync(url)
const wheelGeo: Record<number, T.BufferGeometry> = {}
for (const side of [1, -1])
  wheelGeo[side] = (gltf.scene.getObjectByName(`wheel_${side > 0 ? 'pos' : 'neg'}`) as T.Mesh).geometry

function load(name: string): Model {
  const node = gltf.scene.getObjectByName(name)!
  // Duplicate node names are renamed on load, so the parts are told apart by order: paint, then rest.
  const [paint, trim] = node.children.map((n) => (n as T.Mesh).geometry as T.BufferGeometry)
  const {
    wheels,
    roof,
    wheel: radius,
  } = node.userData as { wheels: { x: number; y: number; z: number }[]; roof: number; wheel: number }
  const spots = wheels.map((w) => ({ ...w, front: w.z < 0, side: Math.sign(w.x) }))
  const fixed = mergeGeometries([
    trim,
    ...spots.map((w) => wheelGeo[w.side].clone().translate(w.x, w.y, w.z)),
  ])
  return { paint, trim, fixed, wheel: wheelGeo, wheels: spots, roof, radius }
}

export const models = {
  sedan: load('sedan'),
  pickup: load('pickup'),
  hatch: load('hatch'),
  coupe: load('coupe'),
  suv: load('suv'),
  van: load('van'),
}

export type ModelName = keyof typeof models
const names = new Map<Model, ModelName>((Object.keys(models) as ModelName[]).map((k) => [models[k], k]))
export const modelName = (m: Model | undefined) => (m ? names.get(m) : undefined)
// A name from another player's message, or undefined for anything that is not one of ours.
export const modelByName = (name: unknown): Model | undefined =>
  typeof name === 'string' && Object.hasOwn(models, name) ? models[name as ModelName] : undefined

// Typical Polish car colours: silver, white, black, dark blue, red, dark green, graphite.
export const paintColors = [0xb4b8bb, 0xe6e6e1, 0x1f2124, 0x1f3556, 0x9a2a2a, 0x2f4a3a, 0x474b50]

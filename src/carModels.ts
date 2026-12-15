// Loads the five processed car glTFs (scripts/cars/build.mjs) once at startup and caches their
// scene graphs per VehicleType. Every mesh's material is swapped for the shared one of the same
// name from carMaterials.ts, except `paint`, which stays the literal paintMaterial singleton as a
// marker — carFleet()/car.ts's rig() each clone it themselves so every car instance can take its
// own colour.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { paintMaterial, SLOT_MATERIALS } from './carMaterials'
import type { VehicleType } from './vehicle'

export type CarAsset = { lod0: T.Group; lod1: T.Group }
const assets = new Map<VehicleType, CarAsset>()
const TYPES: VehicleType[] = ['cityCar', 'hatchback', 'estate', 'suv', 'van']

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

function retarget(scene: T.Group) {
  // scripts/cars/build.mjs faces every model +Z, but the rest of the game (src/geo.ts's offset(),
  // car.ts's bonnet-cam anchor) takes forward as -Z — without this, every car visually drives
  // backwards, nose trailing instead of leading.
  scene.rotation.y = Math.PI
  scene.traverse((m) => {
    if (!(m instanceof T.Mesh)) return
    const name = (m.material as T.Material).name
    m.material = name === 'paint' ? paintMaterial : (SLOT_MATERIALS[name] ?? m.material)
    m.castShadow = m.receiveShadow = true
  })
  return scene
}

export async function loadCarModels() {
  const base = `${import.meta.env.BASE_URL}models/cars/`
  await Promise.all(
    TYPES.map(async (type) => {
      const [lod0, lod1] = await Promise.all([
        loader.loadAsync(`${base}${type}.glb`),
        loader.loadAsync(`${base}${type}-lod1.glb`),
      ])
      assets.set(type, { lod0: retarget(lod0.scene), lod1: retarget(lod1.scene) })
    }),
  )
}

export const carAsset = (type: VehicleType): CarAsset => assets.get(type)!

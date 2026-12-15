// Shared PBR materials for the five glTF car models (J1). `paint` takes each car's own colour
// (set per InstancedMesh instance, or per clone for the player's own car) and picks up scene.environment
// for reflections automatically, like every three.js PBR material; glass/trim/tyre stay fixed. Headlight
// and taillight are emissive — traffic and parked cars keep a static level, the player's own car
// (src/car.ts) swaps in a live instance so beams dim at golden hour and brighten under braking.
import * as T from 'three'
import { cream } from './art'

export const paintMaterial = new T.MeshPhysicalMaterial({
  roughness: 0.35,
  metalness: 0.6,
  clearcoat: 1,
  clearcoatRoughness: 0.15,
})
export const glassMaterial = new T.MeshPhysicalMaterial({
  color: 0x1b232c,
  roughness: 0.05,
  transmission: 0.55,
  thickness: 0.02,
  opacity: 0.85,
  transparent: true,
})
export const trimMaterial = new T.MeshStandardMaterial({ color: 0x15171b, roughness: 0.5, metalness: 0.7 })
export const tyreMaterial = new T.MeshStandardMaterial({ color: 0x15151a, roughness: 0.95 })

export const HEADLIGHT_DIM = 0.3,
  HEADLIGHT_FULL = 3,
  TAILLIGHT_RUNNING = 0.4,
  TAILLIGHT_BRAKE = 4

export const headlightMaterial = (intensity = HEADLIGHT_FULL) =>
  new T.MeshStandardMaterial({ color: cream, emissive: cream, emissiveIntensity: intensity, roughness: 0.3 })
export const taillightMaterial = (intensity = TAILLIGHT_RUNNING) =>
  new T.MeshStandardMaterial({
    color: 0xed472f,
    emissive: 0xed472f,
    emissiveIntensity: intensity,
    roughness: 0.3,
  })

// Static instances shared by every parked and AI-traffic car; only the player's own car (and
// remote players') gets its own mutable headlight/taillight material to animate live.
export const staticHeadlight = headlightMaterial(HEADLIGHT_DIM)
export const staticTaillight = taillightMaterial(TAILLIGHT_RUNNING)

// Canonical material-slot names the processed glTFs use (scripts/cars/build.mjs); swap each
// imported material for the shared one of the same name so every car instance draws from the
// same few materials regardless of which of the 5 models it is.
export const SLOT_MATERIALS: Record<string, T.Material> = {
  glass: glassMaterial,
  trim: trimMaterial,
  tyre: tyreMaterial,
  headlight: staticHeadlight,
  taillight: staticTaillight,
}

import * as T from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { land, type Point } from './geo'

// Code-built street furniture, replaced by CC0 glTF models (R6): each kind is
// one instanced draw per geometry group, built once every street file has
// registered its placements. A LOD1 glb ships next to each model (gltfpack
// -si, scripts/props.mjs) for a future PR; wiring up live LOD switching here
// would double these draw calls for furniture too small to tell apart at the
// distance where it would matter, so only the full-detail model is instanced.
export type PropKind = 'street-lamp' | 'bench' | 'bin'
const FOLDER: Record<PropKind, string> = { 'street-lamp': 'street-lamp', bench: 'bench', bin: 'bin' }

const placements: Record<PropKind, { p: Point; yaw: number }[]> = { 'street-lamp': [], bench: [], bin: [] }

// Called from the street files while building the static world, same as the
// box()/rod() calls it replaces: queues an instance at this position and yaw.
export function prop(kind: PropKind, p: Point, yaw: number) {
  placements[kind].push({ p, yaw })
}

const up = new T.Vector3(0, 1, 0)
export async function bakeProps(renderer: T.WebGLRenderer | WebGPURenderer, g: T.Object3D) {
  const ktx2 = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(renderer)
  const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
  const placement = new T.Matrix4(),
    local = new T.Matrix4(),
    instanceMatrix = new T.Matrix4(),
    position = new T.Vector3(),
    quaternion = new T.Quaternion(),
    unitScale = new T.Vector3(1, 1, 1)
  for (const kind of Object.keys(placements) as PropKind[]) {
    const list = placements[kind]
    if (!list.length) continue
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/props/${FOLDER[kind]}/model.glb`)
    gltf.scene.updateMatrixWorld(true)
    const mesh = gltf.scene.getObjectByProperty('type', 'Mesh') as T.Mesh
    local.copy(mesh.matrixWorld)
    const batch = new T.InstancedMesh(mesh.geometry, mesh.material, list.length)
    batch.castShadow = batch.receiveShadow = true
    list.forEach(({ p, yaw }, i) => {
      position.set(p[0], land(p), p[1])
      quaternion.setFromAxisAngle(up, yaw)
      placement.compose(position, quaternion, unitScale)
      instanceMatrix.multiplyMatrices(placement, local)
      batch.setMatrixAt(i, instanceMatrix)
    })
    g.add(batch)
  }
}

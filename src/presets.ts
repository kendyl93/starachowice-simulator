import * as T from 'three'
import { WebGPURenderer } from 'three/webgpu'

export type Preset = 'low' | 'medium' | 'high' | 'ultra'
export type PresetConfig = {
  pixelRatioCap: number
  shadowMapSize: number
  cellDrawDistance: number
  targetFrameMs: number
  // Half-extent and far plane of the single orthographic shadow box (R1's
  // mechanism; see main.ts's configureShadows for why it isn't cascaded).
  shadowRadius: number
  shadowFar: number
  gtao: boolean
  gtaoSamples: number
  bloom: boolean
}

// Medium matches v1's old hardcoded numbers (1.6 cap, 2048 shadows, 690 draw
// distance), so it is a performance no-op until a later PR raises the bar.
export const PRESETS: Record<Preset, PresetConfig> = {
  low: {
    pixelRatioCap: 1,
    shadowMapSize: 1024,
    cellDrawDistance: 450,
    targetFrameMs: 33,
    shadowRadius: 29,
    shadowFar: 130,
    gtao: false,
    gtaoSamples: 8,
    bloom: false,
  },
  medium: {
    pixelRatioCap: 1.6,
    shadowMapSize: 2048,
    cellDrawDistance: 690,
    targetFrameMs: 16.6,
    shadowRadius: 70,
    shadowFar: 280,
    // GTAO was the dominant cost in the review-round-3 benchrun regression (a
    // full-screen depth/normal AO pass every frame); bloom added a smaller but
    // still real amount. Both are High/Ultra-only now — Medium keeps the free,
    // load-time vertex-AO bake from ao.ts/art.ts as its only AO.
    gtao: false,
    gtaoSamples: 8,
    bloom: false,
  },
  high: {
    pixelRatioCap: 2,
    shadowMapSize: 4096,
    cellDrawDistance: 950,
    targetFrameMs: 16.6,
    shadowRadius: 100,
    shadowFar: 350,
    gtao: true,
    gtaoSamples: 16,
    bloom: true,
  },
  ultra: {
    pixelRatioCap: 3,
    shadowMapSize: 4096,
    cellDrawDistance: 1300,
    targetFrameMs: 16.6,
    shadowRadius: 130,
    shadowFar: 420,
    gtao: true,
    gtaoSamples: 24,
    bloom: true,
  },
}
const ORDER: Preset[] = ['low', 'medium', 'high', 'ultra']
const STORAGE_KEY = 'lubianka-preset'

export function loadPreset(): Preset | undefined {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return ORDER.includes(saved as Preset) ? (saved as Preset) : undefined
  } catch {
    return undefined
  }
}
export function savePreset(preset: Preset) {
  try {
    localStorage.setItem(STORAGE_KEY, preset)
  } catch {
    // Private browsing or a full quota: the preset just resets next load.
  }
}

// Renders a short, moderately heavy scene off-screen and times it, to classify
// the GPU before the real scene exists. Only runs when no preset is stored yet.
export async function benchmarkGPU(forceWebGL: boolean): Promise<Preset> {
  const canvas = document.createElement('canvas')
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL })
  try {
    await renderer.init()
  } catch {
    renderer.dispose()
    return 'low'
  }
  renderer.setPixelRatio(1)
  renderer.setSize(480, 320, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(60, 480 / 320, 0.1, 200)
  camera.position.set(0, 12, 26)
  camera.lookAt(0, 0, 0)
  const sun = new T.DirectionalLight(0xffffff, 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.position.set(-10, 20, 10)
  scene.add(sun, new T.AmbientLight(0xffffff, 0.6))
  const geometry = new T.TorusKnotGeometry(2, 0.6, 96, 16)
  const material = new T.MeshStandardMaterial({ color: 0x9b8f7a, roughness: 0.6 })
  const mesh = new T.InstancedMesh(geometry, material, 300)
  mesh.castShadow = mesh.receiveShadow = true
  const dummy = new T.Object3D()
  for (let i = 0; i < 300; i++) {
    dummy.position.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 40)
    dummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  scene.add(mesh)
  await renderer.compileAsync(scene, camera)

  // Shaders are warm after compileAsync; time a short, steady burst of frames.
  // WebGPU submission is async, so this measures sustained throughput rather
  // than one frame's true GPU time, but that is enough to rank a device.
  const warmup = 4,
    frames = 24
  for (let i = 0; i < warmup; i++) {
    mesh.rotation.y = i * 0.05
    renderer.render(scene, camera)
  }
  const start = performance.now()
  for (let i = 0; i < frames; i++) {
    mesh.rotation.y = i * 0.05
    renderer.render(scene, camera)
  }
  const avg = (performance.now() - start) / frames
  renderer.dispose()
  if (avg < 4) return 'ultra'
  if (avg < 7) return 'high'
  if (avg < 12) return 'medium'
  return 'low'
}

export function createSettingsControl(get: () => Preset, set: (p: Preset) => void) {
  const button = document.createElement('button')
  button.id = 'graphics'
  button.className = 'glass'
  button.title = 'Jakość grafiki'
  button.setAttribute('aria-label', 'Jakość grafiki')
  const label = () => `Grafika: ${get()}`
  button.textContent = label()
  button.onclick = () => {
    const next = ORDER[(ORDER.indexOf(get()) + 1) % ORDER.length]
    set(next)
    savePreset(next)
    button.textContent = label()
  }
  document.querySelector('#hud nav')?.prepend(button)
  return button
}

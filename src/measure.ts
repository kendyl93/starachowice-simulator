import * as T from 'three'
import { angle, land, type Point } from './geo'

// Dev-only quality-check routes (street-view-playbook.md, step 3): a fixed
// reference-shot camera and a scripted frame-rate drive, both gated behind
// URL params so they never ship in a prod build.

type Spot = { name: string; pos: Point; target: Point; eye?: number }

// The lake, Lelewela, Południe (aimed at the MBNP belfry), the main road
// (Żytnia, the quick-travel route), a forest edge, plus a pier, the Żytnia
// lake bridge and a residential corner (Kasztanowa) for variety.
// The last two are bonnet-height close-ups (R3, docs/v2-spec.md): a road (Lelewela) and a
// pavement next to a wall (Kasztanowa), reusing the clean 'lelewela'/'residential' framings
// above so the low 1.2m eye doesn't clip into roadside clutter a fresh spot might hit.
const SPOTS: Spot[] = [
  { name: 'lake', pos: [-215.5, -9.37], target: [-450, 70] },
  { name: 'lelewela', pos: [1360, -946], target: [1170.8, -982.9] },
  { name: 'poludnie', pos: [950, -860], target: [950, -906] },
  { name: 'main-road', pos: [396.1, -9.7], target: [425.4, -84.3] },
  { name: 'forest-edge', pos: [-300, -505], target: [-357.7, -505] },
  { name: 'pier', pos: [0, 45], target: [23.7, 77.1] },
  { name: 'bridge', pos: [375, 35], target: [401.75, 59.7] },
  { name: 'residential', pos: [1122.9, -401.4], target: [1218.8, -215.6] },
  { name: 'bonnet-road', pos: [1360, -946], target: [1170.8, -982.9], eye: 1.2 },
  { name: 'bonnet-pavement', pos: [1122.9, -401.4], target: [1218.8, -215.6], eye: 1.2 },
]

export function createReferenceShots() {
  if (!new URLSearchParams(location.search).has('shots')) return undefined
  let index = 0
  const label = document.createElement('div')
  Object.assign(label.style, {
    position: 'fixed',
    bottom: '8px',
    left: '8px',
    zIndex: '9999',
    background: 'rgba(0,0,0,.7)',
    color: '#fff',
    font: '13px/1.4 monospace',
    padding: '6px 10px',
  })
  const describe = () => `shot ${index + 1}/${SPOTS.length} · ${SPOTS[index].name}`
  label.textContent = describe()
  document.body.appendChild(label)
  // Driven from the devtools console (or an agent's JS evaluation), not keys,
  // so it never collides with the game's own arrow-key camera controls.
  ;(window as any).__shot = (i: number) => {
    index = ((i % SPOTS.length) + SPOTS.length) % SPOTS.length
    label.textContent = describe()
  }
  ;(window as any).__shotCount = SPOTS.length
  return {
    spot: () => SPOTS[index].pos,
    // Returns the spot's ground point, so the caller can re-centre the sun's
    // shadow frustum on it too (it otherwise tracks the hidden player).
    apply(camera: T.PerspectiveCamera, player: T.Object3D, ride: T.Object3D): Point {
      const spot = SPOTS[index]
      camera.position.set(spot.pos[0], land(spot.pos) + (spot.eye ?? 2.26), spot.pos[1])
      camera.rotation.set(0, angle(spot.pos, spot.target), 0, 'YXZ')
      if (camera.fov !== 70) {
        camera.fov = 70
        camera.updateProjectionMatrix()
      }
      camera.updateMatrixWorld()
      player.visible = false
      ride.visible = false
      return spot.pos
    },
  }
}

// Joachima Lelewela, start to end: the most pedestrian- and shop-dense
// street in the game (src/lelewela.ts), so the busiest to drive.
const ROUTE: Point[] = [
  [1370.6, -943.9],
  [1323.2, -957],
  [1301.4, -961.9],
  [1286.8, -959.8],
  [1261.2, -947.3],
  [1241.5, -945],
  [1218.6, -948.9],
  [1204.2, -955.6],
  [1178.2, -980.7],
  [1170.8, -982.9],
]
const SPEED = 11 // m/s, a brisk in-town drive

function pointAt(dist: number): { pos: Point; yaw: number } {
  let remain = dist
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1],
      b = ROUTE[i]
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (remain <= segLen || i === ROUTE.length - 1) {
      const f = Math.min(1, remain / segLen)
      return { pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], yaw: angle(a, b) }
    }
    remain -= segLen
  }
  return { pos: ROUTE[0], yaw: 0 }
}
const routeLength = ROUTE.slice(1).reduce(
  (sum, p, i) => sum + Math.hypot(p[0] - ROUTE[i][0], p[1] - ROUTE[i][1]),
  0,
)

export function createFrameRateRun() {
  if (!new URLSearchParams(location.search).has('benchrun')) return undefined
  let t = 0,
    done = false
  const samples: number[] = []
  function report() {
    const sorted = [...samples].sort((a, b) => a - b)
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length
    const p95 = sorted[Math.floor(sorted.length * 0.95)]
    const p99 = sorted[Math.floor(sorted.length * 0.99)]
    const text = `benchrun: avg ${avg.toFixed(2)}ms · p95 ${p95.toFixed(2)}ms · p99 ${p99.toFixed(2)}ms · ${sorted.length} frames`
    console.info(text)
    const el = document.createElement('div')
    Object.assign(el.style, {
      position: 'fixed',
      bottom: '8px',
      left: '8px',
      zIndex: '9999',
      background: 'rgba(0,0,0,.7)',
      color: '#9f9',
      font: '13px/1.4 monospace',
      padding: '6px 10px',
    })
    el.textContent = text
    document.body.appendChild(el)
    ;(window as any).__benchrunResult = { avg, p95, p99, frames: sorted.length }
  }
  return {
    get active() {
      return !done
    },
    step(dt: number, apply: (pos: Point, floor: number, yaw: number) => void) {
      if (done) return
      t += dt
      const dist = t * SPEED
      if (dist >= routeLength) {
        done = true
        report()
        return
      }
      const { pos, yaw } = pointAt(dist)
      apply(pos, land(pos), yaw)
    },
    record(dt: number) {
      if (!done) samples.push(dt * 1000)
    },
  }
}

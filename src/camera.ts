// D3: the car-only chase and bonnet cams. Walking and the scooter keep their camera in main.ts;
// this module only runs while car.driving() is true, and only moves `camera` — nothing here is
// sent over the network (spec: the camera is local-only in multiplayer).
import * as T from 'three'
import { land, offset, solid, type Point } from './geo'

export type CarCamFrame = {
  position: Point
  floor: number
  facing: number // car body yaw, rad
  speed: number // vx, m/s, signed (+forward)
  yawRate: number // rad/s
  accelX: number // forward body accel, m/s², from vehicle.ts's prevAx
  accelY: number // lateral body accel, m/s², from prevAy
  pitch: number // suspension pitch, rad
  roll: number // suspension roll, rad
  shiftPulse: number // 0..~0.22, decaying after a gearshift
  impactPulse: number // 0..1, decaying after a hard hit
  bumpPulse: number // 0..1, decaying after a kerb/pothole jolt
  bonnet?: { position: T.Vector3; quaternion: T.Quaternion } // undefined until a car is entered
  lookYaw: number // main.ts's free-look yaw — already eased back behind the car when released
  lookPitch: number
  dragging: boolean
}

export type CameraMode = 'chase' | 'bonnet'

const MODE_KEY = 'starachowice:cameraMode'
function loadMode(): CameraMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'bonnet' ? 'bonnet' : 'chase'
  } catch {
    return 'chase' // private windows and file:// pages may refuse storage; chase still works
  }
}
function saveMode(mode: CameraMode) {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    // Nothing to do: the choice just won't be remembered next time.
  }
}

// Critically damped spring: no overshoot, settles at a rate set by k. Same shape as the
// suspension spring in vehicle.ts.
function spring(value: number, rate: number, target: number, k: number, dt: number) {
  const accel = (target - value) * k - rate * 2 * Math.sqrt(k)
  return [value + rate * dt, rate + accel * dt] as const
}
function springAngle(value: number, rate: number, target: number, k: number, dt: number) {
  const diff = Math.atan2(Math.sin(target - value), Math.cos(target - value))
  const accel = diff * k - rate * 2 * Math.sqrt(k)
  return [value + rate * dt, rate + accel * dt] as const
}

const RADIUS = 7.6 // chase distance, matching the old driving branch in main.ts
const LIFT = 1.95
const BONNET_FOV_ADD = 6

export function createCarCamera() {
  let mode = loadMode()
  let camYaw = 0,
    camYawRate = 0
  let followLag = 0,
    followLagRate = 0
  let lateralLag = 0,
    lateralLagRate = 0
  let fovAdd = 0
  let shakePitch = 0,
    shakeYaw = 0,
    shakeRoll = 0
  let bonnetPitch = 0,
    bonnetRoll = 0
  // True for the one update() right after getting in a car or switching modes: snap straight to
  // the target instead of lagging in from stale state — a cut, never a swoop through geometry.
  let cut = true
  const scratchEuler = new T.Euler()

  function switchMode() {
    mode = mode === 'chase' ? 'bonnet' : 'chase'
    saveMode(mode)
    cut = true
  }
  // Call once, right after car.enter(): starts the rig facing the car instead of easing in.
  function entered(facing: number) {
    camYaw = facing
    camYawRate = followLag = followLagRate = lateralLag = lateralLagRate = 0
    cut = true
  }

  function update(camera: T.PerspectiveCamera, baseFov: number, f: CarCamFrame, dt: number) {
    // One shared shake source for both cameras: a cheap low-pass-filtered noise whose amplitude
    // follows the current bump/impact/shift pulses, so it decays with them automatically.
    const bump = Math.min(1, f.bumpPulse + f.impactPulse * 0.8 + (f.shiftPulse > 0.12 ? 0.3 : 0))
    shakeYaw = T.MathUtils.damp(shakeYaw, (Math.random() * 2 - 1) * bump * 0.012, 10, dt)
    shakePitch = T.MathUtils.damp(shakePitch, (Math.random() * 2 - 1) * bump * 0.01, 10, dt)
    shakeRoll = T.MathUtils.damp(shakeRoll, (Math.random() * 2 - 1) * bump * 0.016, 10, dt)

    if (mode === 'bonnet' && f.bonnet) updateBonnet(camera, baseFov, f, dt)
    else updateChase(camera, baseFov, f, dt)
    cut = false
  }

  function updateChase(camera: T.PerspectiveCamera, baseFov: number, f: CarCamFrame, dt: number) {
    // Looks a little into the corner: biases the chase heading by the yaw rate, unless the
    // player is already looking around manually.
    const cornerBias = f.dragging ? 0 : T.MathUtils.clamp(f.yawRate * 0.22, -0.16, 0.16)
    const targetYaw = f.lookYaw + cornerBias
    if (cut) {
      camYaw = targetYaw
      camYawRate = 0
    } else [camYaw, camYawRate] = springAngle(camYaw, camYawRate, targetYaw, 42, dt)

    // Collision-safe distance straight behind the car — the same ray the old chase cam used.
    let safeLength = RADIUS * Math.cos(f.lookPitch)
    for (let d = 0.35; d < safeLength; d += 0.2) {
      const behind = offset(f.position, camYaw, 0, -d)
      if (solid(behind, 0.14) || land(behind) > f.floor + LIFT - 0.39 + Math.tan(f.lookPitch) * d) {
        safeLength = Math.max(0.18, d - 0.21)
        break
      }
    }

    // Position lag: the rig trails the car's own acceleration a little, so braking, pulling
    // away and cornering shift the car within the frame instead of pinning it dead centre.
    const followTarget = T.MathUtils.clamp(-f.accelX * 0.1, -1.1, 0.5)
    const lateralTarget = T.MathUtils.clamp(f.accelY * 0.07, -0.45, 0.45)
    if (cut) {
      followLag = followTarget
      followLagRate = 0
      lateralLag = lateralTarget
      lateralLagRate = 0
    } else {
      ;[followLag, followLagRate] = spring(followLag, followLagRate, followTarget, 28, dt)
      ;[lateralLag, lateralLagRate] = spring(lateralLag, lateralLagRate, lateralTarget, 28, dt)
    }
    const length = T.MathUtils.clamp(safeLength + followLag, 0.3, safeLength)

    let eye = offset(f.position, camYaw, lateralLag, -length)
    let eyeY = f.floor + LIFT + Math.tan(f.lookPitch) * length
    // Backstop: the lag above only follows a straight-behind ray, so if it ever drifts
    // somewhere that ray didn't check, snap to the collision-safe point instead of clipping in.
    if (solid(eye, 0.14) || land(eye) > eyeY - 0.1) {
      eye = offset(f.position, camYaw, 0, -safeLength)
      eyeY = f.floor + LIFT + Math.tan(f.lookPitch) * safeLength
    }

    const widen = Math.min(10, Math.abs(f.speed) * 3.6 * 0.07)
    fovAdd = cut ? widen : T.MathUtils.damp(fovAdd, widen, 4, dt)
    camera.fov = baseFov + fovAdd
    camera.updateProjectionMatrix()
    camera.position.set(eye[0], eyeY, eye[1])
    camera.rotation.set(-f.lookPitch + shakePitch, camYaw + shakeYaw, shakeRoll, 'YXZ')
  }

  function updateBonnet(camera: T.PerspectiveCamera, baseFov: number, f: CarCamFrame, dt: number) {
    const b = f.bonnet!
    scratchEuler.setFromQuaternion(b.quaternion, 'YXZ')
    // Rigidly mounted, so position and heading track the body exactly; only the pitch/roll the
    // camera itself reads are lightly damped, so a sharp but small suspension twitch doesn't
    // turn into a jittery view.
    if (cut) {
      bonnetPitch = scratchEuler.x
      bonnetRoll = scratchEuler.z
    } else {
      bonnetPitch = T.MathUtils.damp(bonnetPitch, scratchEuler.x, 6, dt)
      bonnetRoll = T.MathUtils.damp(bonnetRoll, scratchEuler.z, 6, dt)
    }
    camera.fov = baseFov + BONNET_FOV_ADD
    camera.updateProjectionMatrix()
    camera.position.copy(b.position)
    camera.rotation.set(bonnetPitch + shakePitch * 0.4, scratchEuler.y, bonnetRoll + shakeRoll * 0.4, 'YXZ')
  }

  return {
    get mode() {
      return mode
    },
    switchMode,
    entered,
    update,
  }
}

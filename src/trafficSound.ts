import { filter, level, noise, rumble } from './audioUtil'
import {
  CHARACTER_FOR,
  loadCharacter,
  nearestStep,
  stepRate,
  type EngineCharacter,
  type LoadedCharacter,
} from './engineLoops'
import { carKinds } from './traffic'

// The four nearest AI cars within 40 m each get a quiet voice: tyre hiss plus an engine note, panned
// from the camera and fading with distance. A fixed pool, reassigned every 300 ms; a voice fades out
// before it moves to another car. The engine note is a recorded loop (reusing D4's player-car
// samples, pitched to the car's estimated rpm) once that car's character has streamed in, else the
// original oscillator — so there's never a gap while loading, and farther cars never get samples at
// all, just this cheap synthesised bed.
// Behind them a faint hum of the town: low-passed noise in two slowly drifting halves,
// louder the more moving cars are within 220 m.
type Car = { x: number; z: number; yaw: number; speed: number; kind?: number }
const RANGE = 40,
  VOICES = 4,
  VOICE_LEVEL = 0.022,
  HUM_LEVEL = 0.03,
  gears = [7.5, 13.5, 19, 25]

function townHum(ctx: BaseAudioContext) {
  const out = level(ctx)
  const sides = [-0.7, 0.7].map((side) => {
    const pan = ctx.createStereoPanner(),
      tone = filter(ctx, 'lowpass', 420, 0.5),
      swell = level(ctx, 0.5)
    pan.pan.value = side
    noise(ctx)
      .connect(filter(ctx, 'highpass', 70))
      .connect(tone)
      .connect(swell)
      .connect(pan)
      .connect(out)
    return { tone, swell, next: 0 }
  })
  out.connect(ctx.destination)
  // `busy` 0..1; every few seconds each side drifts, like cars passing a block or two away.
  return (busy: number) => {
    const t = ctx.currentTime
    out.gain.setTargetAtTime(HUM_LEVEL * busy, t, 1.2)
    for (const s of sides)
      if (t > s.next) {
        const span = 2 + Math.random() * 4
        s.next = t + span
        s.swell.gain.setTargetAtTime(0.35 + Math.random() * 0.65, t, span / 3)
        s.tone.frequency.setTargetAtTime(300 + Math.random() * 260, t, span / 3)
      }
  }
}

// A carKinds index (or carKinds.length + a bus model) to an engine character. Buses are treated
// as the heaviest diesel we have.
const characterFor = (kind: number | undefined): EngineCharacter | undefined =>
  kind === undefined ? undefined : kind >= carKinds.length ? 'van' : CHARACTER_FOR[carKinds[kind].type]

export function trafficSound(ctx: BaseAudioContext) {
  const wave = rumble(ctx),
    hum = townHum(ctx)
  const loaded = new Map<EngineCharacter, LoadedCharacter>()
  const requested = new Set<EngineCharacter>()
  const voices = [0.86, 0.95, 1.06, 1.17].slice(0, VOICES).map((pitch) => {
    const pan = ctx.createStereoPanner(),
      out = level(ctx),
      tone = filter(ctx, 'lowpass', 320, 0.5),
      oscGain = level(ctx, 1),
      sampleGain = level(ctx),
      hiss = level(ctx),
      tyres = filter(ctx, 'bandpass', 500, 0.6),
      osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    osc.connect(oscGain).connect(tone).connect(out)
    sampleGain.connect(out)
    noise(ctx).connect(tyres).connect(hiss).connect(out)
    out.connect(pan).connect(ctx.destination)
    osc.start()
    return {
      pitch,
      pan,
      out,
      tone,
      oscGain,
      sampleGain,
      hiss,
      tyres,
      osc,
      sample: undefined as
        { source: AudioBufferSourceNode; step: number; character: EngineCharacter } | undefined,
      car: undefined as Car | undefined,
      next: undefined as Car | undefined,
      until: 0,
    }
  })
  let pick = -1
  // `cars` nearest first; the listener is the camera position and yaw.
  return (cars: Car[], [x, z]: [number, number], yaw: number) => {
    const t = ctx.currentTime
    hum(Math.min(1, cars.filter((c) => Math.abs(c.speed) > 1).length / 10))
    if (!cars.length)
      for (const v of voices) {
        v.sample?.source.stop()
        ;[v.car, v.next, v.until, v.sample] = [undefined, undefined, 0, undefined]
      }
    if (t > pick) {
      pick = t + 0.3
      const near = cars.filter((c) => Math.hypot(c.x - x, c.z - z) < RANGE).slice(0, VOICES)
      for (const v of voices)
        if (v.car && !near.includes(v.car) && !v.next) [v.next, v.until] = [undefined, t + 0.25]
      for (const c of near) {
        const held = voices.find((v) => v.car === c && !v.next)
        if (held) held.until = 0
        if (held || voices.some((v) => v.car === c || v.next === c)) continue
        const v = voices.find((v) => !v.car && !v.next) ?? voices.find((v) => v.until && !v.next)
        if (v?.car) [v.next, v.until] = [c, v.until || t + 0.25]
        else if (v) v.car = c
        const character = characterFor(c.kind)
        if (character && !loaded.has(character) && !requested.has(character)) {
          requested.add(character)
          loadCharacter(ctx, character).then((data) => {
            if (data) loaded.set(character, data)
          })
        }
      }
    }
    for (const v of voices) {
      if (v.until && t >= v.until) [v.car, v.next, v.until] = [v.next, undefined, 0]
      const c = v.car
      if (!c || v.until) {
        v.out.gain.setTargetAtTime(0, t, 0.06)
        continue
      }
      const dx = c.x - x,
        dz = c.z - z,
        d = Math.max(1, Math.hypot(dx, dz)),
        sp = Math.abs(c.speed)
      const top = gears.find((g) => sp < g * 0.95) ?? gears[3],
        rpm = 850 + 5300 * (sp / top)
      const character = characterFor(c.kind)
      const data = character && loaded.get(character)
      if (data) {
        const step = nearestStep(data, rpm)
        if (!v.sample || v.sample.character !== character || v.sample.step !== step) {
          v.sample?.source.stop()
          const source = ctx.createBufferSource()
          source.buffer = data.on[step]
          source.loop = true
          source.connect(v.sampleGain)
          source.start()
          v.sample = { source, step, character }
        }
        v.sample.source.playbackRate.setTargetAtTime(stepRate(data, step, rpm), t, 0.08)
        v.oscGain.gain.setTargetAtTime(0, t, 0.15)
        v.sampleGain.gain.setTargetAtTime(1, t, 0.15)
      } else {
        // A slight doppler: closing in raises the pitch, pulling away lowers it.
        const closing = (c.speed * (Math.sin(c.yaw) * dx + Math.cos(c.yaw) * dz)) / d
        v.osc.frequency.setTargetAtTime((rpm / 60) * v.pitch * (1 + closing / 680), t, 0.08)
        v.oscGain.gain.setTargetAtTime(1, t, 0.15)
        v.sampleGain.gain.setTargetAtTime(0, t, 0.15)
      }
      v.tone.frequency.setTargetAtTime(280 + sp * 22, t, 0.1)
      v.hiss.gain.setTargetAtTime(Math.min(1, sp / 12) * 1.4, t, 0.1)
      v.tyres.frequency.setTargetAtTime(380 + sp * 30, t, 0.1)
      v.pan.pan.setTargetAtTime(
        Math.max(-0.85, Math.min(0.85, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d)),
        t,
        0.08,
      )
      const fade = (1 - Math.min(1, d / RANGE)) ** 1.6
      v.out.gain.setTargetAtTime(VOICE_LEVEL * fade * (0.5 + 0.5 * Math.min(1, sp / 8)), t, 0.1)
    }
  }
}

import { filter, level, noise, rumble } from './audioUtil'
import { CHARACTER_FOR, loadCharacter, recordedEngine, type EngineCharacter } from './engineLoops'
import type { VehicleType } from './vehicle'

export type DriveSound = {
  type: VehicleType
  slip: number // 0 = planted, 1 = at peak slip, past it the tyres are sliding
  braking: number // 0..1, pedal-brake or handbrake intensity while rolling
  shift: number // 0..1, how deep into a gear-shift dip the engine is
}
const ZERO_DYN: DriveSound = { type: 'cityCar', slip: 0, braking: 0, shift: 0 }

export function carSound(ctx: BaseAudioContext) {
  // The synthesised four-cylinder: the permanent fallback. It plays until a character's
  // recordings finish streaming in, and forever if they fail to load — never silence.
  const synthOut = level(ctx)
  synthOut.connect(ctx.destination)
  const warm = filter(ctx, 'lowpass', 300, 0.5),
    soft = filter(ctx, 'lowpass', 300, 0.5)
  warm.connect(soft).connect(synthOut)
  const wave = rumble(ctx)
  const cylinders = [0, 6].map((cents) => {
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    osc.detune.value = cents
    osc.connect(warm)
    osc.start()
    return osc
  })
  const intake = level(ctx)
  noise(ctx)
    .connect(filter(ctx, 'bandpass', 520, 0.9))
    .connect(intake)
    .connect(synthOut)
  const exhaust = level(ctx, 0.5)
  noise(ctx)
    .connect(filter(ctx, 'lowpass', 150))
    .connect(exhaust)
    .connect(synthOut)

  // Recorded engine: swapped in once a character's loops are decoded, and rebuilt if the player
  // changes to a different character (gets into a different parked car).
  let recorded: ReturnType<typeof recordedEngine> | undefined
  let recordedCharacter: EngineCharacter | undefined
  let pendingCharacter: EngineCharacter | undefined
  function useCharacter(character: EngineCharacter) {
    if (character === pendingCharacter || character === recordedCharacter) return
    pendingCharacter = character
    loadCharacter(ctx, character).then((data) => {
      if (!data || pendingCharacter !== character) return
      recorded?.stop()
      recorded = recordedEngine(ctx, data)
      recorded.out.connect(ctx.destination)
      recordedCharacter = character
    })
  }

  // Tyre squeal: a resonant noise band that rises past peak slip, plus a lighter scrub under
  // hard braking even before the tyres properly break away.
  const squealTone = filter(ctx, 'bandpass', 1900, 6),
    squealLevel = level(ctx)
  noise(ctx).connect(squealTone).connect(squealLevel).connect(ctx.destination)
  // Wind: broadband hiss rising with the square of speed.
  const windLevel = level(ctx)
  noise(ctx)
    .connect(filter(ctx, 'highpass', 1200, 0.4))
    .connect(windLevel)
    .connect(ctx.destination)
  // Road roar: a lower, speed-driven texture through the tyres. Speed only for now — surfaces (R3)
  // aren't in yet, so every road sounds the same.
  const roadTone = filter(ctx, 'bandpass', 260, 0.8),
    roadLevel = level(ctx)
  noise(ctx).connect(roadTone).connect(roadLevel).connect(ctx.destination)

  function thud(strength: number, pitch = 110) {
    const t = ctx.currentTime
    const pulse = ctx.createOscillator(),
      amp = level(ctx)
    pulse.frequency.setValueAtTime(pitch, t)
    pulse.frequency.exponentialRampToValueAtTime(pitch * 0.35, t + 0.16)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(0.05 + strength * 0.2, t + 0.005)
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.22)
    pulse.connect(amp).connect(ctx.destination)
    pulse.start(t)
    pulse.stop(t + 0.23)
  }
  // A duller, lower one-shot for a kerb or a hard suspension jolt — distinct from the collision
  // `thud` above, which fires on the 2D-grid wall/car bump instead.
  function bump(strength: number) {
    const t = ctx.currentTime
    const pulse = ctx.createOscillator(),
      amp = level(ctx)
    pulse.frequency.setValueAtTime(70, t)
    pulse.frequency.exponentialRampToValueAtTime(42, t + 0.1)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(Math.min(0.09, 0.02 + strength * 0.09), t + 0.004)
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.15)
    pulse.connect(amp).connect(ctx.destination)
    pulse.start(t)
    pulse.stop(t + 0.16)
  }

  // A slow random walk in pitch and level keeps the fallback engine from droning.
  let drift = 0,
    sway = 0
  return Object.assign(
    (rpm: number, load: number, speed: number, dyn: DriveSound = ZERO_DYN) => {
      const t = ctx.currentTime
      if (!rpm) {
        synthOut.gain.setTargetAtTime(0, t, 0.05)
        recorded?.out.gain.setTargetAtTime(0, t, 0.05)
        squealLevel.gain.setTargetAtTime(0, t, 0.05)
        windLevel.gain.setTargetAtTime(0, t, 0.05)
        roadLevel.gain.setTargetAtTime(0, t, 0.05)
        return
      }
      useCharacter(CHARACTER_FOR[dyn.type])
      const effLoad = load * (1 - dyn.shift * 0.7)
      if (recorded && recordedCharacter === CHARACTER_FOR[dyn.type]) {
        recorded.update(rpm, effLoad, dyn.shift)
        recorded.out.gain.setTargetAtTime(1, t, 0.3)
        synthOut.gain.setTargetAtTime(0, t, 0.3)
      } else {
        drift = (drift + (Math.random() - 0.5) * 0.1) * 0.985
        sway = (sway + (Math.random() - 0.5) * 0.06) * 0.985
        const revs = Math.min(1, Math.max(0, (rpm - 850) / 5300))
        for (const osc of cylinders) osc.frequency.setTargetAtTime((rpm / 60) * (1 + drift * 0.006), t, 0.05)
        const cutoff = 300 + revs * 350 + effLoad * 550
        warm.frequency.setTargetAtTime(cutoff, t, 0.08)
        soft.frequency.setTargetAtTime(cutoff * 1.15, t, 0.08)
        intake.gain.setTargetAtTime(0.1 + effLoad * 0.9, t, 0.08)
        synthOut.gain.setTargetAtTime((0.0048 + revs * 0.0025 + effLoad * 0.007) * (1 + sway * 0.08), t, 0.09)
        recorded?.out.gain.setTargetAtTime(0, t, 0.3)
      }
      const squeal = Math.min(1, Math.max(0, dyn.slip - 0.6) / 0.6) + dyn.braking * 0.15
      squealTone.frequency.setTargetAtTime(1700 + Math.min(1, dyn.slip) * 500, t, 0.08)
      squealLevel.gain.setTargetAtTime(Math.min(1, squeal) * 0.05, t, 0.05)
      windLevel.gain.setTargetAtTime(Math.min(1, (speed / 32) ** 2) * 0.05, t, 0.2)
      roadTone.frequency.setTargetAtTime(220 + speed * 10, t, 0.1)
      roadLevel.gain.setTargetAtTime(Math.min(1, speed / 25) * 0.05, t, 0.12)
    },
    { thud, bump },
  )
}

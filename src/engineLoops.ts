import { level } from './audioUtil'
import type { VehicleType } from './vehicle'

// The 3 recorded engine characters D4 ships: a small petrol four-cylinder, a diesel (the SUV's
// heavier, lower note) and a van (heavier still). Loops live under public/audio/engines/<character>/
// as <rpm>-on.m4a / <rpm>-off.m4a — mono AAC, trimmed and loop-matched by scripts/engine-audio.mjs.
// Sources and licences: CREDITS.md.
export type EngineCharacter = 'petrol' | 'diesel' | 'van'

export const CHARACTER_FOR: Record<VehicleType, EngineCharacter> = {
  cityCar: 'petrol',
  hatchback: 'petrol',
  estate: 'petrol',
  suv: 'diesel',
  van: 'van',
}

// Reference rpm each loop pair was cut at (quietest first) — see scripts/engine-audio.mjs for the
// exact cut points. The player pitch-corrects around these labels to match the engine's exact
// current rpm and crossfades by proximity between neighbouring steps. Fewer steps for diesel and
// van: the source recordings (CREDITS.md) don't hold more distinct, clean rpm plateaus than this.
const STEPS: Record<EngineCharacter, readonly number[]> = {
  petrol: [900, 2200, 3800, 5200],
  diesel: [900, 1800, 3200],
  van: [900, 1900, 3000],
}

const EXT = 'm4a'

export type LoadedCharacter = { steps: readonly number[]; on: AudioBuffer[]; off: AudioBuffer[] }

async function fetchBuffer(ctx: BaseAudioContext, url: string) {
  const data = await (await fetch(url)).arrayBuffer()
  return ctx.decodeAudioData(data)
}

const cache = new WeakMap<BaseAudioContext, Map<EngineCharacter, Promise<LoadedCharacter | null>>>()
// Fetches and decodes a character's loops once per context; a second call (another car of the
// same character, or traffic) reuses the same promise and buffers. Resolves null — never
// throws — on a 404 or offline, so callers can keep the synthesised fallback playing forever.
export function loadCharacter(ctx: BaseAudioContext, character: EngineCharacter) {
  let forCtx = cache.get(ctx)
  if (!forCtx) cache.set(ctx, (forCtx = new Map()))
  let p = forCtx.get(character)
  if (!p) {
    const steps = STEPS[character]
    const base = `${import.meta.env.BASE_URL}audio/engines/${character}/`
    p = Promise.all([
      Promise.all(steps.map((rpm) => fetchBuffer(ctx, `${base}${rpm}-on.${EXT}`))),
      Promise.all(steps.map((rpm) => fetchBuffer(ctx, `${base}${rpm}-off.${EXT}`))),
    ])
      .then(([on, off]) => ({ steps, on, off }))
      .catch(() => null)
    forCtx.set(character, p)
  }
  return p
}

// The nearest on-load step for a cheap traffic voice: its buffer's index and the playback rate
// that pitches it exactly to `rpm`. No allocation — called every ~300ms per near car, not per frame.
export function nearestStep(data: LoadedCharacter, rpm: number) {
  let step = 0,
    best = Infinity
  for (let i = 0; i < data.steps.length; i++) {
    const d = Math.abs(data.steps[i] - rpm)
    if (d < best) [best, step] = [d, i]
  }
  return step
}
export const stepRate = (data: LoadedCharacter, step: number, rpm: number) =>
  Math.max(0.5, Math.min(2, rpm / data.steps[step]))

// The player's own engine: an always-on wavetable. Every step's on-load and off-load loop plays
// continuously from load, so there is nothing to start, stop or click once rpm or load move —
// only two crossfades (by rpm-step proximity, and on/off by load) that update one AudioParam
// each per step, no allocation. `out` is the mix the caller connects onward.
export function recordedEngine(ctx: BaseAudioContext, data: LoadedCharacter) {
  const out = level(ctx, 1)
  const voices = data.steps.map((rpm, i) => {
    const onSrc = ctx.createBufferSource(),
      offSrc = ctx.createBufferSource(),
      onGain = level(ctx, 0),
      offGain = level(ctx, 0),
      stepGain = level(ctx, 0)
    onSrc.buffer = data.on[i]
    offSrc.buffer = data.off[i]
    onSrc.loop = offSrc.loop = true
    onSrc.connect(onGain).connect(stepGain)
    offSrc.connect(offGain).connect(stepGain)
    stepGain.connect(out)
    onSrc.start()
    offSrc.start()
    return { rpm, onSrc, offSrc, onGain, offGain, stepGain }
  })

  function update(rpm: number, load: number, shift: number) {
    const t = ctx.currentTime
    let lo = 0
    while (lo < voices.length - 2 && voices[lo + 1].rpm < rpm) lo++
    const hi = Math.min(lo + 1, voices.length - 1)
    const span = voices[hi].rpm - voices[lo].rpm || 1
    const frac = hi === lo ? 0 : Math.max(0, Math.min(1, (rpm - voices[lo].rpm) / span))
    // Equal-power crossfades: step proximity and on/off load.
    const onLevel = Math.sin(load * Math.PI * 0.5),
      offLevel = Math.cos(load * Math.PI * 0.5),
      dip = 1 - Math.min(1, shift) * 0.6
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i],
        weight = i === lo ? 1 - frac : i === hi ? frac : 0
      const rate = Math.max(0.5, Math.min(2, rpm / v.rpm))
      v.onSrc.playbackRate.setTargetAtTime(rate, t, 0.05)
      v.offSrc.playbackRate.setTargetAtTime(rate, t, 0.05)
      v.stepGain.gain.setTargetAtTime(weight * dip, t, 0.08)
      v.onGain.gain.setTargetAtTime(onLevel, t, 0.08)
      v.offGain.gain.setTargetAtTime(offLevel, t, 0.08)
    }
  }
  function stop() {
    for (const v of voices) {
      v.onSrc.stop()
      v.offSrc.stop()
    }
    out.disconnect()
  }
  return { out, update, stop }
}

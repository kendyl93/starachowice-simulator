// Small Web Audio helpers shared by the synthesised layers (carSound.ts, trafficSound.ts) and
// the recorded-loop player (engineLoops.ts).

// A calm small petrol four-cylinder wave: one oscillator at half the firing rate (rpm/60) with a
// custom wave whose firing harmonics (rpm/30 and up) fall off steeply, plus a trace of the half
// orders for an uneven idle.
export function rumble(ctx: BaseAudioContext) {
  const real = new Float32Array(17),
    imag = new Float32Array(17)
  for (let k = 1; k <= 16; k++) imag[k] = k % 2 ? 0.1 / k : (k / 2) ** -1.5
  return ctx.createPeriodicWave(real, imag)
}
// Two seconds of noise, looped behind filters that hide the seam. One buffer per context.
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()
export function noise(ctx: BaseAudioContext) {
  if (!noises.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    noises.set(ctx, buffer)
  }
  const source = ctx.createBufferSource()
  source.buffer = noises.get(ctx)!
  source.loop = true
  source.start()
  return source
}
export function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = frequency
  f.Q.value = q
  return f
}
export function level(ctx: BaseAudioContext, value = 0) {
  const g = ctx.createGain()
  g.gain.value = value
  return g
}

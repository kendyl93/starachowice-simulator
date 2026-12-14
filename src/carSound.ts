// A calm small petrol four-cylinder. One oscillator runs at half the firing rate (rpm/60) with
// a custom wave: the firing harmonics (rpm/30 and up) fall off steeply, plus a trace of the
// half orders for an uneven idle. Two low-passes in series keep it a warm rumble; they open
// with revs and load. No bare saw or square and nothing sustained above about 1 kHz.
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

export function carSound(ctx: BaseAudioContext) {
  const bus = level(ctx)
  bus.connect(ctx.destination)
  // Body: two copies a few cents apart beat slowly, so the note breathes.
  const warm = filter(ctx, 'lowpass', 300, 0.5),
    soft = filter(ctx, 'lowpass', 300, 0.5)
  warm.connect(soft).connect(bus)
  const wave = rumble(ctx)
  const cylinders = [0, 6].map((cents) => {
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    osc.detune.value = cents
    osc.connect(warm)
    osc.start()
    return osc
  })
  // Intake hiss comes in on throttle; a low exhaust breath is always there.
  const intake = level(ctx),
    exhaust = level(ctx, 0.5)
  noise(ctx)
    .connect(filter(ctx, 'bandpass', 520, 0.9))
    .connect(intake)
    .connect(bus)
  noise(ctx)
    .connect(filter(ctx, 'lowpass', 150))
    .connect(exhaust)
    .connect(bus)
  // Tyre roar rises with road speed.
  const road = filter(ctx, 'bandpass', 260),
    roar = level(ctx)
  noise(ctx).connect(road).connect(roar).connect(ctx.destination)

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

  // A slow random walk in pitch and level keeps it from droning.
  let drift = 0,
    sway = 0
  return Object.assign(
    (rpm: number, load: number, speed: number) => {
      const t = ctx.currentTime
      if (!rpm) {
        bus.gain.setTargetAtTime(0, t, 0.05)
        roar.gain.setTargetAtTime(0, t, 0.05)
        return
      }
      drift = (drift + (Math.random() - 0.5) * 0.1) * 0.985
      sway = (sway + (Math.random() - 0.5) * 0.06) * 0.985
      const revs = Math.min(1, Math.max(0, (rpm - 850) / 5300))
      for (const osc of cylinders) osc.frequency.setTargetAtTime((rpm / 60) * (1 + drift * 0.006), t, 0.05)
      const cutoff = 300 + revs * 350 + load * 550
      warm.frequency.setTargetAtTime(cutoff, t, 0.08)
      soft.frequency.setTargetAtTime(cutoff * 1.15, t, 0.08)
      intake.gain.setTargetAtTime(0.1 + load * 0.9, t, 0.08)
      // Very soft at idle, a little more with revs, clearly more under load.
      bus.gain.setTargetAtTime((0.0048 + revs * 0.0025 + load * 0.007) * (1 + sway * 0.08), t, 0.09)
      road.frequency.setTargetAtTime(220 + speed * 14, t, 0.1)
      roar.gain.setTargetAtTime(Math.min(1, speed / 25) * 0.045, t, 0.12)
    },
    { thud },
  )
}

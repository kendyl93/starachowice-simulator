// Small four-cylinder: two firing pulses per revolution, so the pitch follows the
// rev counter. A lowpass opens under load; tyre roar rises with road speed.
export function carSound(ctx: AudioContext) {
  const bus = ctx.createGain()
  bus.gain.value = 0
  bus.connect(ctx.destination)
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.Q.value = 1.6
  tone.connect(bus)
  const voices = (
    [
      ['sawtooth', 1, 0.5],
      ['square', 0.5, 0.32],
      ['sawtooth', 2.01, 0.16],
    ] as const
  ).map(([type, ratio, level]) => {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.type = type
    gain.gain.value = level
    osc.connect(gain).connect(tone)
    osc.start()
    return { osc, ratio }
  })
  // Two seconds of noise loop under the bandpass; the filter hides the seam.
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const tyres = ctx.createBufferSource()
  tyres.buffer = noise
  tyres.loop = true
  const road = ctx.createBiquadFilter()
  road.type = 'bandpass'
  road.frequency.value = 260
  road.Q.value = 0.7
  const roar = ctx.createGain()
  roar.gain.value = 0
  tyres.connect(road).connect(roar).connect(ctx.destination)
  tyres.start()

  // A wall at speed thuds low; a soft thump (higher pitch) is someone knocked aside.
  function thud(strength: number, pitch = 110) {
    const t = ctx.currentTime
    const pulse = ctx.createOscillator(),
      amp = ctx.createGain()
    pulse.frequency.setValueAtTime(pitch, t)
    pulse.frequency.exponentialRampToValueAtTime(pitch * 0.35, t + 0.16)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(0.05 + strength * 0.2, t + 0.005)
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.22)
    pulse.connect(amp).connect(ctx.destination)
    pulse.start(t)
    pulse.stop(t + 0.23)
  }

  return Object.assign(
    (rpm: number, load: number, speed: number) => {
      const t = ctx.currentTime
      if (!rpm) {
        bus.gain.setTargetAtTime(0, t, 0.05)
        roar.gain.setTargetAtTime(0, t, 0.05)
        return
      }
      const firing = rpm / 30
      for (const { osc, ratio } of voices) osc.frequency.setTargetAtTime(firing * ratio, t, 0.03)
      tone.frequency.setTargetAtTime(180 + rpm * 0.09 + load * 700, t, 0.06)
      // Idle sits low; the engine only comes forward under load and high revs.
      const revs = Math.min(1, Math.max(0, (rpm - 850) / 5300))
      bus.gain.setTargetAtTime(0.011 + revs * 0.008 + load * 0.026, t, 0.08)
      road.frequency.setTargetAtTime(220 + speed * 14, t, 0.1)
      roar.gain.setTargetAtTime(Math.min(1, speed / 25) * 0.045, t, 0.12)
    },
    { thud },
  )
}

// Quiet hub drive: the motor is audible under load, not as a continuous
// pitched note. Road texture and slipstream continue while coasting.
export function scooterSound(ctx: AudioContext) {
  const bus = ctx.createGain()
  bus.connect(ctx.destination)
  function band(frequency: number, q: number) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const level = ctx.createGain()
    level.gain.value = 0
    filter.connect(level).connect(bus)
    return { filter, level }
  }
  const rubber = band(210, 0.65),
    air = band(1450, 0.52),
    hub = band(90, 5)
  const sources = new Set<AudioBufferSourceNode>()
  let until = 0
  // Queue fresh noise, including sparse road grit, one buffer ahead. Filter
  // state carries over across boundaries; no repeating sample or tick.
  function queue() {
    const buffer = ctx.createBuffer(2, ctx.sampleRate, ctx.sampleRate)
    const contact = buffer.getChannelData(0),
      wind = buffer.getChannelData(1)
    let grit = 0
    for (let i = 0; i < contact.length; i++) {
      grit = Math.random() < 9 / ctx.sampleRate ? Math.random() * 0.7 : grit * 0.997
      contact[i] = (Math.random() * 2 - 1) * (0.48 + grit)
      wind[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    const splitter = ctx.createChannelSplitter(2)
    source.buffer = buffer
    source.connect(splitter)
    splitter.connect(rubber.filter, 0)
    splitter.connect(hub.filter, 0)
    splitter.connect(air.filter, 1)
    sources.add(source)
    source.onended = () => {
      source.disconnect()
      splitter.disconnect()
      if (sources.delete(source)) queue()
    }
    until = Math.max(ctx.currentTime, until)
    source.start(until)
    until += buffer.duration
  }

  let previous = 0,
    lastTime = 0,
    flying = false,
    nextJoint = 0
  function tap(strength: number) {
    const t = ctx.currentTime
    const pulse = ctx.createOscillator(),
      amp = ctx.createGain()
    pulse.frequency.setValueAtTime(154, t)
    pulse.frequency.exponentialRampToValueAtTime(58, t + 0.052)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(strength, t + 0.003)
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.068)
    pulse.connect(amp).connect(bus)
    pulse.start(t)
    pulse.stop(t + 0.07)
  }

  return (speed: number, throttle: boolean, airborne: boolean, decking = false) => {
    const t = ctx.currentTime,
      v = Math.min(16, Math.abs(speed))
    if (v < 0.12) {
      if (!sources.size) return
      for (const source of sources) source.stop(t + 0.08)
      sources.clear()
      previous = until = nextJoint = 0
      flying = false
      for (const channel of [rubber, air, hub]) channel.level.gain.setTargetAtTime(0, t, 0.012)
      return
    }
    if (!sources.size) {
      queue()
      queue()
    }
    const rate = v / 16
    const acceleration = (v - previous) / Math.max(0.008, t - lastTime)
    const load = throttle && !airborne ? Math.min(1, Math.max(0, acceleration / 11)) : 0
    hub.filter.frequency.setTargetAtTime(76 + rate * 154, t, 0.065)
    hub.level.gain.setTargetAtTime(load * 0.32, t, 0.06)
    rubber.filter.frequency.setTargetAtTime((decking ? 135 : 195) + rate * 92, t, 0.09)
    rubber.level.gain.setTargetAtTime(airborne ? 0 : Math.sqrt(rate) * 0.118, t, 0.032)
    air.level.gain.setTargetAtTime(0.029 * rate * rate, t, 0.18)
    if (flying && !airborne) tap(0.033)
    if (decking && !airborne) {
      nextJoint -= v * Math.min(0.1, t - lastTime)
      if (nextJoint <= 0) {
        tap(0.008 + 0.012 * rate)
        nextJoint = 1.5 + Math.random() * 0.75
      }
    }
    previous = v
    lastTime = t
    flying = airborne
  }
}

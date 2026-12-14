// MBNP church bells, synthesized: inharmonic partials (hum, prime, minor
// tierce, quint, nominal and upper partials) with exponential decay. Three
// bells of different size swing at their own period, so the pattern drifts.
const partials: [ratio: number, level: number, decay: number][] = [
  [0.5, 0.32, 1],
  [1, 0.42, 0.72],
  [1.19, 0.34, 0.55],
  [1.51, 0.16, 0.36],
  [2, 0.5, 0.42],
  [2.51, 0.17, 0.22],
  [3.01, 0.18, 0.17],
  [5.43, 0.08, 0.03],
]
const bells = [
  { prime: 196, swing: 2.3, ring: 7.5 },
  { prime: 247, swing: 1.86, ring: 6 },
  { prime: 294, swing: 1.55, ring: 5 },
]
export const belfry: [number, number] = [950, -906]

export function churchBells(ctx: AudioContext) {
  const air = ctx.createBiquadFilter(),
    bus = ctx.createGain()
  air.type = 'lowpass'
  bus.gain.value = 0
  air.connect(bus).connect(ctx.destination)
  let end = 0,
    start = 0,
    cutoff = 8000,
    level = 0
  const next = bells.map(() => 0)

  function strike(bell: (typeof bells)[number], t: number, force: number) {
    for (const [ratio, amp, decay] of partials) {
      const f = bell.prime * ratio * (1 + (Math.random() - 0.5) * 0.002)
      if (f > cutoff * 1.6) continue // Distant highs are filtered away anyway.
      const tone = ctx.createOscillator(),
        env = ctx.createGain(),
        span = bell.ring * decay
      tone.frequency.value = f
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(amp * force * 0.09, t + 0.004)
      env.gain.exponentialRampToValueAtTime(0.0001, t + span)
      tone.connect(env).connect(air)
      tone.onended = () => env.disconnect()
      tone.start(t)
      tone.stop(t + span)
    }
  }

  return {
    // Start a peal lasting `seconds`; bells join one after another.
    peal(seconds: number) {
      start = ctx.currentTime + 0.1
      end = start + seconds
      bells.forEach((b, i) => (next[i] = start + i * 0.7 + Math.random() * 0.3))
    },
    // Per frame: metres from the church, 0 when muted or hidden.
    update(metres: number, audible: boolean) {
      const t = ctx.currentTime
      level = audible ? Math.min(1, Math.max(0, (285 - metres) / 245)) ** 2 : 0
      cutoff = 9000 - Math.min(1, metres / 285) * 7600
      bus.gain.setTargetAtTime(level, t, 0.15)
      air.frequency.setTargetAtTime(cutoff, t, 0.15)
      if (t > end) return
      bells.forEach((b, i) => {
        if (next[i] < t - 0.1) next[i] = t // Skip strokes missed while paused.
        while (next[i] < Math.min(end, t + 0.15)) {
          // The swing builds up over the first strokes and dies out at the end.
          const force = Math.min(1, (next[i] - start) / 4 + 0.35, (end - next[i]) / 3 + 0.25)
          if (level > 0) strike(b, next[i], force * (0.85 + Math.random() * 0.15))
          next[i] += b.swing * (0.97 + Math.random() * 0.06)
        }
      })
    },
  }
}

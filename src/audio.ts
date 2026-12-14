import { clips } from './voices'
import { scooterSound } from './scooterSound'

export function gameAudio(button: HTMLElement) {
  let enabled = true
  let ctx: AudioContext | undefined
  let motor: ReturnType<typeof scooterSound> | undefined
  const pings = new Set<OscillatorNode>()
  const audible = () => enabled && !document.hidden

  function unlock() {
    if (!audible() || ctx?.state === 'running' || !window.AudioContext) return
    try {
      ctx ??= new AudioContext()
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    } catch {
      // Gameplay and system speech still work if Web Audio is unavailable.
    }
  }
  window.addEventListener('keydown', unlock)
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)

  function ping(frequency: number, duration = 0.16) {
    if (!audible() || !ctx) return
    const tone = ctx.createOscillator()
    const volume = ctx.createGain()
    tone.frequency.value = frequency
    const now = ctx.currentTime
    volume.gain.setValueAtTime(0.07, now)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    tone.connect(volume).connect(ctx.destination)
    pings.add(tone)
    tone.onended = () => pings.delete(tone)
    tone.start(now)
    tone.stop(now + duration)
  }

  function drive(speed: number, throttle = false, airborne = false, decking = false) {
    if (!ctx || !audible()) return
    if (speed) motor ??= scooterSound(ctx)
    motor?.(speed, throttle, airborne, decking)
  }

  const synth = window.speechSynthesis
  synth?.getVoices() // Local fallback for new lines that don't have a recording yet.
  let utterance: SpeechSynthesisUtterance | undefined
  let recording: AudioBufferSourceNode | undefined
  let conversation = 0
  function stopSpeech() {
    conversation++
    if (utterance) {
      utterance = undefined
      synth.cancel()
    }
    recording?.stop()
    recording = undefined
  }

  async function speak(text: string, speaker: number) {
    stopSpeech()
    if (!audible()) return
    const id = conversation
    const clip = clips[text]
    if (ctx && clip) {
      const data = Uint8Array.from(atob(clip), (c) => c.charCodeAt(0))
      const buffer = await ctx.decodeAudioData(data.buffer).catch(() => null)
      // The player may already have closed the dialog during decoding.
      if (id !== conversation || !audible()) return
      if (buffer) {
        recording = ctx.createBufferSource()
        recording.buffer = buffer
        recording.connect(ctx.destination)
        recording.start()
        return
      }
    }
    const voices = synth?.getVoices().filter((v) => v.localService && /^pl(?:[-_]|$)/i.test(v.lang))
    if (!voices?.length || !window.SpeechSynthesisUtterance) return
    const line = new SpeechSynthesisUtterance(text)
    line.voice = voices[speaker % voices.length]
    line.lang = line.voice.lang
    line.pitch = 1.08 - (speaker % 3) * 0.08
    const clear = () => {
      if (utterance === line) utterance = undefined
    }
    line.onend = line.onerror = clear
    utterance = line
    synth.speak(line)
  }

  function silence() {
    stopSpeech()
    motor?.(0, false, false)
    for (const tone of pings) tone.stop()
    pings.clear()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence()
  })
  button.onclick = () => {
    enabled = !enabled
    button.setAttribute('aria-pressed', `${enabled}`)
    button.title = enabled ? 'Wycisz dźwięk' : 'Włącz dźwięk'
    if (!enabled) return silence()
    unlock()
    ping(730, 0.4)
  }
  return { ping, drive, speak, silence, stopSpeech }
}

import { clips } from './voices'
import { carSound } from './carSound'
import { scooterSound } from './scooterSound'
import { trafficSound } from './trafficSound'
import { churchBells } from './bells'

export function gameAudio(button: HTMLElement) {
  let enabled = true
  let ctx: AudioContext | undefined
  let motor: ReturnType<typeof scooterSound> | undefined
  let engine: ReturnType<typeof carSound> | undefined
  let traffic: ReturnType<typeof trafficSound> | undefined
  let bells: ReturnType<typeof churchBells> | undefined
  const pings = new Set<OscillatorNode>()
  const audible = () => enabled && !document.hidden
  const synth = window.speechSynthesis
  synth?.getVoices() // Local fallback for new lines that don't have a recording yet.

  // iOS mutes Web Audio with the ring/silent switch unless the page claims media playback (iOS 17+).
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback'

  let primed = false
  function unlock() {
    // Mobile browsers only start sound from a gesture that grants user activation:
    // a touch's pointerdown doesn't, its pointerup/touchend/click do.
    if (navigator.userActivation && !navigator.userActivation.isActive) return
    // iOS only lets speech start from a gesture; prime it so later resident lines can play.
    if (!primed && audible() && window.SpeechSynthesisUtterance) {
      primed = true
      const hush = new SpeechSynthesisUtterance(' ')
      hush.volume = 0
      synth?.speak(hush)
    }
    if (!audible() || ctx?.state === 'running' || !window.AudioContext) return
    try {
      ctx ??= new AudioContext()
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    } catch {
      // Gameplay and system speech still work if Web Audio is unavailable.
    }
  }
  for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'])
    window.addEventListener(type, unlock, { capture: true })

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

  // Every frame at the wheel; rpm 0 switches the engine off.
  function car(rpm: number, load: number, speed: number) {
    if (!ctx || !audible()) return
    if (rpm) engine ??= carSound(ctx)
    engine?.(rpm, load, speed)
  }
  // Every frame: AI cars nearest first, heard from the camera. No cars fades them all out.
  type Car = Parameters<ReturnType<typeof trafficSound>>[0][number]
  function cars(list: Car[], at: [number, number] = [0, 0], yaw = 0) {
    if (!ctx || ctx.state !== 'running' || (!traffic && (!audible() || !list.length))) return
    traffic ??= trafficSound(ctx)
    traffic(audible() ? list : [], at, yaw)
  }
  function thud(strength: number, pitch?: number) {
    if (ctx && audible()) engine?.thud(strength, pitch)
  }

  // Ambient: call every frame with the player's distance to the church.
  function ring(metres: number) {
    if (ctx?.state !== 'running') return
    bells ??= churchBells(ctx)
    bells.update(metres, audible())
  }
  function peal(seconds: number) {
    if (ctx?.state === 'running' && audible()) bells?.peal(seconds)
  }

  let utterance: SpeechSynthesisUtterance | undefined
  let recording: AudioBufferSourceNode | undefined
  let conversation = 0
  let finished: (() => void) | undefined
  function stopSpeech() {
    conversation++
    if (utterance) {
      utterance = undefined
      synth.cancel()
    }
    recording?.stop()
    recording = undefined
    const done = finished
    finished = undefined
    done?.()
  }

  // One voice at a time: a new line cuts the previous one. `done` runs once,
  // when the line ends, is cut, or can't be voiced at all.
  async function speak(text: string, speaker: number, volume = 1, done?: () => void) {
    stopSpeech()
    const id = conversation
    finished = done
    const end = () => {
      if (id !== conversation) return
      utterance = recording = finished = undefined
      done?.()
    }
    if (!audible()) return end()
    const clip = clips[text]
    if (ctx && clip) {
      const data = Uint8Array.from(atob(clip), (c) => c.charCodeAt(0))
      const buffer = await ctx.decodeAudioData(data.buffer).catch(() => null)
      // The player may already have closed the dialog during decoding.
      if (id !== conversation) return
      if (!audible()) return end()
      if (buffer) {
        const gain = ctx.createGain()
        gain.gain.value = volume
        recording = ctx.createBufferSource()
        recording.buffer = buffer
        recording.connect(gain).connect(ctx.destination)
        recording.onended = end
        recording.start()
        return
      }
    }
    const voices = synth?.getVoices().filter((v) => v.localService && /^pl(?:[-_]|$)/i.test(v.lang))
    if (!voices?.length || !window.SpeechSynthesisUtterance) return end()
    const line = new SpeechSynthesisUtterance(text)
    line.voice = voices[speaker % voices.length]
    line.lang = line.voice.lang
    line.pitch = 1.08 - (speaker % 3) * 0.08
    line.volume = volume
    line.onend = line.onerror = end
    utterance = line
    synth.speak(line)
  }

  function silence() {
    stopSpeech()
    motor?.(0, false, false)
    engine?.(0, 0, 0)
    traffic?.([], [0, 0], 0)
    bells?.update(1e9, false)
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
  return { ping, drive, car, cars, thud, speak, silence, stopSpeech, ring, peal }
}

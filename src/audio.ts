import { clip } from './voices'
import { carSound, type DriveSound } from './carSound'
import { scooterSound } from './scooterSound'
import { trafficSound } from './trafficSound'
import { churchBells } from './bells'
import { carRadio } from './radio'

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
  // Phones pause a running context behind our back: iOS interrupts it whenever the system
  // voice speaks a line, Android when another app grabs the audio. Ask it back on every
  // input and, throttled, every frame; resume() is a no-op once it runs.
  let retried = 0
  function revive() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || !audible()) return
    retried = performance.now()
    void ctx.resume().catch(() => {})
  }
  function unlock() {
    revive()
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
  function car(rpm: number, load: number, speed: number, dyn?: DriveSound) {
    if (!ctx || !audible()) return
    if (rpm) engine ??= carSound(ctx)
    engine?.(rpm, load, speed, dyn)
  }
  // Every frame: AI cars nearest first, heard from the camera. No cars fades them all out.
  type Car = Parameters<ReturnType<typeof trafficSound>>[0][number]
  function cars(list: Car[], at: [number, number] = [0, 0], yaw = 0) {
    if (!ctx || ctx.state !== 'running' || (!traffic && (!audible() || !list.length))) return
    traffic ??= trafficSound(ctx)
    traffic(audible() ? list : [], at, yaw)
  }
  const tuner = carRadio(() => ctx)
  // Every frame: true while at the wheel. Muting or hiding the page turns it off until then.
  function radio(driving: boolean) {
    tuner.power(driving && audible())
  }
  function thud(strength: number, pitch?: number) {
    if (ctx && audible()) engine?.thud(strength, pitch)
  }
  // A kerb climb or a hard suspension jolt — distinct from `thud`'s collision bang.
  function bump(strength: number) {
    if (ctx && audible()) engine?.bump(strength)
  }

  // Ambient: call every frame with the player's distance to the church.
  function ring(metres: number) {
    if (performance.now() - retried > 1000) revive()
    // Until a tap lets sound start (a joystick drag doesn't, on iPhone), the button pulses muted.
    button.classList.toggle('waiting', enabled && ctx?.state !== 'running')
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
  const decoded = new Map<string, Promise<AudioBuffer | null>>()
  // Voices go through one bus: a stereo pan that follows the speaker and a
  // faint slap of the blocks around, so lines sit in the street, not in your head.
  let bus: { gain: GainNode; pan: StereoPannerNode } | undefined
  function speechBus(ctx: AudioContext) {
    if (bus) return bus
    const gain = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      wet = ctx.createGain(),
      room = ctx.createConvolver()
    const length = Math.floor(ctx.sampleRate * 0.7),
      impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c)
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 4)
    }
    room.buffer = impulse
    wet.gain.value = 0.12
    gain.connect(pan).connect(ctx.destination)
    pan.connect(room).connect(wet).connect(ctx.destination)
    return (bus = { gain, pan })
  }
  // -1 (left) … 1 (right), for the line now playing.
  function place(side: number) {
    if (ctx && bus) bus.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, side)), ctx.currentTime, 0.08)
  }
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
  async function speak(text: string, speaker: number, volume = 1, done?: () => void, side = 0) {
    stopSpeech()
    const id = conversation
    finished = done
    const end = () => {
      if (id !== conversation) return
      utterance = recording = finished = undefined
      done?.()
    }
    if (!audible()) return end()
    const url = clip(speaker, text)
    if (ctx && url) {
      const audio = ctx
      let buffer = decoded.get(url)
      if (!buffer) {
        buffer = fetch(url)
          .then((r) => r.arrayBuffer())
          .then((data) => audio.decodeAudioData(data))
          .catch(() => null)
        decoded.set(url, buffer)
      }
      const sound = await buffer
      // The player may already have closed the dialog during decoding.
      if (id !== conversation) return
      if (!audible()) return end()
      if (sound) {
        const { gain, pan } = speechBus(audio)
        gain.gain.value = volume
        pan.pan.value = side
        recording = audio.createBufferSource()
        recording.buffer = sound
        recording.connect(gain)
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
    line.volume = volume
    line.onend = line.onerror = () => {
      revive()
      end()
    }
    utterance = line
    synth.speak(line)
  }

  function silence() {
    stopSpeech()
    motor?.(0, false, false)
    engine?.(0, 0, 0)
    traffic?.([], [0, 0], 0)
    bells?.update(1e9, false)
    tuner.silence()
    for (const tone of pings) tone.stop()
    pings.clear()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence()
  })
  button.onclick = () => {
    if (button.classList.contains('waiting')) {
      button.classList.remove('waiting')
      return unlock()
    }
    enabled = !enabled
    button.setAttribute('aria-pressed', `${enabled}`)
    button.title = enabled ? 'Wycisz dźwięk' : 'Włącz dźwięk'
    if (!enabled) return silence()
    unlock()
    ping(730, 0.4)
  }
  return {
    ping,
    drive,
    car,
    cars,
    radio,
    tune: tuner.next,
    radioOn: tuner.playing,
    station: tuner.label,
    thud,
    bump,
    speak,
    place,
    silence,
    stopSpeech,
    ring,
    peal,
  }
}

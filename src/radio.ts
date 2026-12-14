// Car radio: live internet streams, local stations first. R steps through them and then off.
// HLS-only stations are kept only where the browser plays HLS natively (Safari, recent Chrome).
const hls = 'application/vnd.apple.mpegurl'
const stations = [
  ['Eska Starachowice', 'https://ic1.smcdn.pl/2400-1.mp3'],
  ['Radio Kielce', 'https://streaming.g-news.pl:8030/rk2'],
  ['Meloradio Kielce', 'https://ml03.cdn.eurozet.pl/mel-klc.mp3'],
  ['RMF FM', 'https://rs101-krk.rmfstream.pl/rmf_fm'],
  ['Radio ZET', 'https://r.dcs.redcdn.pl/sc/o2/Eurozet/live/audio.livx?audio=5'],
  ['Jedynka', 'https://stream11.polskieradio.pl/pr1/pr1.sdp/playlist.m3u8'],
  ['Trójka', 'https://stream13.polskieradio.pl/pr3/pr3.sdp/playlist.m3u8'],
  ['Radio 357', 'https://stream.radio357.pl/'],
  ['Nowy Świat', 'https://stream.nowyswiat.online/mp3'],
  ['Antyradio', 'https://r.dcs.redcdn.pl/sc/o2/Eurozet/live/antyradio.livx?audio=5'],
  ['Vox FM', 'https://ic2.smcdn.pl/3990-1.mp3'],
  ['TOK FM', 'https://radiostream.pl/tuba10-2.mp3'],
].filter(([, url]) => !url.endsWith('.m3u8') || new Audio().canPlayType(hls))

export function carRadio(context: () => AudioContext | undefined) {
  let tuned = 0 // stations.length means off
  let on = false
  let element: HTMLAudioElement | undefined
  let failed = false
  // Through Web Audio the stream sounds like door speakers; a stream without CORS plays clean instead.
  let speaker: AudioNode | undefined
  function speakers(ctx: AudioContext) {
    if (speaker) return speaker
    const low = ctx.createBiquadFilter(),
      high = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    low.type = 'highpass'
    low.frequency.value = 110
    high.type = 'lowpass'
    high.frequency.value = 7000
    gain.gain.value = 0.55
    low.connect(high).connect(gain).connect(ctx.destination)
    return (speaker = low)
  }

  function stop() {
    if (!element) return
    element.pause()
    element.removeAttribute('src')
    element.load() // Drops the connection, so a parked car stops downloading.
    element = undefined
  }
  function start(cors = true) {
    stop()
    failed = false
    if (!on || tuned >= stations.length) return
    const ctx = context()
    const audio = new Audio()
    element = audio
    const routed = cors && !!ctx && !stations[tuned][1].endsWith('.m3u8')
    if (routed) audio.crossOrigin = 'anonymous'
    else audio.volume = 0.55
    audio.onerror = () => {
      if (audio !== element) return
      if (routed) return start(false)
      failed = true
      stop()
    }
    audio.src = stations[tuned][1]
    if (routed) ctx.createMediaElementSource(audio).connect(speakers(ctx))
    void audio.play().catch(() => {})
  }

  return {
    // Every frame: true at the wheel. Only a change starts or stops the stream.
    power(driving: boolean) {
      if (driving === on) return
      on = driving
      if (on) start()
      else stop()
    },
    next() {
      tuned = (tuned + 1) % (stations.length + 1)
      start()
    },
    silence() {
      on = false
      stop()
    },
    // A station is on air: residents leave a driver with the radio on alone.
    playing: () => on && tuned < stations.length && !failed,
    label: () => (tuned >= stations.length ? 'Radio wył.' : failed ? 'Brak sygnału' : stations[tuned][0]),
  }
}

#!/usr/bin/env node
// Downloads the CC0 engine recordings D4 cuts into loops (sources and licences: CREDITS.md),
// cuts one clip per rpm step, derives its off-throttle twin by processing (no CC0 off-throttle
// recording exists for any of the 3 characters — see CREDITS.md), and encodes everything to mono
// AAC under public/audio/engines/<character>/<rpm>-{on,off}.m4a. Needs ffmpeg and curl on PATH.
// Re-run any time a cut point changes below; it always re-downloads and re-renders everything.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PETROL = 'https://cdn.freesound.org/previews/141/141240_581937-hq.mp3' // lovretta, CC0
const DIESEL = 'https://cdn.freesound.org/previews/500/500193_10730768-hq.mp3' // chlund, CC0
const VAN_IDLE = 'https://cdn.freesound.org/previews/487/487151_2524442-hq.mp3' // craigsmith, CC0
const VAN_LOWGEAR = 'https://cdn.freesound.org/previews/487/487162_2524442-hq.mp3' // craigsmith, CC0

// Cut points picked from a windowed RMS/pitch pass over each recording (no ears in this loop):
// each one sits inside a stable, transient-free plateau at a distinct loudness, quietest first.
const CHARACTERS = {
  petrol: [
    { rpm: 900, source: PETROL, start: 0.3, end: 2.1 }, // cold idle, before the first rev
    { rpm: 2200, source: PETROL, start: 59.0, end: 61.0 }, // a settled mid-rpm plateau
    { rpm: 3800, source: PETROL, start: 6.9, end: 8.0 }, // held high in the first rev
    { rpm: 5200, source: PETROL, start: 38.0, end: 39.5 }, // the loudest sustained moment
  ],
  diesel: [
    { rpm: 900, source: DIESEL, start: 4.0, end: 7.0 }, // idle, long and very stable
    { rpm: 1800, source: DIESEL, start: 10.7, end: 11.3 }, // the first, smaller rev
    { rpm: 3200, source: DIESEL, start: 11.7, end: 12.3 }, // the second, louder rev's peak
  ],
  van: [
    { rpm: 900, source: VAN_IDLE, start: 2.0, end: 5.0 }, // "Large Truck Constant Engine"
    { rpm: 1900, source: VAN_LOWGEAR, start: 9.0, end: 13.0 }, // "Drives in Low Gear", quieter half
    { rpm: 3000, source: VAN_LOWGEAR, start: 16.0, end: 19.0 }, // same clip's loudest stretch
  ],
}

const OUT = new URL('../public/audio/engines/', import.meta.url).pathname
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString()

const work = mkdtempSync(join(tmpdir(), 'engine-audio-'))
const sources = new Map() // source URL -> local download path

function download(url) {
  let path = sources.get(url)
  if (!path) {
    path = join(work, `src-${sources.size}${url.endsWith('.wav') ? '.wav' : '.mp3'}`)
    sh('curl', ['-sL', '-o', path, url])
    sources.set(url, path)
  }
  return path
}
function peakOf(wav) {
  const log = execFileSync('ffmpeg', ['-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  }).toString()
  return Number(/max_volume:\s*(-?[\d.]+) dB/.exec(log)?.[1] ?? -1)
}

for (const [character, clips] of Object.entries(CHARACTERS)) {
  const dir = join(OUT, character)
  mkdirSync(dir, { recursive: true })

  // Trim first (input-side -ss so the filtered clip's own clock starts at 0 — afade's `st` is
  // relative to that, not to the source file), mono, 24 kHz (engine noise has nothing useful
  // above ~10 kHz, so this halves the file size), a 15 ms fade at each edge so the loop seam
  // isn't a click.
  const raw = clips.map(({ rpm, source, start, end }) => {
    const path = join(work, `${character}-${rpm}.wav`)
    const dur = end - start
    sh('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-ss',
      `${start}`,
      '-i',
      download(source),
      '-t',
      `${dur}`,
      '-af',
      `afade=t=in:d=0.015,afade=t=out:st=${dur - 0.015}:d=0.015,aformat=channel_layouts=mono`,
      '-ar',
      '24000',
      path,
    ])
    return { rpm, path }
  })

  // One gain for every clip in the character, so the rpm ladder keeps its natural dynamics (idle
  // stays quieter than redline) — only the loudest step is brought up to just under full scale.
  const gain = -1 - Math.max(...raw.map(({ path }) => peakOf(path)))

  for (const { rpm, path } of raw) {
    const on = join(work, `${character}-${rpm}-on.wav`)
    const off = join(work, `${character}-${rpm}-off.wav`)
    sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', path, '-af', `volume=${gain}dB`, on])
    // Off-load: no CC0 off-throttle recording exists for any character (CREDITS.md), so this is
    // the same clip with the throttle-open edge taken off it — quieter and duller on top, not a
    // second recording. Keeping it the same audio (just filtered) guarantees it stays in tune with
    // the on-load clip at every rpm, since the player pitches both by the same ratio.
    sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', on, '-af', 'lowpass=f=2200,volume=-5dB', off])
    for (const [label, wav] of [
      ['on', on],
      ['off', off],
    ])
      sh('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-i',
        wav,
        '-c:a',
        'aac',
        '-b:a',
        '80k',
        join(dir, `${rpm}-${label}.m4a`),
      ])
  }
}
rmSync(work, { recursive: true, force: true })
console.log('Wrote', OUT)

// Rendered dialogue (scripts/voices/render.py): one clip per voice and line,
// named `<voice>-<fnv1a of the line>.mp3`, so an edited line never plays a
// stale recording. Voice n is resident n in actors.ts.
const files = import.meta.glob<string>('./voices/*.mp3', { eager: true, query: '?url', import: 'default' })
const urls = new Map(Object.entries(files).map(([path, url]) => [path.slice(9, -4), url]))

function fnv(text: string) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}

// Female and male resident voices; a pedestrian who would share a voice with
// the one they talk to takes the other voice of the same sex.
const partner = [5, 4, 6, 7, 1, 0, 2, 3]
export const otherVoice = (voice: number) => partner[voice] ?? voice

// A line not yet rendered in this voice borrows the recording of the other voice of the same sex.
export const clip = (voice: number, text: string) =>
  urls.get(`${voice}-${fnv(text)}`) ?? urls.get(`${otherVoice(voice)}-${fnv(text)}`)

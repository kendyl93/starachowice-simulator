// Kurs dnia, the pure half: today's route, the path a run records and the checks the server makes.
// No three.js, no DOM: the game, the Worker in relay/ and the tests all import this file, so the
// route table and the rules cannot drift apart.

export type Spot = [number, number]

// Real places on the map, each on or beside a street a car can reach. src/taxi.ts takes its pick-up and
// drop-off places from here, and kurs.test.ts pins `wysockiego` to `estateStart` in src/geo.ts and checks
// that a car can stand on every route's end. Lelewela is a taxi place only: at 145 m by road it is too
// short for a ranked run.
export const spots: Record<
  | 'lelewela'
  | 'wysockiego'
  | 'galaktyka'
  | 'kosciol'
  | 'lubianka'
  | 'poczta'
  | 'smugowa'
  | 'zapora'
  | 'brzeg',
  Spot
> = {
  lelewela: [1226, -947],
  wysockiego: [1170, -1040],
  galaktyka: [1002, -1169],
  kosciol: [971, -970],
  lubianka: [-197.6, -94],
  poczta: [1318.7, -717], // the Poczta Polska stop on Odido's street
  smugowa: [899.2, -228.7], // the bus stop Smugowa / Jelenia
  zapora: [835.9, 281.1], // the bus stop Lubianka - Zapora, at the dam
  brzeg: [234.3, 101.3], // the road end 20 m from the lake, on the south shore
}

// Every run starts here, and never ends here: Wysockiego is the start, so it cannot be a destination.
export const START: Spot = spots.wysockiego

export type Route = { id: string; name: string; to: Spot }
// The daily route is the date's day number modulo the length of this list, so with 7 routes each one
// falls on a fixed weekday (day 0, 1 January 1970, was a Thursday): index 0 is Thursday. Short ones sit
// on weekdays, the longest on Saturday and Sunday. The lengths are real road distances from the start.
// Append new routes; reordering or inserting changes which route a given date gets.
export const routes: readonly Route[] = [
  { id: 'galaktyka', name: 'Galaktyka 2', to: spots.galaktyka }, // Thu, 620 m
  { id: 'zapora', name: 'Zapora', to: spots.zapora }, // Fri, 1.6 km
  { id: 'lubianka', name: 'Lubianka', to: spots.lubianka }, // Sat, 2.4 km
  { id: 'brzeg', name: 'Brzeg zalewu', to: spots.brzeg }, // Sun, 2.1 km
  { id: 'kosciol', name: 'Kościół MBNP', to: spots.kosciol }, // Mon, 300 m
  { id: 'poczta', name: 'Poczta Polska', to: spots.poczta }, // Tue, 470 m
  { id: 'smugowa', name: 'Smugowa', to: spots.smugowa }, // Wed, 1.1 km
]

// The cars a run can be driven in (the taxis in src/save.ts) and each one's top speed in m/s: its
// `top` in `carKinds` (src/traffic.ts) times `handling.topSpeed`. kurs.test.ts keeps both in step.
export const cars = ['sedan', 'city', 'suv', 'sports'] as const
export type CarId = (typeof cars)[number]
export const topSpeed: Record<CarId, number> = { sedan: 37.99, city: 30.13, suv: 34.715, sports: 62.88 }
export const isCar = (id: unknown): id is CarId => typeof id === 'string' && Object.hasOwn(topSpeed, id)

// ---- Days ----

// The day runs midnight to midnight, Warsaw time, and the server's clock decides it.
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
// The Warsaw date ('2026-12-17') and the seconds since Warsaw midnight at a moment in time.
export function warsaw(ms: number) {
  const p: Record<string, string> = {}
  for (const { type, value } of clock.formatToParts(ms)) p[type] = value
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    seconds: Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second),
  }
}
const dayStart = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
export const addDays = (day: string, n: number) =>
  new Date(dayStart(day) + n * 86_400_000).toISOString().slice(0, 10)
export const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)

export const routeOn = (day: string): Route => {
  const n = Math.round(dayStart(day) / 86_400_000)
  return routes[((n % routes.length) + routes.length) % routes.length]
}

// A run for yesterday's route is still taken for this long after midnight, so a run begun at 23:58 counts.
export const GRACE = 600
// The day a run for this route belongs to, or undefined when it is neither today's route nor, in the
// grace window after midnight, yesterday's.
export function dayOf(route: unknown, now: number) {
  const { day, seconds } = warsaw(now)
  if (routeOn(day).id === route) return day
  const before = addDays(day, -1)
  return seconds < GRACE && routeOn(before).id === route ? before : undefined
}
// Rows and paths older than this many days are deleted.
export const KEEP_DAYS = 7
export const oldestKept = (today: string) => addDays(today, -KEEP_DAYS)

// ---- Path ----

// The client records one sample every SAMPLE_MS from "go" (x and z in metres, heading in radians),
// plus a last sample at the finish instant, so a run of `ms` milliseconds has the samples at
// 0, 250, 500 ... and one at `ms`. The wire form is base64 of: x0 and z0 as int32 decimetres, heading
// as one byte (256 steps of a turn); then for every further sample dx and dz as int16 decimetres
// from the previous sample and a heading byte. That is 5 bytes a sample, about 2.4 KB for 90 s.
export type Sample = { x: number; z: number; h: number }
export const SAMPLE_MS = 250,
  PATH_MAX = 8192, // characters of base64, about 8 KB
  MIN_MS = 1000,
  MAX_MS = 300_000, // the longest run the path limit can carry
  START_RADIUS = 5, // m: the path starts this close to START
  FINISH_RADIUS = 7.5, // m: and ends this close to the destination (the in-game zone is 6.5 m)
  SLACK = 0.25 // m: decimetre rounding of two positions, with margin

const TURN = Math.PI * 2
export function encodePath(samples: readonly Sample[]) {
  if (!samples.length) throw new RangeError('empty path')
  const view = new DataView(new ArrayBuffer(9 + 5 * (samples.length - 1)))
  const head = (h: number) => Math.round(((((h % TURN) + TURN) % TURN) / TURN) * 256) & 255
  let at = 0,
    px = 0,
    pz = 0
  samples.forEach(({ x, z, h }, i) => {
    const qx = Math.round(x * 10),
      qz = Math.round(z * 10)
    if (i === 0) {
      view.setInt32(0, qx, true)
      view.setInt32(4, qz, true)
      view.setUint8(8, head(h))
      at = 9
    } else {
      if (Math.abs(qx - px) > 32_767 || Math.abs(qz - pz) > 32_767) throw new RangeError('jump too far')
      view.setInt16(at, qx - px, true)
      view.setInt16(at + 2, qz - pz, true)
      view.setUint8(at + 4, head(h))
      at += 5
    }
    px = qx
    pz = qz
  })
  return btoa(String.fromCharCode(...new Uint8Array(view.buffer)))
}

// The samples in a path string, or undefined for anything that is not a well-formed path.
export function decodePath(text: unknown): Sample[] | undefined {
  if (
    typeof text !== 'string' ||
    text.length > PATH_MAX ||
    text.length % 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(text)
  )
    return undefined
  const raw = atob(text),
    n = raw.length
  if (n < 14 || (n - 9) % 5) return undefined
  const view = new DataView(new ArrayBuffer(n))
  for (let i = 0; i < n; i++) view.setUint8(i, raw.charCodeAt(i))
  const out: Sample[] = []
  let qx = view.getInt32(0, true),
    qz = view.getInt32(4, true)
  out.push({ x: qx / 10, z: qz / 10, h: (view.getUint8(8) / 256) * TURN })
  for (let at = 9; at < n; at += 5) {
    qx += view.getInt16(at, true)
    qz += view.getInt16(at + 2, true)
    out.push({ x: qx / 10, z: qz / 10, h: (view.getUint8(at + 4) / 256) * TURN })
  }
  return out
}

export type Fail = 'car' | 'time' | 'path' | 'start' | 'finish' | 'duration' | 'speed'
export type Verdict = { ok: true; samples: Sample[] } | { ok: false; fail: Fail }

// The server's cheat check. It cannot replay a drive (traffic is random and the physics run in the
// browser), so it asks only what an honest run must satisfy: the path starts at the start and ends
// in the destination zone, the duration is the claimed time, and the car never moved faster than the
// claimed car can. A forged path that obeys all of this still gets through; the ghost shows it.
export function checkRun(route: Route, car: unknown, ms: unknown, path: unknown): Verdict {
  if (!isCar(car)) return { ok: false, fail: 'car' }
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < MIN_MS || ms > MAX_MS)
    return { ok: false, fail: 'time' }
  const samples = decodePath(path)
  if (!samples) return { ok: false, fail: 'path' }
  const n = samples.length
  // Samples sit at 0, 250 ... (n-2)*250 and the last one at the finish: ms falls in the last gap.
  if (ms <= (n - 2) * SAMPLE_MS || ms > (n - 1) * SAMPLE_MS) return { ok: false, fail: 'duration' }
  const dist = (a: Sample, b: Spot) => Math.hypot(a.x - b[0], a.z - b[1])
  if (dist(samples[0], START) > START_RADIUS) return { ok: false, fail: 'start' }
  if (dist(samples[n - 1], route.to) > FINISH_RADIUS) return { ok: false, fail: 'finish' }
  for (let i = 1; i < n; i++) {
    const dt = (i < n - 1 ? SAMPLE_MS : ms - (n - 2) * SAMPLE_MS) / 1000,
      a = samples[i - 1],
      b = samples[i]
    if (Math.hypot(b.x - a.x, b.z - a.z) > topSpeed[car] * dt + SLACK) return { ok: false, fail: 'speed' }
  }
  return { ok: true, samples }
}

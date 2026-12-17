// Kurs dnia, the ghost: whose run to race, how a stored run becomes a pose at any moment, and the margin
// text at the finish. Pure (no three.js, no DOM): src/kursMode.ts fetches the run and draws the car.
//
// The ghost is driven by the run clock (the simulated time of the run, not the wall clock), so it stays
// level with the player through a slow frame or a pause. It never touches the run or the recorded path.
import { cleanName } from './names'
import { decodePath, isCar, isDay, SAMPLE_MS, type CarId, type Sample } from './kurs'
import { lerp } from './kursRun'
import type { Board, Row } from './kursSubmit'

// How long the ghost waits at the finish before it disappears.
export const HOLD_MS = 2000

export type GhostRun = {
  id: string
  day: string
  route: string
  name: string
  car: CarId
  ms: number
  samples: Sample[]
}

// What GET /board/run/<id> sent, or undefined when it is not a well-formed run. The path must satisfy the
// same shape the server checked on the way in: samples at 0, 250 ... and one at the finish.
export function parseRun(json: unknown): GhostRun | undefined {
  const r = json as Record<string, unknown> | null
  if (!r || typeof r !== 'object' || r.ok !== true) return undefined
  if (typeof r.id !== 'string' || typeof r.route !== 'string' || !isDay(r.day) || !isCar(r.car))
    return undefined
  const ms = r.ms
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms <= 0 || ms >= 1e7) return undefined
  const samples = decodePath(r.path)
  if (!samples || samples.length < 2) return undefined
  const n = samples.length
  if (ms <= (n - 2) * SAMPLE_MS || ms > (n - 1) * SAMPLE_MS) return undefined
  // Names come from strangers: clean again here, so nothing the server sends is shown raw.
  return { id: r.id, day: r.day, route: r.route, name: cleanName(r.name) || '?', car: r.car, ms, samples }
}

// The ghost's pose `t` ms after "go". Before the start it sits on the line, after the finish on the
// finish sample. The last gap is shorter than 250 ms (the finish sample is at the finish instant).
export function poseAt(samples: readonly Sample[], ms: number, t: number): Sample {
  const n = samples.length
  if (n === 1 || t <= 0) return samples[0]
  if (t >= ms) return samples[n - 1]
  const lastStart = (n - 2) * SAMPLE_MS
  if (t >= lastStart) return lerp(samples[n - 2], samples[n - 1], (t - lastStart) / (ms - lastStart))
  const i = Math.floor(t / SAMPLE_MS)
  return lerp(samples[i], samples[i + 1], (t - i * SAMPLE_MS) / SAMPLE_MS)
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const LOOK = 100 // ms: the window speed and turn are measured over

// Where the ghost is and how it is moving, for the wheels: metres a second along its heading and
// radians a second of turn, from the pose a moment before and a moment after.
export function motion(samples: readonly Sample[], ms: number, t: number) {
  const pose = poseAt(samples, ms, t),
    a = poseAt(samples, ms, t - LOOK / 2),
    b = poseAt(samples, ms, t + LOOK / 2),
    secs = LOOK / 1000
  const along = (b.x - a.x) * Math.sin(pose.h) + (b.z - a.z) * Math.cos(pose.h)
  return {
    pose,
    speed: (Math.hypot(b.x - a.x, b.z - a.z) / secs) * Math.sign(along || 1),
    turn: wrap(b.h - a.h) / secs,
    done: t > ms + HOLD_MS,
  }
}

// ---- Whose run to race ----

export type Pick = { row: Row; own: boolean }

// The run to race on this route: the player just above the player's best time today; at #1 the player's
// own best (the row on the board is the one before this run). With no time yet, no ghost. The board
// carries the top ten and the player's own row, so a player ranked below 11th races the slowest of the
// ten, the nearest one the board shows. `best` is the best on this device, used when the board has no
// row of the player's own.
export function chooseGhost(board: Board | undefined, best?: number): Pick | undefined {
  if (!board) return undefined
  const { me, top } = board
  if (me) {
    if (me.rank <= 1) return { row: me, own: true }
    const above = top.find((r) => r.rank === me.rank - 1) ?? top[top.length - 1]
    return above && above.id !== me.id ? { row: above, own: false } : undefined
  }
  if (best === undefined) return undefined
  let nearest: Row | undefined
  for (const r of top) if (r.ms < best && (!nearest || r.ms > nearest.ms)) nearest = r
  return nearest && { row: nearest, own: false }
}

// What the HUD says about the ghost during the run.
export const ghostLabel = (name: string, own: boolean, time: string) =>
  own ? `Duch: twój rekord dnia • ${time}` : `Duch: ${name} • ${time}`

// ---- The finish ----

export type Margin = { won: boolean | undefined; text: string }

// "Wygrałeś o 2,3 s" or "Brakło 0,8 s": the player's time against the ghost's, in tenths of a second.
// A difference under 0.05 s still reads 0,1 s, so a margin never shows as zero; equal times are a draw.
export function margin(mine: number, theirs: number): Margin {
  const diff = theirs - mine
  if (diff === 0) return { won: undefined, text: 'Remis!' }
  const seconds = (Math.max(1, Math.round(Math.abs(diff) / 100)) / 10).toFixed(1).replace('.', ',')
  return diff > 0
    ? { won: true, text: `Wygrałeś o ${seconds} s` }
    : { won: false, text: `Brakło ${seconds} s` }
}

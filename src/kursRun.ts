// Kurs dnia, the run itself: a 3-2-1 countdown, a clock that starts at "go", the path sampled
// every 250 ms and the finish. Pure (no three.js, no DOM), so the state machine and the recording
// are tested without a browser; src/kursMode.ts drives it from the game loop.
//
// Time is the game's own simulated time (the sum of the frame steps the car was driven with), not the
// wall clock: a paused game or a slow frame never makes a car look faster than it is, which is what
// the server's speed check compares.
import { encodePath, MAX_MS, SAMPLE_MS, type CarId, type Route, type Sample, type Spot } from './kurs'

// The finish zone in the game; the server accepts a path that ends within 7.5 m, so there is margin.
export const FINISH_ZONE = 6.5
export const COUNTDOWN = 3 // seconds of 3, 2, 1 before "go"
export const GO_FLASH = 0.9 // seconds "JEDŹ!" stays up after the start

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// A pose between two frames: positions straight, heading along the shorter way round.
export function lerp(a: Sample, b: Sample, f: number): Sample {
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: a.h + wrap(b.h - a.h) * f }
}

// Where along a→b (0 to 1) the car first is within `r` of `centre`; 0 if it starts inside and
// undefined if the segment never reaches the circle. Solves |a + f(b−a) − c|² = r² for the smaller root.
export function enters(a: Sample, b: Sample, centre: Spot, r: number): number | undefined {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    fx = a.x - centre[0],
    fz = a.z - centre[1],
    c = fx * fx + fz * fz - r * r
  if (c <= 0) return 0
  const qa = dx * dx + dz * dz,
    qb = 2 * (fx * dx + fz * dz),
    disc = qb * qb - 4 * qa * c
  if (qa === 0 || disc < 0) return undefined
  const f = (-qb - Math.sqrt(disc)) / (2 * qa)
  return f >= 0 && f <= 1 ? f : undefined
}

// Samples at 0, 250, 500 ... ms from "go", plus one last at the finish instant, as the server wants
// them (see checkRun in src/kurs.ts). Frames arrive at whatever rate the game runs at; each sample is
// interpolated between the two frames around its moment, so the path does not depend on frame rate and
// never implies a speed the car did not have.
export class PathRecorder {
  samples: Sample[]
  private prevT = 0
  private prev: Sample
  constructor(start: Sample) {
    this.samples = [start]
    this.prev = start
  }
  // A frame at `t` ms from "go".
  frame(t: number, s: Sample) {
    this.fill(t, s, Infinity)
    this.prev = s
    this.prevT = t
  }
  // The finish, at the exact instant `t` (fractional ms) in pose `s`. Returns the whole-millisecond
  // time the server will see and the finished samples.
  finish(t: number, s: Sample) {
    const ms = Math.round(t)
    // A sample at or after the finish instant is not a regular one: the finish sample replaces it.
    while (this.samples.length > 1 && (this.samples.length - 1) * SAMPLE_MS >= ms) this.samples.pop()
    this.fill(t, s, ms)
    this.samples.push(s)
    return { ms, samples: this.samples }
  }
  // Regular samples between the last frame and (t, s); `before` cuts them off at the finish.
  private fill(t: number, s: Sample, before: number) {
    for (
      let at = this.samples.length * SAMPLE_MS;
      at <= t && at < before;
      at = this.samples.length * SAMPLE_MS
    ) {
      const span = t - this.prevT
      this.samples.push(lerp(this.prev, s, span > 0 ? (at - this.prevT) / span : 1))
    }
  }
}

export type Phase = 'count' | 'go' | 'done' | 'long'
export type Finished = { ms: number; path: string }

// One try at a route. `update` takes the frame step in seconds and the car's pose after it moved;
// it returns the phase it just entered, if it changed.
export class KursRun {
  phase: Phase = 'count'
  finished: Finished | undefined
  private since = 0 // seconds into the countdown, then into the run
  private rec: PathRecorder | undefined
  private last: Sample | undefined
  constructor(
    readonly route: Route,
    readonly car: CarId,
  ) {}

  // The big number during the countdown (3, 2, 1), 0 once it is "go".
  get count() {
    return this.phase === 'count' ? Math.max(1, Math.ceil(COUNTDOWN - this.since)) : 0
  }
  // Milliseconds from "go" (zero before it).
  get ms() {
    return this.phase === 'count' ? 0 : (this.finished?.ms ?? Math.floor(this.since * 1000))
  }
  // "JEDŹ!" shows for a moment after the start.
  get flashing() {
    return this.phase === 'go' && this.since < GO_FLASH
  }

  update(dt: number, pose: Sample): Phase | undefined {
    if (this.phase === 'done' || this.phase === 'long') return
    if (this.phase === 'count') {
      this.since += dt
      if (this.since < COUNTDOWN) return
      this.phase = 'go'
      this.since = 0
      this.rec = new PathRecorder(pose)
      this.last = pose
      return 'go'
    }
    const before = this.since * 1000
    this.since += dt
    const t = this.since * 1000,
      f = enters(this.last!, pose, this.route.to, FINISH_ZONE)
    if (f !== undefined) {
      const at = before + f * (t - before),
        { ms, samples } = this.rec!.finish(at, lerp(this.last!, pose, f))
      this.finished = { ms, path: encodePath(samples) }
      this.phase = 'done'
      return 'done'
    }
    if (t >= MAX_MS) {
      // A run this long does not fit the server's limit: it ends here and does not count.
      this.phase = 'long'
      return 'long'
    }
    this.rec!.frame(t, pose)
    this.last = pose
  }
}

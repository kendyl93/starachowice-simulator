import { describe, expect, it } from 'vitest'
import {
  checkRun,
  decodePath,
  encodePath,
  MAX_MS,
  PATH_MAX,
  routes,
  SAMPLE_MS,
  START,
  topSpeed,
} from './kurs'
import { COUNTDOWN, enters, FINISH_ZONE, KursRun, lerp, PathRecorder } from './kursRun'

const route = routes[0] // Galaktyka 2
const at = (x: number, z: number, h = 0) => ({ x, z, h })

// Drives a straight line from the start to the destination at `speed` m/s in frames of `dt` seconds,
// from the first frame after "go", like the game loop does.
function drive(run: KursRun, speed: number, dt: number, to = route.to) {
  const dist = Math.hypot(to[0] - START[0], to[1] - START[1]),
    ux = (to[0] - START[0]) / dist,
    uz = (to[1] - START[1]) / dist
  let travelled = 0,
    frames = 0
  while (run.phase === 'count') run.update(1 / 60, at(START[0], START[1]))
  while (run.phase === 'go' && frames++ < 100_000) {
    travelled += speed * dt
    run.update(dt, at(START[0] + ux * travelled, START[1] + uz * travelled, Math.atan2(ux, uz)))
  }
}

describe('lerp and enters', () => {
  it('interpolates a pose and turns the short way round', () => {
    expect(lerp(at(0, 0), at(10, 20), 0.5)).toEqual({ x: 5, z: 10, h: 0 })
    const h = lerp(at(0, 0, 3), at(0, 0, -3), 0.5).h
    expect(Math.abs(Math.abs(h) - Math.PI)).toBeLessThan(0.01) // through ±π, not through 0
  })
  it('finds where a segment first reaches a circle', () => {
    expect(enters(at(-10, 0), at(10, 0), [0, 0], 5)).toBeCloseTo(0.25, 9)
    expect(enters(at(0, 0), at(10, 0), [0, 0], 5)).toBe(0) // already inside
    expect(enters(at(-10, 10), at(10, 10), [0, 0], 5)).toBeUndefined() // passes by
    expect(enters(at(-10, 0), at(-8, 0), [0, 0], 5)).toBeUndefined() // stops short
    expect(enters(at(3, 3), at(3, 3), [20, 20], 5)).toBeUndefined() // standing still outside
  })
  it('catches a segment that goes through the zone between two frames', () => {
    expect(enters(at(-20, 1), at(20, 1), [0, 0], 5)).toBeCloseTo((20 - Math.sqrt(24)) / 40, 9)
  })
})

describe('countdown', () => {
  it('shows 3, 2, 1 and then starts the clock', () => {
    const run = new KursRun(route, 'sedan'),
      shown: number[] = []
    let went = 0
    for (let i = 0; i < 400 && run.phase === 'count'; i++) {
      if (!shown.length || shown.at(-1) !== run.count) shown.push(run.count)
      if (run.update(1 / 60, at(START[0], START[1])) === 'go') went = i + 1
    }
    expect(shown).toEqual([3, 2, 1])
    expect(went / 60).toBeGreaterThanOrEqual(COUNTDOWN)
    expect(went / 60).toBeLessThan(COUNTDOWN + 0.05)
    expect(run.phase).toBe('go')
    expect(run.count).toBe(0)
    expect(run.ms).toBe(0)
    expect(run.flashing).toBe(true)
  })
  it('does not run the clock or record anything while counting', () => {
    const run = new KursRun(route, 'sedan')
    run.update(2.9, at(START[0] + 50, START[1])) // a car moved during the countdown is not recorded
    expect(run.phase).toBe('count')
    expect(run.ms).toBe(0)
    expect(run.update(0.2, at(START[0], START[1]))).toBe('go')
    expect(run.update(0.5, at(START[0], START[1]))).toBeUndefined()
    expect(run.ms).toBe(500)
    expect(run.flashing).toBe(true)
    run.update(0.5, at(START[0], START[1]))
    expect(run.flashing).toBe(false)
  })
  it('a pause is just frames that never come: the clock only counts the steps it is given', () => {
    const run = new KursRun(route, 'sedan')
    run.update(COUNTDOWN, at(START[0], START[1]))
    run.update(0.075, at(START[0], START[1]))
    expect(run.ms).toBe(75)
  })
})

describe('the recorded path', () => {
  it('starts at the pose of "go", samples every 250 ms and ends at the finish instant', () => {
    const run = new KursRun(route, 'sedan')
    drive(run, 25, 1 / 60)
    expect(run.phase).toBe('done')
    const { ms, path } = run.finished!,
      samples = decodePath(path)!
    // The zone is 6.5 m wide, so the finish is a little before the destination.
    const length = Math.hypot(route.to[0] - START[0], route.to[1] - START[1]) - FINISH_ZONE
    expect(ms / 1000).toBeCloseTo(length / 25, 1)
    expect(samples.length).toBe(Math.ceil(ms / SAMPLE_MS) + 1)
    expect(samples[0].x).toBeCloseTo(START[0], 1)
    const last = samples.at(-1)!
    expect(Math.hypot(last.x - route.to[0], last.z - route.to[1])).toBeCloseTo(FINISH_ZONE, 0)
    // Regular samples are 250 ms apart, so a car at 25 m/s moved 6.25 m between them.
    const gap = Math.hypot(samples[2].x - samples[1].x, samples[2].z - samples[1].z)
    expect(gap).toBeCloseTo(25 * 0.25, 0)
  })
  it('passes the server check for every car, at any frame rate', () => {
    for (const [dt, car] of [
      [1 / 30, 'sedan'],
      [1 / 60, 'city'],
      [1 / 144, 'suv'],
      [0.075, 'sports'], // the game's worst frame step
      [0.0173, 'sedan'],
    ] as const) {
      const run = new KursRun(route, car)
      drive(run, topSpeed[car] * 0.98, dt)
      expect(run.phase, `${car} ${dt}`).toBe('done')
      const { ms, path } = run.finished!
      expect(checkRun(route, car, ms, path), `${car} ${dt}`).toMatchObject({ ok: true })
    }
  })
  it('passes the server check on every route, including the longest', () => {
    for (const r of routes) {
      const run = new KursRun(r, 'sports')
      drive(run, topSpeed.sports * 0.9, 1 / 60, r.to)
      expect(run.phase, r.id).toBe('done')
      expect(checkRun(r, 'sports', run.finished!.ms, run.finished!.path), r.id).toMatchObject({ ok: true })
    }
  })
  it('keeps the sample count right when the finish lands exactly on a sample time', () => {
    for (let i = 0; i < 40; i++) {
      // Frame steps of 25 ms put frames on 250 ms multiples; the finish is then on or next to one.
      const run = new KursRun(route, 'sedan')
      drive(run, 20 + i * 0.37, 0.025)
      const { ms, path } = run.finished!
      expect(checkRun(route, 'sedan', ms, path), String(i)).toMatchObject({ ok: true })
    }
  })
  it('does not let a faster car pass the speed check by a gap between samples', () => {
    const run = new KursRun(route, 'sedan')
    drive(run, topSpeed.sedan * 1.3, 1 / 60)
    const { ms, path } = run.finished!
    expect(checkRun(route, 'sedan', ms, path)).toEqual({ ok: false, fail: 'speed' })
  })
  it('finishes the moment the car touches the zone, without stopping', () => {
    const run = new KursRun(route, 'sedan')
    run.update(COUNTDOWN, at(START[0], START[1]))
    const [x, z] = route.to
    run.update(0.1, at(x - 30, z))
    expect(run.phase).toBe('go')
    expect(run.update(0.1, at(x - FINISH_ZONE + 2, z))).toBe('done')
    expect(run.phase).toBe('done')
    expect(run.update(0.1, at(x, z))).toBeUndefined() // nothing after the finish
  })
  it('puts the finish at the crossing, not at the frame that noticed it', () => {
    const run = new KursRun(route, 'sedan'),
      [x, z] = route.to
    run.update(COUNTDOWN, at(START[0], START[1]))
    run.update(0.5, at(x - 60, z))
    run.update(0.5, at(x + 10, z)) // went through the whole zone in one frame, 70 m in 0.5 s
    const { ms } = run.finished!
    // It was 60 − 6.5 = 53.5 m from the zone edge at 0.5 s, and covers 70 m in the next 0.5 s.
    expect(ms).toBeCloseTo(500 + (53.5 / 70) * 500, -1)
  })
})

describe('a run that is too long', () => {
  it('ends with "long" at the server limit, and its path would not fit anyway', () => {
    const run = new KursRun(route, 'sedan')
    run.update(COUNTDOWN, at(START[0], START[1]))
    let phase
    for (let i = 0; i < 300 * 20 + 10 && !phase; i++) phase = run.update(0.05, at(START[0], START[1]))
    expect(phase).toBe('long')
    expect(run.phase).toBe('long')
    expect(run.finished).toBeUndefined()
    // The limit is chosen so that a run of exactly MAX_MS still encodes under the path limit.
    const samples = Array.from({ length: MAX_MS / SAMPLE_MS + 1 }, (_, i) => at(START[0] + i * 0.1, START[1]))
    expect(encodePath(samples).length).toBeLessThanOrEqual(PATH_MAX)
  })
})

describe('PathRecorder', () => {
  it('drops a regular sample that falls on or after the finish instant', () => {
    const rec = new PathRecorder(at(0, 0))
    rec.frame(1000.2, at(10, 0)) // already emitted the samples at 250, 500, 750 and 1000
    expect(rec.samples.length).toBe(5)
    const { ms, samples } = rec.finish(1000.4, at(10.04, 0)) // rounds to 1000: the sample at 1000 goes
    expect(ms).toBe(1000)
    expect(samples.length).toBe(5)
    expect(samples.at(-1)!.x).toBeCloseTo(10.04, 6)
    expect(samples[3].x).toBeCloseTo(7.5, 1)
  })
})

import { describe, expect, it } from 'vitest'
import { canMove, estateStart } from './geo'
import { handling } from './handling'
import {
  addDays,
  cars,
  checkRun,
  dayOf,
  decodePath,
  encodePath,
  GRACE,
  MAX_MS,
  oldestKept,
  PATH_MAX,
  routeOn,
  routes,
  SAMPLE_MS,
  spots,
  START,
  topSpeed,
  warsaw,
  type CarId,
  type Route,
  type Sample,
} from './kurs'
import { taxiIds } from './save'
import { taxis } from './taxis'
import { carKinds } from './traffic'

// 2026-12-17 is a Thursday in winter (UTC+1); 2026-06-30 is in summer (UTC+2).
const at = (iso: string) => Date.parse(iso)

describe('kurs shared tables', () => {
  it('starts at the estate spot in geo.ts', () => {
    expect(START).toEqual(estateStart)
  })
  it('lists the same cars as the save, in the same order', () => {
    expect([...cars]).toEqual([...taxiIds])
  })
  it('keeps each top speed equal to the car kind top times handling.topSpeed', () => {
    for (const id of taxiIds) {
      const kind = carKinds.find((k) => k.model === taxis[id].model)!
      expect(topSpeed[id]).toBeCloseTo(kind.top * handling.topSpeed, 9)
    }
  })
  it('ends every route where a car can stand, and keeps the routes apart in length', () => {
    for (const r of routes) expect(canMove(r.to, undefined, true), r.id).toBe(true)
    const straight = routes
      .map((r) => Math.hypot(r.to[0] - START[0], r.to[1] - START[1]))
      .sort((a, b) => a - b)
    expect(straight[0]).toBeGreaterThan(200) // nothing too short to be a run
    expect(straight.at(-1)).toBeGreaterThan(1500) // and a long one
    expect(straight.filter((d) => d > 400 && d < 1500).length).toBeGreaterThanOrEqual(2) // and some in between
  })
  it('never makes the start a destination, and every destination is a place on the map', () => {
    const places = Object.values(spots)
    for (const r of routes) {
      expect(r.to).not.toEqual(START)
      expect(places).toContainEqual(r.to)
    }
    expect(new Set(routes.map((r) => r.id)).size).toBe(routes.length)
  })
})

describe('the day', () => {
  it('runs midnight to midnight in Warsaw, winter and summer', () => {
    expect(warsaw(at('2026-12-17T22:59:59Z'))).toEqual({ day: '2026-12-17', seconds: 86_399 })
    expect(warsaw(at('2026-12-17T23:00:00Z'))).toEqual({ day: '2026-12-18', seconds: 0 })
    expect(warsaw(at('2026-06-30T21:59:59Z'))).toEqual({ day: '2026-06-30', seconds: 86_399 })
    expect(warsaw(at('2026-06-30T22:00:00Z'))).toEqual({ day: '2026-07-01', seconds: 0 })
  })
  it('keeps one midnight a day across the clock changes', () => {
    expect(warsaw(at('2026-03-28T23:00:00Z'))).toEqual({ day: '2026-03-29', seconds: 0 }) // 02:00 -> 03:00 that day
    expect(warsaw(at('2026-03-29T22:00:00Z'))).toEqual({ day: '2026-03-30', seconds: 0 })
    expect(warsaw(at('2026-10-24T22:00:00Z'))).toEqual({ day: '2026-10-25', seconds: 0 }) // 03:00 -> 02:00 that day
    expect(warsaw(at('2026-10-25T23:00:00Z'))).toEqual({ day: '2026-10-26', seconds: 0 })
  })
  it('does days arithmetic across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(oldestKept('2026-12-17')).toBe('2026-12-10')
  })
})

describe('the daily route', () => {
  it('is the same for a date, whoever asks', () => {
    expect(routeOn('2026-12-17')).toBe(routeOn('2026-12-17'))
  })
  it('is pinned for known dates, so reordering the table is noticed', () => {
    expect(
      ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((d) => routeOn(d).id),
    ).toEqual(['galaktyka', 'zapora', 'lubianka', 'brzeg', 'kosciol'])
  })
  it('puts the long routes on the weekend and the short ones early in the week', () => {
    // 2026-12-20 is a Sunday.
    const week = [
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]
    expect(week.map((d) => new Date(d + 'T12:00:00Z').getUTCDay())).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(week.map((d) => routeOn(d).id)).toEqual([
      'brzeg',
      'kosciol',
      'poczta',
      'smugowa',
      'galaktyka',
      'zapora',
      'lubianka',
    ])
  })
  it('cycles through every route and repeats after one cycle, over a year', () => {
    let day = '2026-01-01'
    const seen = new Map<string, number>()
    for (let i = 0; i < 400; i++, day = addDays(day, 1)) {
      expect(routeOn(day).id).toBe(routeOn(addDays(day, routes.length)).id)
      seen.set(routeOn(day).id, (seen.get(routeOn(day).id) ?? 0) + 1)
    }
    expect(seen.size).toBe(routes.length)
  })
  it('belongs to the Warsaw date, not the UTC one', () => {
    // 23:30 UTC on the 17th is already the 18th in Warsaw.
    expect(dayOf('zapora', at('2026-12-17T23:30:00Z'))).toBe('2026-12-18')
    expect(dayOf('galaktyka', at('2026-12-17T23:30:00Z'))).toBeUndefined()
  })
  it('takes yesterday’s route for a few minutes after midnight, and files it under yesterday', () => {
    const midnight = at('2026-12-17T23:00:00Z') // 00:00 on the 18th
    expect(dayOf('galaktyka', midnight + 1000)).toBe('2026-12-17')
    expect(dayOf('galaktyka', midnight + (GRACE - 1) * 1000)).toBe('2026-12-17')
    expect(dayOf('galaktyka', midnight + GRACE * 1000)).toBeUndefined()
    expect(dayOf('zapora', midnight + GRACE * 1000)).toBe('2026-12-18')
  })
  it('rejects any other route, and anything that is not a route', () => {
    const noon = at('2026-12-17T11:00:00Z')
    expect(dayOf('galaktyka', noon)).toBe('2026-12-17')
    for (const r of ['zapora', 'kosciol', 'lubianka', 'lelewela', 'wysockiego', '', undefined, 7, null])
      expect(dayOf(r, noon)).toBeUndefined()
  })
})

// A straight drive from the start to the route's end at `fraction` of the car's top speed, sampled
// the way the client does: every 250 ms from go, and a last sample at the finish.
function drive(route: Route, car: CarId, fraction = 0.8) {
  const [sx, sz] = START,
    [ex, ez] = route.to,
    d = Math.hypot(ex - sx, ez - sz),
    v = topSpeed[car] * fraction,
    ms = Math.ceil((d / v) * 1000),
    k = Math.ceil(ms / SAMPLE_MS),
    heading = Math.atan2(ex - sx, ez - sz)
  const samples: Sample[] = []
  for (let i = 0; i <= k; i++) {
    const t = i < k ? i * SAMPLE_MS : ms,
      f = Math.min(1, (v * t) / 1000 / d)
    samples.push({ x: sx + (ex - sx) * f, z: sz + (ez - sz) * f, h: heading })
  }
  return { samples, ms }
}
const lubianka = routes.find((r) => r.id === 'lubianka')!
const kosciol = routes.find((r) => r.id === 'kosciol')!

describe('path codec', () => {
  it('round-trips positions to a decimetre and headings to a degree and a half', () => {
    const { samples } = drive(lubianka, 'sedan')
    const back = decodePath(encodePath(samples))!
    expect(back).toHaveLength(samples.length)
    samples.forEach((s, i) => {
      expect(Math.abs(back[i].x - s.x)).toBeLessThanOrEqual(0.051)
      expect(Math.abs(back[i].z - s.z)).toBeLessThanOrEqual(0.051)
      const turn = ((((back[i].h - s.h) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
      expect(Math.abs(turn)).toBeLessThan(0.0246)
    })
  })
  it('wraps headings below zero and above a turn', () => {
    const h = [-Math.PI / 2, 7, 3 * Math.PI]
    const back = decodePath(encodePath(h.map((x) => ({ x: 0, z: 0, h: x }))))!
    expect(back[0].h).toBeCloseTo((3 * Math.PI) / 2, 1)
    expect(back[1].h).toBeCloseTo(7 - 2 * Math.PI, 1)
    expect(back[2].h).toBeCloseTo(Math.PI, 1)
  })
  it('takes about 5 bytes a sample: a 90 s run is about 2.4 KB of text', () => {
    const samples = Array.from({ length: 361 }, (_, i) => ({ x: 1170 + i, z: -1040, h: 1 }))
    expect(encodePath(samples).length).toBeLessThan(2500)
  })
  it('carries the longest run the limit allows and no more', () => {
    const run = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0, h: 0 }))
    expect(encodePath(run(1228)).length).toBeLessThanOrEqual(PATH_MAX)
    expect(decodePath(encodePath(run(1228)))).toHaveLength(1228)
    expect(encodePath(run(1229)).length).toBeGreaterThan(PATH_MAX)
    expect(decodePath(encodePath(run(1229)))).toBeUndefined()
    expect((1228 - 1) * SAMPLE_MS).toBeGreaterThan(MAX_MS)
  })
  it('refuses a jump no int16 can hold', () => {
    expect(() =>
      encodePath([
        { x: 0, z: 0, h: 0 },
        { x: 4000, z: 0, h: 0 },
      ]),
    ).toThrow(RangeError)
  })
  it('rejects text that is not a path', () => {
    const good = encodePath(drive(kosciol, 'sedan').samples)
    for (const bad of [
      undefined,
      null,
      5,
      {},
      '',
      'abc',
      '!!!!',
      good.slice(0, -4),
      good + 'AAAA',
      good.slice(1),
      'A'.repeat(PATH_MAX + 4),
    ])
      expect(decodePath(bad)).toBeUndefined()
  })
})

describe('run check', () => {
  const ok = (route: Route, car: CarId, fraction?: number) => {
    const { samples, ms } = drive(route, car, fraction)
    return { ms, path: encodePath(samples), samples }
  }
  it('accepts an honest run in every car on every route', () => {
    for (const route of routes)
      for (const car of cars) {
        const { ms, path } = ok(route, car)
        expect(checkRun(route, car, ms, path)).toMatchObject({ ok: true })
      }
  })
  it('accepts a car driven at its top speed all the way', () => {
    for (const car of cars) {
      const { ms, path } = ok(lubianka, car, 1)
      expect(checkRun(lubianka, car, ms, path)).toMatchObject({ ok: true })
    }
  })
  it('rejects a sports-car path claimed as a sedan, and a sedan one as a hatchback', () => {
    const fast = ok(lubianka, 'sports', 0.95)
    expect(checkRun(lubianka, 'sedan', fast.ms, fast.path)).toEqual({ ok: false, fail: 'speed' })
    const sedan = ok(lubianka, 'sedan', 0.99)
    expect(checkRun(lubianka, 'city', sedan.ms, sedan.path)).toEqual({ ok: false, fail: 'speed' })
  })
  it('rejects a teleport halfway', () => {
    const { ms, samples } = ok(lubianka, 'sports', 0.8)
    const jumped = samples.map((s, i) => (i > samples.length / 2 ? { ...s, x: s.x + 40 } : s))
    // Bring the end back into the zone: the jump is the only thing wrong with it.
    jumped.forEach((s, i) => i >= samples.length - 1 && Object.assign(s, samples[i]))
    expect(checkRun(lubianka, 'sports', ms, encodePath(jumped))).toEqual({ ok: false, fail: 'speed' })
  })
  it('rejects a start away from the start spot, and an end outside the zone', () => {
    const { ms, samples } = ok(lubianka, 'sedan')
    const far = (s: Sample, dx: number) => ({ ...s, x: s.x + dx })
    expect(checkRun(lubianka, 'sedan', ms, encodePath([far(samples[0], 30), ...samples.slice(1)]))).toEqual({
      ok: false,
      fail: 'start',
    })
    expect(
      checkRun(lubianka, 'sedan', ms, encodePath([...samples.slice(0, -1), far(samples.at(-1)!, 20)])),
    ).toEqual({ ok: false, fail: 'finish' })
    // Wrong route's destination is just an end outside this route's zone.
    const other = ok(kosciol, 'sedan')
    expect(checkRun(lubianka, 'sedan', other.ms, other.path)).toMatchObject({ ok: false })
  })
  it('rejects a duration that is not the claimed time', () => {
    const { ms, path } = ok(lubianka, 'sedan')
    expect(checkRun(lubianka, 'sedan', ms - SAMPLE_MS, path)).toEqual({ ok: false, fail: 'duration' })
    expect(checkRun(lubianka, 'sedan', ms + SAMPLE_MS, path)).toEqual({ ok: false, fail: 'duration' })
    expect(checkRun(lubianka, 'sedan', ms - 1000, path)).toEqual({ ok: false, fail: 'duration' })
    // Anywhere inside the last gap is fine: that is the client's finish instant.
    const k = Math.ceil(ms / SAMPLE_MS)
    expect(checkRun(lubianka, 'sedan', (k - 1) * SAMPLE_MS + 1, path).ok).toBe(false) // too fast for the last gap
  })
  it('rejects claims that are not a time, a car or a path', () => {
    const { ms, path } = ok(lubianka, 'sedan')
    for (const t of [undefined, '70000', 70000.5, NaN, Infinity, 999, 0, -5, MAX_MS + 1])
      expect(checkRun(lubianka, 'sedan', t, path)).toEqual({ ok: false, fail: 'time' })
    for (const c of ['tank', '', undefined, 'constructor', '__proto__'])
      expect(checkRun(lubianka, c, ms, path)).toEqual({ ok: false, fail: 'car' })
    expect(checkRun(lubianka, 'sedan', ms, 'nope')).toEqual({ ok: false, fail: 'path' })
  })
  it('allows for the decimetre rounding of an honest driver at full speed on every segment', () => {
    // Worst case rounding: both ends of every gap round away from each other.
    const { ms, samples } = ok(lubianka, 'sedan', 1)
    const wobble = samples.map((s, i) => ({ ...s, x: s.x + (i % 2 ? 0.049 : -0.049) }))
    expect(checkRun(lubianka, 'sedan', ms, encodePath(wobble)).ok).toBe(true)
  })
})

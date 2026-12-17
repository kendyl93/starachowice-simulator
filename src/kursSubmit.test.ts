import { describe, expect, it } from 'vitest'
import {
  afterRun,
  bestToday,
  classify,
  dueOnOpen,
  fresh,
  flush,
  kursKey,
  parseBoard,
  parseStored,
  submission,
  withoutStale,
  type Pending,
  type Post,
  type Reply,
  type Run,
  type Stored,
} from './kursSubmit'

const run = (ms: number, extra: Partial<Run> = {}): Run => ({
  day: '2026-12-17',
  route: 'galaktyka',
  car: 'sedan',
  ms,
  path: 'AAAA',
  ...extra,
})
const named = (s: Partial<Stored> = {}): Stored => ({
  ...fresh(),
  player: 'abcdef12-3456-7890',
  name: 'Kasia',
  ...s,
})
const reply = (status: number, body: unknown = {}): Reply => ({ status, body })

describe('the saved record', () => {
  it('lives under a key that includes the deploy base', () => {
    expect(kursKey('/starachowice-simulator/')).not.toBe(kursKey('/starachowice-simulator/v3/'))
    expect(kursKey('/v3/')).toContain('/v3/')
  })
  it('starts empty from anything it cannot read', () => {
    expect(parseStored(null)).toEqual(fresh())
    expect(parseStored('{nope')).toEqual(fresh())
    expect(parseStored('"text"')).toEqual(fresh())
    expect(parseStored('[]')).toEqual(fresh())
  })
  it('keeps what is valid and repairs single bad fields', () => {
    const good = named({
      best: { day: '2026-12-17', route: 'galaktyka', ms: 61_230 },
      pending: { day: '2026-12-17', route: 'galaktyka', car: 'suv', ms: 61_230, path: 'AAAA' },
      hinted: true,
    })
    expect(parseStored(JSON.stringify(good))).toEqual(good)
    const bad = parseStored(
      JSON.stringify({
        player: 'x', // too short to be an id
        name: 'A\u0007B\n  C',
        best: { day: 'yesterday', route: 'x', ms: 1 },
        pending: { day: '2026-12-17', route: 'galaktyka', car: 'tank', ms: 5, path: 'AAAA' },
        hinted: 'yes',
      }),
    )
    expect(bad).toEqual({ name: 'A B C', hinted: false })
  })
  it('cuts a stored name to the name rules', () => {
    expect(parseStored(JSON.stringify({ name: 'x'.repeat(40) })).name).toHaveLength(16)
  })
})

describe('what a finished run does to the record', () => {
  it('the first run of the day is a best and is kept to be sent', () => {
    const r = afterRun(fresh(), run(70_000))
    expect(r.improved).toBe(true)
    expect(r.send).toEqual(run(70_000))
    expect(r.stored.best).toEqual({ day: '2026-12-17', route: 'galaktyka', ms: 70_000 })
    expect(r.stored.pending).toEqual(run(70_000))
  })
  it('a slower or equal run is neither sent nor kept', () => {
    const s = afterRun(fresh(), run(70_000)).stored
    for (const ms of [70_000, 70_001, 99_999]) {
      const r = afterRun(s, run(ms))
      expect(r.improved).toBe(false)
      expect(r.send).toBeUndefined()
      expect(r.stored).toBe(s)
      expect(r.best).toBe(70_000)
    }
  })
  it('a faster run replaces the best and the waiting run', () => {
    const s = afterRun(fresh(), run(70_000)).stored
    const r = afterRun(s, run(65_500, { car: 'sports', path: 'BBBB' }))
    expect(r.improved).toBe(true)
    expect(r.stored.pending).toMatchObject({ ms: 65_500, car: 'sports', path: 'BBBB' })
    expect(r.stored.best?.ms).toBe(65_500)
  })
  it("yesterday's best, or another route's, is not today's", () => {
    const s = afterRun(fresh(), run(50_000)).stored
    expect(bestToday(s, '2026-12-17', 'galaktyka')).toBe(50_000)
    expect(bestToday(s, '2026-12-18', 'galaktyka')).toBeUndefined()
    expect(bestToday(s, '2026-12-17', 'zapora')).toBeUndefined()
    expect(afterRun(s, run(90_000, { day: '2026-12-18', route: 'zapora' })).improved).toBe(true)
  })
})

describe('retrying when the game opens', () => {
  const pending: Pending = run(70_000)
  it('retries a run from today and forgets one from another day', () => {
    const s = named({ pending })
    expect(dueOnOpen(s, '2026-12-17')).toEqual(pending)
    expect(dueOnOpen(s, '2026-12-18')).toBeUndefined()
    expect(withoutStale(s, '2026-12-17')).toBe(s)
    expect(withoutStale(s, '2026-12-18').pending).toBeUndefined()
    expect(withoutStale(named(), '2026-12-18')).toEqual(named())
  })
})

describe('how the server answers', () => {
  it('takes a 200 with ok as sent, with the rank', () => {
    expect(classify(reply(200, { ok: true, rank: 3, entries: 12, improved: true }))).toEqual({
      kind: 'ok',
      rank: 3,
      entries: 12,
      improved: true,
    })
    expect(classify(reply(200, { ok: true, rank: 1, entries: 1, improved: false }))).toMatchObject({
      improved: false,
    })
  })
  it('keeps a run when there was no answer or a server error', () => {
    expect(classify(undefined)).toEqual({ kind: 'queued' })
    for (const status of [500, 502, 503, 530]) expect(classify(reply(status))).toEqual({ kind: 'queued' })
    expect(classify(reply(200, 'junk'))).toEqual({ kind: 'queued' }) // a 200 that is not ours
  })
  it('waits on a 429 for as long as the server says, within reason', () => {
    expect(classify(reply(429, { error: 'rate-limited', retryAfter: 7 }))).toEqual({
      kind: 'wait',
      seconds: 7,
    })
    expect(classify(reply(429, {}))).toEqual({ kind: 'wait', seconds: 5 })
    expect(classify(reply(429, { retryAfter: 100_000 }))).toEqual({ kind: 'wait', seconds: 300 })
    expect(classify(reply(429, { retryAfter: 0 }))).toEqual({ kind: 'wait', seconds: 1 })
  })
  it('drops a run for the wrong route, and any other refusal', () => {
    expect(classify(reply(422, { ok: false, error: 'wrong-route', today: 'zapora' }))).toEqual({
      kind: 'dropped',
      why: 'wrong-route',
    })
    expect(classify(reply(422, { ok: false, error: 'rejected', fail: 'speed' }))).toEqual({
      kind: 'dropped',
      why: 'rejected',
    })
    for (const status of [400, 413, 404]) expect(classify(reply(status))).toMatchObject({ kind: 'dropped' })
  })
})

describe('sending the waiting run', () => {
  const post = (r: Reply | undefined): Post & { calls: Record<string, unknown>[] } => {
    const calls: Record<string, unknown>[] = []
    return Object.assign(
      async (body: Record<string, unknown>) => {
        calls.push(body)
        return r
      },
      { calls },
    )
  }
  const waiting = named({ pending: run(70_000), best: { day: '2026-12-17', route: 'galaktyka', ms: 70_000 } })

  it('builds the body the server expects', () => {
    expect(submission(waiting, waiting.pending!)).toEqual({
      player: 'abcdef12-3456-7890',
      name: 'Kasia',
      car: 'sedan',
      route: 'galaktyka',
      ms: 70_000,
      path: 'AAAA',
    })
    expect(submission(named({ name: '' }), run(1))).toBeUndefined() // never without a name
    expect(submission({ ...named(), player: undefined }, run(1))).toBeUndefined() // nor an id
    expect(submission(named({ name: ' \u0007 ' }), run(1))).toBeUndefined()
  })
  it('does nothing without a waiting run', async () => {
    const p = post(reply(200))
    expect(await flush(named(), p)).toEqual({ stored: named() })
    expect(p.calls).toHaveLength(0)
  })
  it('clears the run once the server has it', async () => {
    const r = await flush(waiting, post(reply(200, { ok: true, rank: 2, entries: 5, improved: true })))
    expect(r.outcome).toMatchObject({ kind: 'ok', rank: 2 })
    expect(r.stored.pending).toBeUndefined()
    expect(r.stored.best?.ms).toBe(70_000)
  })
  it('keeps the run when the network fails or the server errors', async () => {
    for (const answer of [undefined, reply(503)]) {
      const r = await flush(waiting, post(answer))
      expect(r.outcome).toEqual({ kind: 'queued' })
      expect(r.stored.pending).toEqual(run(70_000))
    }
  })
  it('keeps the run on a 429 and reports the wait', async () => {
    const r = await flush(waiting, post(reply(429, { retryAfter: 12 })))
    expect(r.outcome).toEqual({ kind: 'wait', seconds: 12 })
    expect(r.stored.pending).toEqual(run(70_000))
  })
  it('drops a wrong-route run, and the best that never counted with it', async () => {
    const r = await flush(waiting, post(reply(422, { error: 'wrong-route' })))
    expect(r.outcome).toEqual({ kind: 'dropped', why: 'wrong-route' })
    expect(r.stored.pending).toBeUndefined()
    expect(r.stored.best).toBeUndefined()
  })
  it('keeps a better best when an older run is dropped', async () => {
    const s = { ...waiting, best: { day: '2026-12-17', route: 'galaktyka', ms: 60_000 } }
    const r = await flush(s, post(reply(422, { error: 'rejected' })))
    expect(r.stored.best?.ms).toBe(60_000)
  })
  it('does not call the network for a run it cannot name', async () => {
    const p = post(reply(200, { ok: true }))
    const r = await flush(named({ name: '', pending: run(70_000) }), p)
    expect(p.calls).toHaveLength(0)
    expect(r.outcome).toEqual({ kind: 'queued' })
    expect(r.stored.pending).toBeDefined()
  })
})

describe('reading the board', () => {
  const row = (rank: number, id: string, name = 'Kasia', ms = 61_000) => ({
    rank,
    id,
    name,
    car: 'sedan',
    ms,
  })
  const good = {
    ok: true,
    day: '2026-12-17',
    route: 'galaktyka',
    top: [row(1, 'a1'), row(2, 'b2', 'Tomek', 62_000)],
    me: row(2, 'b2', 'Tomek', 62_000),
    entries: 2,
    yesterday: row(1, 'z9', 'Ola', 59_000),
  }
  it('reads a well-formed board', () => {
    const { ok: _ok, ...board } = good
    expect(parseBoard(good)).toEqual(board)
    expect(parseBoard({ ...good, me: undefined, yesterday: undefined })).toMatchObject({ top: good.top })
  })
  it('refuses anything else', () => {
    for (const junk of [
      null,
      'x',
      {},
      { ...good, ok: false },
      { ...good, day: 'today' },
      { ...good, top: 'no' },
    ])
      expect(parseBoard(junk)).toBeUndefined()
    expect(parseBoard({ ...good, top: [{ ...row(1, 'a'), car: 'tank' }] })).toBeUndefined()
    expect(parseBoard({ ...good, top: [{ ...row(1, 'a'), ms: -5 }] })).toBeUndefined()
    expect(parseBoard({ ...good, top: [{ ...row(0, 'a') }] })).toBeUndefined()
  })
  it('cleans a name again and never passes markup on as anything but text', () => {
    const b = parseBoard({
      ...good,
      top: [row(1, 'a', '<img src=x onerror=1>\u0000\u0007x'.padEnd(40, 'y'))],
    })!
    expect(b.top[0].name).not.toMatch(/[\u0000-\u001f]/)
    expect(b.top[0].name.length).toBeLessThanOrEqual(16)
  })
})

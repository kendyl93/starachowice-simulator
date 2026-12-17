import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  encodePath,
  routes,
  SAMPLE_MS,
  START,
  topSpeed,
  type CarId,
  type Route,
  type Sample,
} from '../../src/kurs'
import { BoardStore, handle, isOwner, Limiter, type Run, type Sql } from '../src/board'

// The same SQL the Durable Object runs, against real SQLite in memory.
const memory = (): Sql => {
  const db = new DatabaseSync(':memory:')
  return {
    exec(query, ...bindings) {
      const statement = db.prepare(query)
      if (/^\s*SELECT/i.test(query)) return { toArray: () => statement.all(...bindings) }
      statement.run(...bindings)
      return { toArray: () => [] }
    },
  }
}
let ids = 0
const store = () => new BoardStore(memory(), () => `run${String(++ids).padStart(8, '0')}`)

const NOON = Date.parse('2026-12-17T11:00:00Z') // Thursday: the galaktyka route
const DAY = '2026-12-17'
const DAY_MS = 86_400_000
const run = (player: string, ms: number, extra: Partial<Run> = {}): Run => ({
  player: player.padEnd(8, '_'),
  name: player,
  car: 'sedan',
  ms,
  path: `path-${player}-${ms}`,
  ...extra,
})

describe('board store', () => {
  it('starts a row for a first run, ranked first', () => {
    const s = store()
    expect(s.submit(DAY, run('Kasia', 70_000), NOON)).toMatchObject({
      improved: true,
      ms: 70_000,
      rank: 1,
      entries: 1,
      day: DAY,
    })
  })
  it('ranks by time and keeps one row per player per day, best time winning', () => {
    const s = store()
    s.submit(DAY, run('Kasia', 70_000), NOON)
    expect(s.submit(DAY, run('Piotr', 80_000), NOON + 1)).toMatchObject({ rank: 2, entries: 2 })
    // A slower run by Piotr changes nothing.
    expect(s.submit(DAY, run('Piotr', 90_000), NOON + 2)).toMatchObject({
      improved: false,
      ms: 80_000,
      rank: 2,
      entries: 2,
    })
    // A faster one replaces his row, and now he leads.
    expect(s.submit(DAY, run('Piotr', 60_000), NOON + 3)).toMatchObject({
      improved: true,
      ms: 60_000,
      rank: 1,
      entries: 2,
    })
    expect(s.board(DAY).top.map((r) => [r.name, r.ms])).toEqual([
      ['Piotr', 60_000],
      ['Kasia', 70_000],
    ])
  })
  it('keeps each player’s best path, and the row id, so a shared link follows the best run', () => {
    const s = store()
    const first = s.submit(DAY, run('Kasia', 70_000), NOON)
    const better = s.submit(DAY, run('Kasia', 65_000), NOON + 10)
    const worse = s.submit(DAY, run('Kasia', 99_000), NOON + 20)
    expect(better.id).toBe(first.id)
    expect(worse.id).toBe(first.id)
    expect(s.run(first.id, DAY)).toMatchObject({ ms: 65_000, path: 'path-Kasia-65000' })
  })
  it('lets the earlier run keep a tie', () => {
    const s = store()
    s.submit(DAY, run('Ala', 70_000), NOON)
    expect(s.submit(DAY, run('Bob', 70_000), NOON + 5).rank).toBe(2)
    expect(s.board(DAY).top.map((r) => r.name)).toEqual(['Ala', 'Bob'])
    // A tying run by Ala herself later does not move her behind Bob.
    s.submit(DAY, run('Ala', 70_000), NOON + 9)
    expect(s.board(DAY).top.map((r) => r.name)).toEqual(['Ala', 'Bob'])
  })
  it('keeps days apart: the same player has a row on each', () => {
    const s = store()
    s.submit('2026-12-17', run('Kasia', 70_000), NOON)
    s.submit('2026-12-18', run('Kasia', 90_000), NOON + DAY_MS)
    expect(s.board('2026-12-17').top).toHaveLength(1)
    expect(s.board('2026-12-18').top[0].ms).toBe(90_000)
  })
  it('follows a change of name on the same row', () => {
    const s = store()
    s.submit(DAY, run('Kasia', 70_000), NOON)
    s.submit(DAY, run('Kasia', 99_000, { name: 'Kasia K.' }), NOON + 10)
    expect(s.board(DAY).top.map((r) => r.name)).toEqual(['Kasia K.'])
  })

  it('reads today’s top ten, the caller’s own row with its true rank, and yesterday’s winner', () => {
    const s = store()
    for (let i = 0; i < 15; i++)
      s.submit(DAY, run(`P${String(i).padStart(2, '0')}`, 60_000 + i * 1000), NOON + i)
    s.submit('2026-12-16', run('Zosia', 71_234, { car: 'sports' }), NOON - DAY_MS)
    s.submit('2026-12-16', run('Staszek', 80_000), NOON - DAY_MS + 1)
    const mine = run('P12', 0).player
    const b = s.board(DAY, mine)
    expect(b.top).toHaveLength(10)
    expect(b.top.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(b.top[0]).toMatchObject({ name: 'P00', ms: 60_000, car: 'sedan' })
    expect(b.me).toMatchObject({ rank: 13, name: 'P12', ms: 72_000 })
    expect(b.entries).toBe(15)
    expect(b.yesterday).toMatchObject({ name: 'Zosia', ms: 71_234, car: 'sports' })
  })
  it('has no own row for an unknown player and no winner on a quiet day', () => {
    const s = store()
    s.submit(DAY, run('Kasia', 70_000), NOON)
    const b = s.board(DAY, 'nobody___')
    expect(b.me).toBeUndefined()
    expect(b.yesterday).toBeUndefined()
    expect(store().board(DAY)).toMatchObject({ top: [], entries: 0 })
  })

  it('deletes rows and paths older than 7 days when a run is written, and keeps the rest', () => {
    const s = store()
    // Each run is written on its own day, so nothing is old yet; then a run on the 17th.
    const days = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-16']
    const made = days.map((d, i) => s.submit(d, run(`P${i}`, 70_000 + i), Date.parse(d + 'T11:00:00Z')).id)
    made.push(s.submit(DAY, run('P4', 70_004), NOON).id)
    // Written on the 17th: the 10th is exactly 7 days back and stays; the 9th and 8th go.
    expect(made.map((id) => s.run(id, DAY)?.day)).toEqual([
      undefined,
      undefined,
      '2026-12-10',
      '2026-12-16',
      DAY,
    ])
    expect(s.board('2026-12-09').top).toEqual([])
    expect(s.board('2026-12-08').top).toEqual([])
    expect(s.board('2026-12-10').top).toHaveLength(1)
  })
  it('purges once the clock reaches a new day, even if that run is for yesterday', () => {
    const s = store()
    s.submit('2026-12-10', run('Old', 70_000), NOON - 7 * DAY_MS)
    const next = NOON + DAY_MS // the 18th: the 10th is now 8 days old
    s.submit(DAY, run('New', 70_000), next)
    expect(s.board('2026-12-10').top).toEqual([])
  })
  it('never serves a row past 7 days even if the purge has not run', () => {
    const s = store()
    const { id } = s.submit('2026-12-10', run('Old', 70_000), NOON - 7 * DAY_MS)
    expect(s.run(id, '2026-12-17')).toBeDefined()
    expect(s.run(id, '2026-12-18')).toBeUndefined()
  })
  it('removes one row by run id, and says when there was none', () => {
    const s = store()
    const a = s.submit(DAY, run('Ala', 70_000), NOON),
      b = s.submit(DAY, run('Bob', 80_000), NOON)
    expect(s.remove(a.id)).toBe(true)
    expect(s.remove(a.id)).toBe(false)
    expect(s.board(DAY).top.map((r) => r.name)).toEqual(['Bob'])
    expect(s.run(b.id, DAY)).toBeDefined()
    // After deletion the player may post a new row for the day (and Ala is first again).
    expect(s.submit(DAY, run('Ala', 75_000), NOON + 5)).toMatchObject({ improved: true, rank: 1 })
  })
})

describe('counter store', () => {
  it('sums each ping on its day', () => {
    const s = store()
    for (const [day, kind] of [
      ['2026-12-18', 'new'],
      ['2026-12-18', 'new'],
      ['2026-12-18', 'visit'],
      ['2026-12-19', 'return'],
    ] as const)
      s.count(day, kind)
    const t = s.totals()
    expect(t).toMatchObject({ players: 2, returned: 1, visits: 1, returnRate: 0.5 })
    expect(t.days.map((d) => [d.day, d.new, d.return, d.visit])).toEqual([
      ['2026-12-18', 2, 0, 1],
      ['2026-12-19', 0, 1, 0],
    ])
  })
  it('fills the 10-second histogram and gives the median', () => {
    const s = store()
    for (const sec of [30, 35, 290, 305, 600]) s.session('2026-12-18', sec)
    const t = s.totals()
    expect(t.sessions).toBe(5)
    expect(t.medianSeconds).toBeGreaterThanOrEqual(290)
    expect(t.medianSeconds).toBeLessThan(300)
  })
  it('moves a corrected session to its new bucket instead of counting it twice', () => {
    const s = store()
    s.session('2026-12-18', 100)
    s.session('2026-12-18', 200, 100)
    const t = s.totals()
    expect(t.sessions).toBe(1)
    expect(t.medianSeconds).toBe(205)
  })
  it('leaves a correction inside the same bucket alone', () => {
    const s = store()
    s.session('2026-12-18', 101)
    s.session('2026-12-18', 108, 101)
    expect(s.totals().sessions).toBe(1)
  })
  it('finds the earlier report on yesterday’s row when midnight passed in between', () => {
    const s = store()
    s.session('2026-12-18', 100)
    s.session('2026-12-19', 200, 100)
    const t = s.totals()
    expect(t.sessions).toBe(1)
    expect(t.days.find((d) => d.day === '2026-12-18')!.sessions).toBe(0)
  })
  it('never goes below zero when the earlier report is gone', () => {
    const s = store()
    s.session('2026-12-18', 200, 100)
    expect(s.totals().sessions).toBe(1)
  })
})

describe('limiter', () => {
  it('lets one submission through, then asks for a gap', () => {
    const l = new Limiter(5000, 30)
    expect(l.take('a', 0)).toBe(0)
    expect(l.take('a', 1000)).toBe(4000)
    expect(l.take('a', 5000)).toBe(0)
  })
  it('keeps players apart', () => {
    const l = new Limiter(5000, 30)
    l.take('a', 0)
    expect(l.take('b', 1)).toBe(0)
  })
  it('caps submissions per hour, and frees them as the hour passes', () => {
    const l = new Limiter(5000, 3)
    expect([0, 6000, 12_000].map((t) => l.take('a', t))).toEqual([0, 0, 0])
    expect(l.take('a', 20_000)).toBe(3_600_000 - 20_000)
    expect(l.take('a', 3_600_001)).toBe(0)
  })
  it('does not let refused calls extend the wait', () => {
    const l = new Limiter(5000, 30)
    l.take('a', 0)
    for (let t = 100; t < 4000; t += 100) l.take('a', t)
    expect(l.take('a', 5000)).toBe(0)
  })
  it('forgets idle players so memory stays bounded', () => {
    const l = new Limiter(5000, 30)
    for (let i = 0; i < 6000; i++) l.take(`p${i}`, 0)
    l.take('late', 4_000_000)
    expect((l as unknown as { seen: Map<string, number[]> }).seen.size).toBeLessThan(10)
  })
})

describe('owner secret', () => {
  const req = (auth?: string) =>
    new Request('https://x.test/admin/counts', { headers: auth ? { Authorization: auth } : {} })
  it('accepts only the exact secret', async () => {
    expect(await isOwner(req('Bearer s3cret'), 's3cret')).toBe(true)
    for (const bad of [
      'Bearer s3cre',
      'Bearer s3cret2',
      'Bearer ',
      'Bearer',
      's3cret',
      'Basic s3cret',
      undefined,
    ])
      expect(await isOwner(req(bad), 's3cret')).toBe(false)
  })
  it('is never open when no secret is set', async () => {
    expect(await isOwner(req('Bearer '), undefined)).toBe(false)
    expect(await isOwner(req('Bearer anything'), undefined)).toBe(false)
    expect(await isOwner(req('Bearer '), '')).toBe(false)
  })
})

// A straight drive from the start to the route's end, sampled as the client does.
function drive(route: Route, car: CarId, fraction = 0.8) {
  const [sx, sz] = START,
    [ex, ez] = route.to,
    d = Math.hypot(ex - sx, ez - sz),
    v = topSpeed[car] * fraction,
    ms = Math.ceil((d / v) * 1000),
    k = Math.ceil(ms / SAMPLE_MS)
  const samples: Sample[] = []
  for (let i = 0; i <= k; i++) {
    const f = Math.min(1, (v * (i < k ? i * SAMPLE_MS : ms)) / 1000 / d)
    samples.push({ x: sx + (ex - sx) * f, z: sz + (ez - sz) * f, h: 0 })
  }
  return { ms, path: encodePath(samples) }
}
const today = routes.find((r) => r.id === 'galaktyka')!
const good = drive(today, 'sedan')

describe('http', () => {
  const setup = () => ({ s: store(), l: new Limiter() })
  const call = async (
    ctx: { s: BoardStore; l: Limiter },
    method: string,
    path: string,
    body?: unknown,
    { owner = false, now = NOON, headers = {} as Record<string, string> } = {},
  ) => {
    const res = await handle(
      ctx.s,
      ctx.l,
      new Request('https://relay.test' + path, {
        method,
        headers: { Origin: 'https://kendyl93.github.io', ...headers },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
      owner,
      now,
    )
    const text = await res.text()
    return { res, status: res.status, json: text ? JSON.parse(text) : undefined }
  }
  const submit = (player = 'abcdefgh1', extra: Record<string, unknown> = {}) => ({
    player,
    name: 'Kasia',
    car: 'sedan',
    route: 'galaktyka',
    ms: good.ms,
    path: good.path,
    ...extra,
  })

  it('answers preflight and tells the page origin it may read replies', async () => {
    const c = setup()
    const { res, status } = await call(c, 'OPTIONS', '/board/submit')
    expect(status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://kendyl93.github.io')
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type')
    const got = await call(c, 'GET', '/board')
    expect(got.res.headers.get('Access-Control-Allow-Origin')).toBe('https://kendyl93.github.io')
    expect(got.res.headers.get('Cache-Control')).toBe('no-store')
  })
  it('takes an honest run for today’s route and shows it on the board', async () => {
    const c = setup()
    const sent = await call(c, 'POST', '/board/submit', submit())
    expect(sent.status).toBe(200)
    expect(sent.json).toMatchObject({ ok: true, improved: true, rank: 1, entries: 1, ms: good.ms, day: DAY })
    const board = await call(c, 'GET', '/board?player=abcdefgh1')
    expect(board.json).toMatchObject({ ok: true, day: DAY, route: 'galaktyka', entries: 1 })
    expect(board.json.top[0]).toMatchObject({ rank: 1, name: 'Kasia', car: 'sedan', ms: good.ms })
    expect(board.json.me).toMatchObject({ rank: 1, id: sent.json.id })
    expect(board.json.top[0].path).toBeUndefined()
    expect(JSON.stringify(board.json)).not.toContain('abcdefgh1')
  })
  it('serves a stored path by run id', async () => {
    const c = setup()
    const { json } = await call(c, 'POST', '/board/submit', submit())
    const got = await call(c, 'GET', `/board/run/${json.id}`)
    expect(got.json).toMatchObject({
      ok: true,
      id: json.id,
      day: DAY,
      route: 'galaktyka',
      name: 'Kasia',
      car: 'sedan',
      ms: good.ms,
      path: good.path,
    })
    expect((await call(c, 'GET', '/board/run/nosuchrun1')).status).toBe(404)
    expect((await call(c, 'GET', '/board/run/..%2f..%2fadmin')).status).toBe(404)
  })
  it('rejects a run for any other day’s route', async () => {
    const c = setup()
    for (const route of ['zapora', 'kosciol', 'lubianka', 'lelewela', 'wysockiego', '', undefined]) {
      const r = await call(c, 'POST', '/board/submit', submit('abcdefgh1', { route }))
      expect(r.status).toBe(422)
      expect(r.json).toMatchObject({ error: 'wrong-route', today: 'galaktyka' })
    }
    expect((await call(c, 'GET', '/board')).json.entries).toBe(0)
  })
  it('takes yesterday’s route just after midnight, filed under yesterday', async () => {
    const c = setup()
    const midnight = Date.parse('2026-12-17T23:00:00Z') + 30_000 // 00:00:30 on the 18th
    const r = await call(c, 'POST', '/board/submit', submit(), { now: midnight })
    expect(r.json).toMatchObject({ ok: true, day: '2026-12-17' })
    const late = await call(c, 'POST', '/board/submit', submit('zzzzzzzz2'), { now: midnight + 11 * 60_000 })
    expect(late.json).toMatchObject({ error: 'wrong-route' })
    expect((await call(c, 'GET', '/board', undefined, { now: midnight })).json).toMatchObject({
      day: '2026-12-18',
      entries: 0,
      yesterday: { name: 'Kasia' },
    })
  })
  it('rejects a cheat with the reason', async () => {
    const c = setup()
    const fast = drive(today, 'sports', 0.9)
    const r = await call(c, 'POST', '/board/submit', submit('abcdefgh1', { ...fast, car: 'sedan' }))
    expect(r.status).toBe(422)
    expect(r.json).toMatchObject({ error: 'rejected', fail: 'speed' })
    expect(
      (await call(c, 'POST', '/board/submit', submit('abcdefgh2', { ms: good.ms - 2000 }))).json,
    ).toMatchObject({ fail: 'duration' })
  })
  it('cleans the name: control characters out, 16 characters, plain text', async () => {
    const c = setup()
    const long = await call(c, 'POST', '/board/submit', submit('abcdefgh1', { name: 'x'.repeat(40) }))
    const names = async () => (await call(c, 'GET', '/board')).json.top.map((r: { name: string }) => r.name)
    expect(await names()).toEqual(['x'.repeat(16)])
    expect(long.status).toBe(200)
    await call(c, 'POST', '/board/submit', submit('abcdefgh2', { name: ' \u0000‮A\tB\n<b>c</b> ' }), {
      now: NOON + 10_000,
    })
    expect((await names()).sort()).toEqual(['A B <b>c</b>'.slice(0, 16).trim(), 'x'.repeat(16)].sort())
    for (const bad of ['', '   ', '\u0000\u0001', 42, null, undefined])
      expect(
        (await call(c, 'POST', '/board/submit', submit('abcdefgh3', { name: bad }), { now: NOON + 20_000 }))
          .status,
      ).toBe(400)
  })
  it('rejects a bad body, a bad id and a bad car', async () => {
    const c = setup()
    let t = NOON
    for (const body of [
      '{',
      'null',
      '[]',
      '5',
      submit('short'),
      submit('has space id'),
      submit('abcdefgh1', { car: 'tank' }),
      submit('abcdefgh1', { path: 7 }),
      submit('abcdefgh1', { ms: 'fast' }),
    ]) {
      const r = await call(c, 'POST', '/board/submit', body, { now: (t += 10_000) })
      expect([400, 422]).toContain(r.status)
    }
    expect((await call(c, 'GET', '/board')).json.entries).toBe(0)
  })
  it('rejects a path over about 8 KB, and a body bigger than that', async () => {
    const c = setup()
    const big = await call(c, 'POST', '/board/submit', submit('abcdefgh1', { path: 'A'.repeat(8196) }))
    expect(big.status).toBe(413)
    const huge = await call(c, 'POST', '/board/submit', 'x'.repeat(20_000))
    expect(huge.status).toBe(413)
  })
  it('limits submissions per player id, with Retry-After, and lets others through', async () => {
    const c = setup()
    expect((await call(c, 'POST', '/board/submit', submit('abcdefgh1'))).status).toBe(200)
    const again = await call(c, 'POST', '/board/submit', submit('abcdefgh1'), { now: NOON + 1000 })
    expect(again.status).toBe(429)
    expect(again.res.headers.get('Retry-After')).toBe('4')
    expect(again.json).toMatchObject({ error: 'rate-limited', retryAfter: 4 })
    expect((await call(c, 'POST', '/board/submit', submit('abcdefgh2'), { now: NOON + 1000 })).status).toBe(
      200,
    )
    expect((await call(c, 'POST', '/board/submit', submit('abcdefgh1'), { now: NOON + 6000 })).status).toBe(
      200,
    )
  })

  it('takes the counter pings and answers nothing', async () => {
    const c = setup()
    for (const kind of ['new', 'visit', 'return', 'visit']) {
      const r = await call(c, 'POST', `/count/${kind}`)
      expect(r.status).toBe(204)
      expect(r.json).toBeUndefined()
    }
    expect((await call(c, 'POST', '/count/session?s=130')).status).toBe(204)
    expect((await call(c, 'POST', '/count/session?s=250&was=130')).status).toBe(204)
    const t = (await call(c, 'GET', '/admin/counts', undefined, { owner: true })).json
    expect(t).toMatchObject({ ok: true, players: 1, returned: 1, visits: 2, sessions: 1 })
    expect(t.medianSeconds).toBe(255)
  })
  it('refuses odd counter calls', async () => {
    const c = setup()
    expect((await call(c, 'POST', '/count/bogus')).status).toBe(404)
    expect((await call(c, 'POST', '/count/new/extra')).status).toBe(404)
    for (const q of ['', '?s=abc', '?s=-5', '?s=1.5', '?s=1&was=x', '?s=99999999999'])
      expect((await call(c, 'POST', `/count/session${q}`)).status).toBe(400)
    expect((await call(c, 'GET', '/count/new')).status).toBe(404)
  })
  it('sends no id and stores none: the counter tables hold sums only', async () => {
    const sql = memory()
    const s = new BoardStore(sql)
    const c = { s, l: new Limiter() }
    await call(c, 'POST', '/count/new', undefined, { headers: { 'CF-Connecting-IP': '203.0.113.9' } })
    const all = JSON.stringify([
      sql.exec('SELECT * FROM counts').toArray(),
      sql.exec('SELECT * FROM sessions').toArray(),
    ])
    expect(all).not.toContain('203.0.113.9')
    expect(Object.keys(sql.exec('SELECT * FROM counts').toArray()[0]).sort()).toEqual(['day', 'kind', 'n'])
  })

  it('keeps the owner’s commands shut without the secret', async () => {
    const c = setup()
    const sent = await call(c, 'POST', '/board/submit', submit())
    for (const [m, p] of [
      ['GET', '/admin/counts'],
      ['DELETE', `/admin/row/${sent.json.id}`],
      ['GET', '/admin/anything'],
    ])
      expect((await call(c, m, p)).status).toBe(401)
    expect((await call(c, 'GET', '/board')).json.entries).toBe(1)
  })
  it('lets the owner delete one row by run id', async () => {
    const c = setup()
    const a = await call(c, 'POST', '/board/submit', submit('abcdefgh1'))
    await call(c, 'POST', '/board/submit', submit('abcdefgh2', { name: 'Rude' }), { now: NOON + 6000 })
    const gone = await call(c, 'DELETE', '/admin/row/' + a.json.id, undefined, { owner: true })
    expect(gone.status).toBe(200)
    expect((await call(c, 'GET', '/board')).json.top.map((r: { name: string }) => r.name)).toEqual(['Rude'])
    expect((await call(c, 'DELETE', '/admin/row/' + a.json.id, undefined, { owner: true })).status).toBe(404)
  })
  it('knows nothing else', async () => {
    const c = setup()
    for (const [m, p] of [
      ['GET', '/'],
      ['GET', '/nope'],
      ['GET', '/board/submit'],
      ['POST', '/board'],
      ['DELETE', '/board/run/abcdefgh1'],
    ])
      expect((await call(c, m, p)).status).toBe(404)
  })
})

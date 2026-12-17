// The board and the counter: storage and HTTP for the `Board` Durable Object in index.ts. Nothing
// here imports the Workers runtime, so relay/test runs it in Node against a real SQLite database.
//
// Endpoints (JSON; every one answers CORS for the page origin the Worker already allowed):
//   POST   /board/submit        { player, name, car, route, ms, path }  -> { ok, id, ms, improved, rank, entries, day }
//   GET    /board?player=<id>   -> { ok, day, route, top: Row[], me?: Row, entries, yesterday?: Row }
//   GET    /board/run/<run id>  -> { ok, id, day, route, name, car, ms, path }
//   POST   /count/new|return|visit                    -> 204
//   POST   /count/session?s=<seconds>[&was=<seconds>]  -> 204 (was: an earlier report of the same session)
//   GET    /admin/counts        owner only -> the totals
//   DELETE /admin/row/<run id>  owner only -> removes one board row
// Row = { rank, id, name, car, ms }. Owner endpoints need `Authorization: Bearer <ADMIN_TOKEN>`.
import { bucketOf, isKind, MAX_SECONDS, totals as sumTotals, type Kind } from '../../src/counts'
import {
  checkRun,
  dayOf,
  isCar,
  oldestKept,
  PATH_MAX,
  routeOn,
  routes,
  warsaw,
  addDays,
  type CarId,
} from '../../src/kurs'
import { cleanName } from '../../src/names'

// What the store needs from SqlStorage (ctx.storage.sql) in a Durable Object.
export interface Sql {
  exec(query: string, ...bindings: any[]): { toArray(): any[] }
}

export type Row = { rank: number; id: string; name: string; car: CarId; ms: number }
export type Run = { player: string; name: string; car: CarId; ms: number; path: string }

const TOP = 10,
  BODY_MAX = PATH_MAX + 1024
export const isPlayer = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{8,40}$/.test(id)
const isRunId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{8,32}$/.test(id)

export class BoardStore {
  private purged = ''
  constructor(
    private sql: Sql,
    private makeId: () => string = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12),
  ) {
    for (const q of [
      `CREATE TABLE IF NOT EXISTS runs (
         id TEXT PRIMARY KEY, day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL,
         car TEXT NOT NULL, ms INTEGER NOT NULL, path TEXT NOT NULL, at INTEGER NOT NULL,
         UNIQUE (day, player))`,
      `CREATE INDEX IF NOT EXISTS runs_rank ON runs (day, ms, at)`,
      `CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, kind))`,
      `CREATE TABLE IF NOT EXISTS sessions (day TEXT NOT NULL, bucket INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, bucket))`,
    ])
      this.sql.exec(q)
  }

  // Rows and paths older than KEEP_DAYS go. Run lazily on a write, once per Warsaw day per instance
  // (the delete is harmless to repeat), and reads ignore stale rows whether or not it has run.
  purge(today: string) {
    if (this.purged === today) return
    this.sql.exec(`DELETE FROM runs WHERE day < ?`, oldestKept(today))
    this.purged = today
  }

  private rank(day: string, ms: number, at: number) {
    const [{ c }] = this.sql
      .exec(
        `SELECT COUNT(*) AS c FROM runs WHERE day = ? AND (ms < ? OR (ms = ? AND at < ?))`,
        day,
        ms,
        ms,
        at,
      )
      .toArray()
    return c + 1
  }
  private entries(day: string) {
    return this.sql.exec(`SELECT COUNT(*) AS c FROM runs WHERE day = ?`, day).toArray()[0].c as number
  }

  // One row per player per day, best time wins; a tie keeps the earlier run. The row keeps its id, so a
  // shared link follows the player's current best.
  submit(day: string, run: Run, now: number) {
    this.purge(warsaw(now).day)
    const [old] = this.sql
      .exec(`SELECT id, ms, at, name FROM runs WHERE day = ? AND player = ?`, day, run.player)
      .toArray()
    let id: string, ms: number, at: number
    const improved = !old || run.ms < old.ms
    if (!old) {
      id = this.makeId()
      this.sql.exec(
        `INSERT INTO runs (id, day, player, name, car, ms, path, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        day,
        run.player,
        run.name,
        run.car,
        run.ms,
        run.path,
        now,
      )
      ;({ ms, at } = { ms: run.ms, at: now })
    } else if (improved) {
      id = old.id
      this.sql.exec(
        `UPDATE runs SET name = ?, car = ?, ms = ?, path = ?, at = ? WHERE id = ?`,
        run.name,
        run.car,
        run.ms,
        run.path,
        now,
        id,
      )
      ;({ ms, at } = { ms: run.ms, at: now })
    } else {
      id = old.id
      if (old.name !== run.name) this.sql.exec(`UPDATE runs SET name = ? WHERE id = ?`, run.name, id)
      ;({ ms, at } = old)
    }
    return { id, ms, improved, rank: this.rank(day, ms, at), entries: this.entries(day), day }
  }

  private rows(query: string, ...bindings: unknown[]) {
    return this.sql.exec(query, ...bindings).toArray() as Omit<Row, 'rank'>[]
  }
  // Today's top ten, the caller's own row (with its true rank) and yesterday's winner.
  board(today: string, player?: string) {
    const top = this.rows(
      `SELECT id, name, car, ms FROM runs WHERE day = ? ORDER BY ms, at, id LIMIT ${TOP}`,
      today,
    ).map((r, i): Row => ({ rank: i + 1, ...r }))
    let me: Row | undefined
    if (player) {
      const [own] = this.sql
        .exec(`SELECT id, name, car, ms, at FROM runs WHERE day = ? AND player = ?`, today, player)
        .toArray()
      if (own)
        me = { rank: this.rank(today, own.ms, own.at), id: own.id, name: own.name, car: own.car, ms: own.ms }
    }
    const [winner] = this.rows(
      `SELECT id, name, car, ms FROM runs WHERE day = ? ORDER BY ms, at, id LIMIT 1`,
      addDays(today, -1),
    )
    return { top, me, entries: this.entries(today), yesterday: winner && { rank: 1, ...winner } }
  }

  run(id: string, today: string) {
    const [r] = this.sql
      .exec(`SELECT id, day, name, car, ms, path FROM runs WHERE id = ? AND day >= ?`, id, oldestKept(today))
      .toArray()
    return r as { id: string; day: string; name: string; car: CarId; ms: number; path: string } | undefined
  }
  remove(id: string) {
    const found = this.sql.exec(`SELECT 1 AS one FROM runs WHERE id = ?`, id).toArray().length > 0
    if (found) this.sql.exec(`DELETE FROM runs WHERE id = ?`, id)
    return found
  }

  // ---- Counter ----
  count(day: string, kind: Kind) {
    this.sql.exec(
      `INSERT INTO counts (day, kind, n) VALUES (?, ?, 1) ON CONFLICT (day, kind) DO UPDATE SET n = n + 1`,
      day,
      kind,
    )
  }
  // A finished stretch of play. `was` is the length the same session reported earlier, sent again when
  // the player came back inside the grace period: it moves from its old bucket to the new one instead of
  // counting twice. The old report may sit on yesterday's row if midnight passed between the two.
  session(day: string, seconds: number, was?: number) {
    const bucket = bucketOf(seconds)
    if (was !== undefined) {
      const old = bucketOf(was)
      if (old === bucket) return
      for (const d of [day, addDays(day, -1)]) {
        const [row] = this.sql.exec(`SELECT n FROM sessions WHERE day = ? AND bucket = ?`, d, old).toArray()
        if (row?.n > 0) {
          this.sql.exec(`UPDATE sessions SET n = n - 1 WHERE day = ? AND bucket = ?`, d, old)
          break
        }
      }
    }
    this.sql.exec(
      `INSERT INTO sessions (day, bucket, n) VALUES (?, ?, 1) ON CONFLICT (day, bucket) DO UPDATE SET n = n + 1`,
      day,
      bucket,
    )
  }
  totals() {
    return sumTotals(
      this.sql.exec(`SELECT day, kind, n FROM counts`).toArray(),
      this.sql.exec(`SELECT day, bucket, n FROM sessions`).toArray(),
    )
  }
}

// A submission limit per player id, kept in memory: a speed bump that a restart resets. One run takes
// at least several seconds to drive, so a gap that short is a script.
export class Limiter {
  private seen = new Map<string, number[]>()
  constructor(
    private gap = 5000,
    private perHour = 30,
  ) {}
  // 0 when the call may go ahead (and is recorded), else the milliseconds to wait.
  take(key: string, now: number) {
    const hour = (this.seen.get(key) ?? []).filter((t) => now - t < 3_600_000),
      last = hour[hour.length - 1]
    let wait = 0
    if (last !== undefined && now - last < this.gap) wait = this.gap - (now - last)
    else if (hour.length >= this.perHour) wait = hour[0] + 3_600_000 - now
    if (wait) this.seen.set(key, hour)
    else this.seen.set(key, [...hour, now])
    if (this.seen.size > 5000)
      for (const [k, v] of this.seen) if (now - v[v.length - 1] >= 3_600_000) this.seen.delete(k)
    return wait
  }
}

// Constant-time comparison of the owner's secret.
export async function isOwner(request: Request, token: string | undefined) {
  if (!token) return false
  const given = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? ''
  const digest = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([digest(given), digest(token)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

const reply = (status: number, body: unknown, origin: string | null, extra: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      'Cache-Control': 'no-store',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
      ...extra,
    },
  })

const whole = (text: string | null) => (text !== null && /^\d{1,9}$/.test(text) ? Number(text) : undefined)

// `owner` says whether the caller proved the owner's secret; the Worker decides that and the origin.
export async function handle(
  store: BoardStore,
  limiter: Limiter,
  request: Request,
  owner: boolean,
  now = Date.now(),
): Promise<Response> {
  const url = new URL(request.url),
    origin = request.headers.get('Origin'),
    parts = url.pathname.split('/').filter(Boolean),
    out = (status: number, body?: unknown, extra?: Record<string, string>) =>
      reply(status, body, origin, extra),
    bad = (status: number, error: string, more: Record<string, unknown> = {}) =>
      out(status, { ok: false, error, ...more })
  const { day } = warsaw(now)

  if (request.method === 'OPTIONS')
    return out(204, undefined, {
      'Access-Control-Allow-Methods': 'GET, POST, DELETE',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    })

  if (parts[0] === 'admin') {
    if (!owner) return bad(401, 'unauthorized')
    if (request.method === 'GET' && parts[1] === 'counts' && parts.length === 2)
      return out(200, { ok: true, ...store.totals() })
    if (request.method === 'DELETE' && parts[1] === 'row' && parts.length === 3)
      return isRunId(parts[2]) && store.remove(parts[2]) ? out(200, { ok: true }) : bad(404, 'no-such-row')
    return bad(404, 'not-found')
  }

  if (parts[0] === 'count' && request.method === 'POST' && parts.length === 2) {
    if (isKind(parts[1])) store.count(day, parts[1])
    else if (parts[1] === 'session') {
      const s = whole(url.searchParams.get('s')),
        was = whole(url.searchParams.get('was'))
      if (s === undefined || (url.searchParams.has('was') && was === undefined))
        return bad(400, 'bad-request')
      store.session(day, Math.min(s, MAX_SECONDS), was === undefined ? undefined : Math.min(was, MAX_SECONDS))
    } else return bad(404, 'not-found')
    return out(204)
  }

  if (parts[0] !== 'board') return bad(404, 'not-found')

  if (request.method === 'GET' && parts.length === 1) {
    const player = url.searchParams.get('player')
    return out(200, {
      ok: true,
      day,
      route: routeOn(day).id,
      ...store.board(day, isPlayer(player) ? player : undefined),
    })
  }
  if (request.method === 'GET' && parts[1] === 'run' && parts.length === 3) {
    const r = isRunId(parts[2]) ? store.run(parts[2], day) : undefined
    return r ? out(200, { ok: true, ...r, route: routeOn(r.day).id }) : bad(404, 'no-such-run')
  }
  if (request.method === 'POST' && parts[1] === 'submit' && parts.length === 2) {
    if (Number(request.headers.get('Content-Length')) > BODY_MAX) return bad(413, 'too-large')
    const text = await request.text()
    if (text.length > BODY_MAX) return bad(413, 'too-large')
    let b: Record<string, unknown>
    try {
      b = JSON.parse(text)
    } catch {
      return bad(400, 'bad-request')
    }
    if (!b || typeof b !== 'object' || !isPlayer(b.player)) return bad(400, 'bad-request')
    const name = cleanName(b.name)
    if (!name || !isCar(b.car) || typeof b.path !== 'string') return bad(400, 'bad-request')
    if (b.path.length > PATH_MAX) return bad(413, 'too-large')
    const runDay = dayOf(b.route, now)
    if (!runDay) return bad(422, 'wrong-route', { today: routeOn(day).id })
    const wait = limiter.take(b.player, now)
    if (wait) {
      const retry = Math.ceil(wait / 1000)
      return out(
        429,
        { ok: false, error: 'rate-limited', retryAfter: retry },
        { 'Retry-After': String(retry) },
      )
    }
    const verdict = checkRun(
      routes.find((r) => r.id === b.route)!,
      b.car,
      b.ms,
      b.path,
    )
    if (!verdict.ok) return bad(422, 'rejected', { fail: verdict.fail })
    return out(200, {
      ok: true,
      ...store.submit(runDay, { player: b.player, name, car: b.car, ms: b.ms as number, path: b.path }, now),
    })
  }
  return bad(404, 'not-found')
}

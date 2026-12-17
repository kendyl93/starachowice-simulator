// Kurs dnia, what the game keeps between visits and how it hands a finished run to the server. Pure:
// storage and the network come in as arguments, so the retry rules are tested without either.
//
//  - One record in localStorage, next to the save and under a key that includes the deploy base:
//    the random player id, the name, the best time of the day on this device, a run waiting to be
//    sent, and whether Piotr's first-visit hint was shown.
//  - A run is sent only when it beats the day's best. If the send fails (no network, a 5xx) it stays in
//    the record and is tried again the next time the game opens, the same day only. A 429 keeps it and
//    says how long to wait; a rejected or wrong-route run is dropped, because sending it again cannot help.
import { isCar, type CarId } from './kurs'
import { cleanName } from './names'

export type Pending = { day: string; route: string; car: CarId; ms: number; path: string }
export type Stored = {
  player?: string // made on the first finished run
  name: string
  best?: { day: string; route: string; ms: number }
  pending?: Pending
  hinted: boolean
}

export const kursKey = (base: string = import.meta.env.BASE_URL) => `starachowice:kurs:${base}`
export const fresh = (): Stored => ({ name: '', hinted: false })

const isPlayer = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{8,40}$/.test(id)
const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)
const isMs = (ms: unknown): ms is number =>
  typeof ms === 'number' && Number.isInteger(ms) && ms > 0 && ms < 1e7

// Whatever is in storage, a usable record: bad JSON or a bad field is dropped, not trusted.
export function parseStored(raw: string | null): Stored {
  try {
    const d = JSON.parse(raw ?? 'null') as Record<string, any> | null
    if (!d || typeof d !== 'object') return fresh()
    const s = fresh()
    if (isPlayer(d.player)) s.player = d.player
    s.name = cleanName(d.name)
    s.hinted = d.hinted === true
    const b = d.best
    if (b && isDay(b.day) && typeof b.route === 'string' && isMs(b.ms))
      s.best = { day: b.day, route: b.route, ms: b.ms }
    const p = d.pending
    if (
      p &&
      isDay(p.day) &&
      typeof p.route === 'string' &&
      isCar(p.car) &&
      isMs(p.ms) &&
      typeof p.path === 'string'
    )
      s.pending = { day: p.day, route: p.route, car: p.car, ms: p.ms, path: p.path }
    return s
  } catch {
    return fresh()
  }
}

// ---- Deciding what to send ----

export type Run = { day: string; route: string; car: CarId; ms: number; path: string }

// The best time the player holds for `route` today, if any.
export const bestToday = (s: Stored, day: string, route: string) =>
  s.best && s.best.day === day && s.best.route === route ? s.best.ms : undefined

// A finished run: is it the new best of the day? Only then is it kept to be sent. The record that
// comes back is the new state; `send` is the run to hand to the server, if there is one.
export function afterRun(
  s: Stored,
  run: Run,
): { stored: Stored; send?: Pending; best: number; improved: boolean } {
  const best = bestToday(s, run.day, run.route),
    improved = best === undefined || run.ms < best
  if (!improved) return { stored: s, best: best!, improved }
  const send: Pending = { ...run }
  return {
    stored: { ...s, best: { day: run.day, route: run.route, ms: run.ms }, pending: send },
    send,
    best: run.ms,
    improved,
  }
}

// The run to retry when the game opens: only if it is from today.
export const dueOnOpen = (s: Stored, today: string) => (s.pending?.day === today ? s.pending : undefined)
// Throws away a pending run of another day (the server would answer wrong-route or file it away).
export const withoutStale = (s: Stored, today: string): Stored =>
  s.pending && s.pending.day !== today ? { ...s, pending: undefined } : s

// ---- Talking to the server ----

export type Reply = { status: number; body?: unknown }
// What the network gave back: a reply, or undefined when it never got one.
export type Post = (body: Record<string, unknown>) => Promise<Reply | undefined>

export type Outcome =
  | { kind: 'ok'; rank: number; entries: number; improved: boolean }
  | { kind: 'queued' } // no network or a server error: kept for the next visit
  | { kind: 'wait'; seconds: number } // 429: kept, to be sent after this many seconds
  | { kind: 'dropped'; why: 'wrong-route' | 'rejected' } // the server will never take it

const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback)
const field = (body: unknown, key: string): unknown =>
  body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined

export function classify(reply: Reply | undefined): Outcome {
  if (!reply) return { kind: 'queued' }
  const { status, body } = reply
  if (status === 200 && field(body, 'ok') === true)
    return {
      kind: 'ok',
      rank: num(field(body, 'rank'), 0),
      entries: num(field(body, 'entries'), 0),
      improved: field(body, 'improved') !== false,
    }
  if (status === 429)
    return { kind: 'wait', seconds: Math.min(300, Math.max(1, Math.ceil(num(field(body, 'retryAfter'), 5)))) }
  if (status === 422 && field(body, 'error') === 'wrong-route') return { kind: 'dropped', why: 'wrong-route' }
  if (status >= 400 && status < 500) return { kind: 'dropped', why: 'rejected' }
  return { kind: 'queued' }
}

// The request body for a pending run, or undefined when the record cannot make one (no player id yet
// or no name: it could never be accepted).
export function submission(s: Stored, p: Pending) {
  const name = cleanName(s.name)
  if (!s.player || !name) return undefined
  return { player: s.player, name, car: p.car, route: p.route, ms: p.ms, path: p.path }
}

// Sends the pending run. The record is returned with the pending run cleared when the server took it
// or will never take it, and with it kept when it should be tried again.
export async function flush(s: Stored, post: Post): Promise<{ stored: Stored; outcome?: Outcome }> {
  const p = s.pending
  if (!p) return { stored: s }
  const body = submission(s, p)
  if (!body) return { stored: s, outcome: { kind: 'queued' } }
  const outcome = classify(await post(body))
  if (outcome.kind === 'ok') return { stored: { ...s, pending: undefined }, outcome }
  // A dropped run was never taken, so it is not the day's best either.
  if (outcome.kind === 'dropped') {
    const best = s.best?.ms === p.ms && s.best.route === p.route ? undefined : s.best
    return { stored: { ...s, pending: undefined, best }, outcome }
  }
  return { stored: s, outcome }
}

// ---- The board ----

export type Row = { rank: number; id: string; name: string; car: CarId; ms: number }
export type Board = { day: string; route: string; top: Row[]; me?: Row; entries: number; yesterday?: Row }

function row(r: unknown): Row | undefined {
  const x = r as Record<string, unknown> | null
  if (!x || typeof x !== 'object') return undefined
  if (!isMs(x.ms) || typeof x.id !== 'string' || typeof x.name !== 'string' || !isCar(x.car)) return undefined
  if (typeof x.rank !== 'number' || !Number.isInteger(x.rank) || x.rank < 1) return undefined
  // Names come from strangers: clean them again here, so nothing the server sends is shown raw.
  return { rank: x.rank, id: x.id, name: cleanName(x.name) || '?', car: x.car, ms: x.ms }
}

// What GET /board sent, or undefined when it is not a well-formed board.
export function parseBoard(json: unknown): Board | undefined {
  const b = json as Record<string, unknown> | null
  if (!b || typeof b !== 'object' || b.ok !== true || !isDay(b.day) || typeof b.route !== 'string')
    return undefined
  if (!Array.isArray(b.top)) return undefined
  const top = b.top.map(row)
  if (top.some((r) => !r)) return undefined
  return {
    day: b.day,
    route: b.route,
    top: top as Row[],
    me: row(b.me),
    entries: typeof b.entries === 'number' && Number.isFinite(b.entries) ? b.entries : top.length,
    yesterday: row(b.yesterday),
  }
}

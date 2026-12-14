import * as T from 'three'
import { people } from './actors'
import { KNOCK } from './car'
import { distance, type Point } from './geo'
import type { multiplayer } from './multiplayer'
import { annoyed, exchanges, type Body, type HomeRow, type pedestrians, type WalkerRow } from './pedestrians'
import { chat, scooterChat, type Speaker, type speech } from './speech'
import { KIND_COUNT, type CarRow, type Pose, type traffic } from './traffic'

// The shared town. In multiplayer one window, the world keeper (picked in multiplayer.ts), runs
// pedestrians, traffic and their small talk around every player and sends a snapshot of them
// 10 times a second. The other windows stop running their own and draw the snapshots a fraction
// of a second late, sliding everyone from one snapshot to the next. What one window starts, the
// others are told about:
//   town  { id, t, w: WalkerRow[], h: HomeRow[], c: CarRow[] }   keeper only, `t` in its seconds
//   say   { id, who, text }   a line: who is 'w' + walker id or 'r' + resident index
//   knock { id, x, z, yaw, speed, hit }   a car that is not the keeper's touched people in `hit`
// The keeper stays the keeper until it leaves or hides its tab; then the next one carries on from
// the last snapshot. Two windows that both keep the world for a moment settle it by rank: the
// host first, then the lower id.
const SEND_EVERY = 0.1,
  DELAY = 0.15, // s behind the newest snapshot, so there is nearly always a next one to move to
  KEEP = 8,
  STALE = 1, // s without a snapshot from the keeper before another sender is believed
  RESEND = 1, // s before the same person is reported hit again
  MAX_ROWS = 80,
  MAX_ID = 5000 // walkers are dressed by id: a bound on how many looks a stranger can make us build

type Snap = { t: number; w: Map<number, WalkerRow>; h: Map<number, HomeRow>; c: Map<number, CarRow> }
type Online = ReturnType<typeof multiplayer>
// This window's player and what they brought: the scooter where it stands, the car being driven
// and the ones left in the street.
export type Me = Body & { mode: 'walk' | 'scooter' | 'car'; scooter: Point; cars: Pose[] }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const lerp = T.MathUtils.lerp
const known = new Set([
  ...exchanges.flat(),
  ...annoyed,
  ...chat,
  ...scooterChat,
  ...people.flatMap((r) => [...r.lines, ...(r.shouts ?? [])]),
])
const numbers = (row: unknown, min: number, max: number) =>
  Array.isArray(row) &&
  row.length >= min &&
  row.length <= max &&
  row.every((n) => typeof n === 'number' && Number.isFinite(n))
const rows = <R>(list: unknown, min: number, max: number) =>
  (Array.isArray(list) ? list.slice(0, MAX_ROWS) : []).filter((r) => numbers(r, min, max)) as R[]

export function town(
  online: Online,
  life: ReturnType<typeof pedestrians>,
  cars: ReturnType<typeof traffic>,
  chatter: ReturnType<typeof speech>,
) {
  const buffer: Snap[] = []
  const reported = new Map<string, number>()
  let sent = 0,
    keeper: string | undefined,
    source = '',
    heard = -Infinity,
    joined = 0,
    offset = 0,
    here: Point = [0, 0]
  const clock = () => performance.now() / 1000
  const keeping = () => !online.active() || keeper === online.id()
  const rank = (id: string) => (id === online.hostId() ? '' : id)
  // A hidden tab draws no frames, so it gives the world up and follows whoever takes it.
  document.addEventListener('visibilitychange', () => document.hidden && keeping() && (keeper = undefined))

  // Lines said here reach everyone; lines from elsewhere are shown, never passed on again.
  chatter.onSay((who, text) => {
    const ref = life.ref(who)
    if (ref && online.active()) online.send({ type: 'say', who: ref, text })
  })
  function hear(who: Speaker, text: string) {
    const d = distance(who.pos, here)
    void chatter.say(who, text, 0.9 * T.MathUtils.clamp(1.2 - d / 25, 0.35, 1), true)
  }

  online.onMessage((m, from) => {
    if (m.type === 'town') receive(m, from)
    else if (m.type === 'say') {
      const who = typeof m.who === 'string' ? life.speaker(m.who) : undefined
      if (who && typeof m.text === 'string' && known.has(m.text)) hear(who, m.text)
    } else if (m.type === 'knock' && keeping()) {
      const [x, z, yaw, speed] = [m.x, m.z, m.yaw, m.speed]
      if (!numbers([x, z, yaw, speed], 4, 4) || !Array.isArray(m.hit)) return
      const hit = new Set(m.hit.slice(0, 20).filter((r): r is string => typeof r === 'string'))
      life.knock({ x, z, yaw, speed } as Pose, hit)
    }
  })

  function receive(m: Record<string, unknown>, from: string) {
    const t = Number(m.t)
    if (!Number.isFinite(t)) return
    const now = clock()
    if (from !== keeper) {
      if (keeping() ? rank(from) >= rank(online.id()!) : keeper && now - heard < STALE) return
      keeper = from
    }
    if (from !== source || Math.abs(now - t - offset) > 1) {
      offset = now - t
      buffer.length = 0
    } else offset = Math.min(offset + 0.002, now - t)
    source = from
    heard = now
    if (buffer.length && t <= buffer.at(-1)!.t) return
    const w = rows<WalkerRow>(m.w, 6, 8).filter((r) => Number.isInteger(r[0]) && r[0] >= 0 && r[0] < MAX_ID)
    const h = rows<HomeRow>(m.h, 5, 7).filter((r) => r[0] >= 1 && r[0] < people.length)
    const c = rows<CarRow>(m.c, 7, 7).filter((r) => Number.isInteger(r[5]) && r[5] >= 0 && r[5] < KIND_COUNT)
    buffer.push({
      t,
      w: new Map(w.map((r) => [r[0], r])),
      h: new Map(h.map((r) => [r[0], r])),
      c: new Map(c.map((r) => [r[0], r])),
    })
    if (buffer.length > KEEP) buffer.shift()
  }

  // Where everyone is right now in the keeper's world: between the two snapshots around the
  // moment being drawn. Someone who jumped more than a few metres was replaced, not moved.
  function now(dt: number) {
    if (!buffer.length) return
    const at = clock() - offset - DELAY
    let i = 0
    while (i + 1 < buffer.length && buffer[i + 1].t <= at) i++
    const a = buffer[i],
      b = buffer[Math.min(i + 1, buffer.length - 1)]
    const f = a === b ? 0 : T.MathUtils.clamp((at - a.t) / (b.t - a.t), 0, 1)
    // Rows are [id, x, z, …]; `angle` is the yaw's index, `rest` the other numbers that slide.
    const mix = <R>(old: Map<number, R>, next: Map<number, R>, angle: number, rest: number[]) =>
      [...next.values()].map((row) => {
        const q = row as number[],
          p = old.get(q[0]) as number[] | undefined
        if (!p || Math.hypot(p[1] - q[1], p[2] - q[2]) > 5) return row
        const r = [...q]
        for (const k of [1, 2, ...rest])
          if (p[k] !== undefined && q[k] !== undefined) r[k] = lerp(p[k], q[k], f)
        r[angle] = p[angle] + wrap(q[angle] - p[angle]) * f
        return r as R
      })
    life.follow(mix(a.w, b.w, 3, [4, 6, 7]), mix(a.h, b.h, 3, [4, 5, 6]))
    cars.follow(mix(a.c, b.c, 3, [4]), dt)
  }

  return {
    // Before pedestrians and traffic move, every frame (also while a keeper is paused). Says who
    // to keep the town around and whether this window runs it.
    update(dt: number, me: Me) {
      here = me.pos
      if (!online.active()) joined = 0
      else if (!joined) joined = clock()
      // A newcomer listens for a moment before keeping the world itself, so the town that is
      // already running wins over its own.
      const next = online.keeperId(keeper),
        self = online.id()
      const early = next === self && keeper !== self && online.hostId() !== self && clock() - joined < STALE
      keeper = early ? undefined : next
      const keep = keeping()
      if (keep && online.active() && clock() - sent >= SEND_EVERY) {
        sent = clock()
        const { w, h } = life.snapshot()
        online.send({ type: 'town', t: Math.round(sent * 1000) / 1000, w, h, c: cars.snapshot() })
      }
      if (!keep) now(dt)
      else buffer.length = 0
      const others = online.bodies()
      const bodies: Body[] = [me, ...others]
      const obstacles: [Point, number][] = [
        [me.pos, 0.45],
        [me.scooter, 0.7],
        ...others
          .filter((o) => o.mode !== 'car')
          .map((o): [Point, number] => [o.pos, o.mode === 'scooter' ? 0.7 : 0.45]),
      ]
      const theirs = others
        .filter((o) => o.mode === 'car')
        .map((o): Pose => ({ x: o.pos[0], z: o.pos[1], yaw: o.yaw, speed: o.speed }))
      return { keep, bodies, centres: bodies.map((b) => b.pos), obstacles, cars: [...me.cars, ...theirs] }
    },
    // This window's car touched people. The keeper moves them at once; elsewhere the keeper is
    // told who, and they fly in its next snapshots. Returns how many flew, for the thud.
    knock(c: Pose) {
      if (keeping()) return life.knock(c)
      const t = clock(),
        hit = life.hits(c).filter((r) => t - (reported.get(r) ?? -Infinity) > RESEND)
      if (!hit.length) return 0
      for (const r of hit) reported.set(r, t)
      for (const [r, at] of reported) if (t - at > RESEND) reported.delete(r)
      online.send({ type: 'knock', x: c.x, z: c.z, yaw: c.yaw, speed: c.speed, hit })
      return Math.abs(c.speed) > KNOCK ? hit.length : 0
    },
    // A line said outside the speech bubbles (the F dialog), for the other players to see.
    said(who: Speaker, text: string) {
      const ref = life.ref(who)
      if (ref && online.active()) online.send({ type: 'say', who: ref, text })
    },
  }
}

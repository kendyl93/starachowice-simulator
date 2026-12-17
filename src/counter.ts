import { isDay } from './kurs'
import type { Kind } from './counts'
import { RELAY_HTTP } from './relayUrl'

// The anonymous counter, the game's half. It tells the relay four things and never sends an id:
//   new      once per device, ever, on the first load           -> players
//   return   once per device, ever, on the first later-day load -> return rate
//   visit    once per device per day                            -> players per day
//   session  seconds of play, when the page is hidden or closed -> median session
// The device remembers three small flags in localStorage (first day seen, whether its return was
// reported, last day seen) and nothing else. Clearing browser data or a private tab is a new player.

export type Flags = { first?: string; returned?: boolean; last?: string }
export const flagsKey = (base: string = import.meta.env.BASE_URL) => `starachowice:counter:${base}`

// Whatever is in storage, a usable set of flags.
export function parseFlags(raw: string | null): Flags {
  try {
    const f = JSON.parse(raw ?? 'null') as Record<string, unknown> | null
    if (!f || typeof f !== 'object') return {}
    return {
      ...(isDay(f.first) ? { first: f.first } : {}),
      ...(f.returned === true ? { returned: true } : {}),
      ...(isDay(f.last) ? { last: f.last } : {}),
    }
  } catch {
    return {}
  }
}

// Which pings a load on `today` (the device's own date) sends, and the flags to keep. A brand-new
// device also counts as a visit on its first day.
export function visitPings(flags: Flags, today: string): { pings: Kind[]; flags: Flags } {
  if (!flags.first) return { pings: ['new', 'visit'], flags: { first: today, last: today } }
  const pings: Kind[] = []
  if (flags.last !== today) pings.push('visit')
  const next: Flags = { ...flags, last: today }
  if (!flags.returned && today > flags.first) {
    pings.push('return')
    next.returned = true
  }
  return { pings, flags: next }
}

// ---- Sessions ----
// A session is the time the page is visible. Rules (settled in stage 1b, PR 1):
//  - Hidden time is not counted: the clock runs only while the page is visible.
//  - A gap longer than GAP_MS hidden ends the session; the next time the page shows starts a new one.
//    A shorter gap (a message from Messenger, a call, a quick look at another app) does not split it.
//  - A phone may never run code again once the page is hidden, so a report is sent at every hide, not
//    only at the end. When the player returns inside the grace period and later hides again, the new
//    report carries the earlier length as `was`, and the server moves the session from the old bucket
//    to the new one instead of counting it twice.
//  - Under MIN_SECONDS of play is not a session. Between two clock reads at most CAP_MS counts, so a
//    laptop that slept with the tab visible does not log hours.
export const GAP_MS = 5 * 60_000,
  MIN_SECONDS = 3,
  CAP_MS = 15_000,
  TICK_MS = 5000
export type Report = { s: number; was?: number }

export class Session {
  private active = 0
  private sent = 0
  private last: number
  private hiddenAt: number | undefined
  constructor(now: number, visible = true) {
    this.last = now
    if (!visible) this.hiddenAt = now
  }
  tick(now: number) {
    if (this.hiddenAt === undefined) this.active += Math.min(Math.max(0, now - this.last), CAP_MS)
    this.last = now
  }
  // The page went away. Returns the report to send, if there is one.
  hide(now: number): Report | undefined {
    if (this.hiddenAt !== undefined) return
    this.tick(now)
    this.hiddenAt = now
    const s = Math.round(this.active / 1000)
    if (s < MIN_SECONDS || s === this.sent) return
    const report: Report = this.sent ? { s, was: this.sent } : { s }
    this.sent = s
    return report
  }
  show(now: number) {
    if (this.hiddenAt === undefined) return
    if (now - this.hiddenAt > GAP_MS) this.active = this.sent = 0
    this.hiddenAt = undefined
    this.last = now
  }
}

// ---- In the page ----
const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const ping = (path: string) => {
  const url = `${RELAY_HTTP}/count/${path}`
  try {
    if (navigator.sendBeacon?.(url)) return
    void fetch(url, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // The counter never gets in the game's way.
  }
}

export function startCounter() {
  // A dev server would otherwise count itself on the live relay.
  if (import.meta.env.DEV && !import.meta.env.VITE_RELAY_URL) return
  // Without storage a device cannot be told apart from a new one, so it sends no visit pings.
  try {
    const store = window.localStorage,
      { pings, flags } = visitPings(parseFlags(store.getItem(flagsKey())), localDay())
    store.setItem(flagsKey(), JSON.stringify(flags))
    pings.forEach(ping)
  } catch {
    // Storage is blocked.
  }
  const session = new Session(Date.now(), document.visibilityState === 'visible')
  const send = (r?: Report) => r && ping(`session?s=${r.s}${r.was ? `&was=${r.was}` : ''}`)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') session.show(Date.now())
    else send(session.hide(Date.now()))
  })
  window.addEventListener('pagehide', () => send(session.hide(Date.now())))
  setInterval(() => session.tick(Date.now()), TICK_MS)
}

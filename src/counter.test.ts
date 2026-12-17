import { describe, expect, it } from 'vitest'
import { CAP_MS, flagsKey, GAP_MS, MIN_SECONDS, parseFlags, Session, visitPings, type Flags } from './counter'

describe('counter flags', () => {
  it('keeps one set of flags per deploy base', () => {
    expect(flagsKey('/a/')).not.toBe(flagsKey('/a/v3/'))
  })
  it('starts empty from anything that is not flags', () => {
    for (const raw of [null, '', '{', 'null', '5', '"x"', '[]', '{"first":"yesterday","last":3}'])
      expect(parseFlags(raw)).toEqual({})
  })
  it('reads good flags and drops bad fields', () => {
    expect(parseFlags('{"first":"2026-12-18","returned":true,"last":"2026-12-20","extra":1}')).toEqual({
      first: '2026-12-18',
      returned: true,
      last: '2026-12-20',
    })
    expect(parseFlags('{"first":"2026-12-18","returned":"yes","last":5}')).toEqual({ first: '2026-12-18' })
  })
})

describe('visit pings', () => {
  const load = (flags: Flags, day: string) => visitPings(flags, day)
  it('counts a new device once, and as that day’s visit', () => {
    const first = load({}, '2026-12-18')
    expect(first.pings).toEqual(['new', 'visit'])
    expect(first.flags).toEqual({ first: '2026-12-18', last: '2026-12-18' })
    // Opening the game again the same day sends nothing.
    expect(load(first.flags, '2026-12-18').pings).toEqual([])
  })
  it('counts the return the first time a later day comes, and never again', () => {
    let { flags } = load({}, '2026-12-18')
    const next = load(flags, '2026-12-19')
    expect(next.pings).toEqual(['visit', 'return'])
    flags = next.flags
    expect(flags.returned).toBe(true)
    expect(load(flags, '2026-12-19').pings).toEqual([])
    expect(load(flags, '2026-12-20').pings).toEqual(['visit'])
    expect(load(flags, '2027-01-30').pings).toEqual(['visit'])
  })
  it('counts one visit a day however many times the page opens', () => {
    let flags = load({}, '2026-12-18').flags
    const sent: string[] = []
    for (const day of ['2026-12-18', '2026-12-18', '2026-12-19', '2026-12-19', '2026-12-19', '2026-12-21']) {
      const r = load(flags, day)
      sent.push(...r.pings)
      flags = r.flags
    }
    expect(sent.filter((p) => p === 'visit')).toHaveLength(2)
    expect(sent.filter((p) => p === 'return')).toHaveLength(1)
    expect(sent.filter((p) => p === 'new')).toHaveLength(0)
  })
  it('does not count a return when the date went backwards (a clock change)', () => {
    const r = load({ first: '2026-12-18', last: '2026-12-18' }, '2026-12-17')
    expect(r.pings).toEqual(['visit'])
    expect(r.flags.returned).toBeUndefined()
  })
  it('carries nothing but the three flags', () => {
    expect(Object.keys(load({}, '2026-12-18').flags).sort()).toEqual(['first', 'last'])
    const full = load({ first: '2026-12-18' }, '2026-12-19').flags
    expect(Object.keys(full).sort()).toEqual(['first', 'last', 'returned'])
  })
})

const S = 1000
describe('session', () => {
  // Plays `play` seconds with the clock read every 5 s, as the page's interval does.
  const play = (s: Session, from: number, seconds: number) => {
    let t = from
    for (; t < from + seconds * S; t += 5 * S) s.tick(t + 5 * S)
    return from + seconds * S
  }
  it('reports the visible time when the page is hidden', () => {
    const s = new Session(0)
    const t = play(s, 0, 120)
    expect(s.hide(t)).toEqual({ s: 120 })
  })
  it('does not count hidden time', () => {
    const s = new Session(0)
    let t = play(s, 0, 60)
    expect(s.hide(t)).toEqual({ s: 60 })
    t += 2 * 60 * S
    s.show(t)
    t = play(s, t, 30)
    // 60 + 30 visible; the two hidden minutes are not in it.
    expect(s.hide(t)).toEqual({ s: 90, was: 60 })
  })
  it('a short switch to another app does not split a session: the report is corrected, not doubled', () => {
    const s = new Session(0)
    let t = play(s, 0, 100)
    const first = s.hide(t)
    t += 20 * S // a look at Messenger
    s.show(t)
    t = play(s, t, 100)
    const second = s.hide(t)
    expect(first).toEqual({ s: 100 })
    // The server removes the first 100 s from its bucket and adds 200 s: one session, not two.
    expect(second).toEqual({ s: 200, was: 100 })
  })
  it('a long absence ends the session, and the next one starts from zero', () => {
    const s = new Session(0)
    let t = play(s, 0, 100)
    expect(s.hide(t)).toEqual({ s: 100 })
    t += GAP_MS + S
    s.show(t)
    t = play(s, t, 50)
    expect(s.hide(t)).toEqual({ s: 50 }) // no `was`: the first session stands
  })
  it('the grace period is the boundary: exactly GAP_MS away still joins the session', () => {
    const s = new Session(0)
    let t = play(s, 0, 100)
    s.hide(t)
    t += GAP_MS
    s.show(t)
    t = play(s, t, 20)
    expect(s.hide(t)).toEqual({ s: 120, was: 100 })
  })
  it('sends nothing for less than a few seconds of play', () => {
    const s = new Session(0)
    expect(s.hide((MIN_SECONDS - 1) * S)).toBeUndefined()
    const t = new Session(0)
    t.tick(5 * S)
    expect(t.hide(5 * S)).toEqual({ s: 5 })
  })
  it('hiding twice (visibilitychange then pagehide) reports once', () => {
    const s = new Session(0)
    const t = play(s, 0, 60)
    expect(s.hide(t)).toEqual({ s: 60 })
    expect(s.hide(t + 10)).toBeUndefined()
  })
  it('does not resend when nothing was played in between', () => {
    const s = new Session(0)
    let t = play(s, 0, 60)
    s.hide(t)
    t += 5 * S
    s.show(t)
    expect(s.hide(t)).toBeUndefined()
  })
  it('does not count a sleep with the tab visible as play', () => {
    const s = new Session(0)
    s.tick(5 * S)
    s.tick(5 * S + 3 * 3600 * S) // the laptop slept three hours, then the clock was read
    expect(s.hide(5 * S + 3 * 3600 * S)).toEqual({ s: Math.round((5 * S + CAP_MS) / S) })
  })
  it('starts counting at the first moment visible when the page loads in the background', () => {
    const s = new Session(0, false)
    s.tick(60 * S) // nothing while hidden
    s.show(10 * 60 * S) // opened ten minutes later: a fresh session
    const t = play(s, 10 * 60 * S, 40)
    expect(s.hide(t)).toEqual({ s: 40 })
  })
})

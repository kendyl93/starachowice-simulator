import { describe, expect, it } from 'vitest'
import { encodePath, SAMPLE_MS, type Sample } from './kurs'
import { chooseGhost, ghostLabel, HOLD_MS, margin, motion, parseRun, poseAt } from './ghost'
import type { Board, Row } from './kursSubmit'

const row = (rank: number, id: string, ms: number): Row => ({ rank, id, name: `P${rank}`, car: 'sedan', ms })
const top = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => row(i + 1, `r${i + 1}`, 60_000 + i * 1000))
const board = (extra: Partial<Board> = {}): Board => ({
  day: '2026-12-17',
  route: 'galaktyka',
  top: top(10),
  entries: 40,
  ...extra,
})

// A straight drive east at 10 m/s: samples every 250 ms, then one at the finish instant `ms`.
function straight(ms: number) {
  const out: Sample[] = []
  for (let t = 0; t < ms; t += SAMPLE_MS) out.push({ x: 100 + t / 100, z: 50, h: Math.PI / 2 })
  out.push({ x: 100 + ms / 100, z: 50, h: Math.PI / 2 })
  return out
}

describe('poseAt', () => {
  const ms = 1100,
    s = straight(ms) // samples at 0, 250, 500, 750, 1000 and 1100
  it('is the first sample before the start and the last after the finish', () => {
    expect(poseAt(s, ms, -50)).toBe(s[0])
    expect(poseAt(s, ms, 0)).toBe(s[0])
    expect(poseAt(s, ms, ms)).toBe(s[s.length - 1])
    expect(poseAt(s, ms, ms + 9000)).toBe(s[s.length - 1])
  })
  it('lands on a sample at its own moment', () => {
    expect(poseAt(s, ms, 500).x).toBeCloseTo(105)
    expect(poseAt(s, ms, 750).x).toBeCloseTo(107.5)
  })
  it('interpolates between the 4 Hz samples', () => {
    expect(poseAt(s, ms, 125).x).toBeCloseTo(101.25)
    expect(poseAt(s, ms, 600).x).toBeCloseTo(106)
    expect(poseAt(s, ms, 600).z).toBe(50)
  })
  it('crosses the short last gap in its own length', () => {
    expect(poseAt(s, ms, 1050).x).toBeCloseTo(110.5)
    expect(poseAt(s, ms, 1099).x).toBeCloseTo(110.99)
  })
  it('turns the short way round at the wrap of the heading', () => {
    const turn: Sample[] = [
      { x: 0, z: 0, h: 6.2 },
      { x: 1, z: 0, h: 0.2 },
    ]
    const h = poseAt(turn, 200, 100).h
    expect(Math.cos(h)).toBeGreaterThan(0.99)
    expect(Math.abs(Math.sin(h))).toBeLessThan(0.1)
  })
  it('works for a path of one gap', () => {
    const two: Sample[] = [
      { x: 0, z: 0, h: 0 },
      { x: 10, z: 0, h: 0 },
    ]
    expect(poseAt(two, 200, 100).x).toBeCloseTo(5)
  })
})

describe('motion', () => {
  const ms = 2000,
    s = straight(ms)
  it('reads speed and turn from the path, for the wheels', () => {
    const m = motion(s, ms, 1000)
    expect(m.speed).toBeCloseTo(10)
    expect(m.turn).toBeCloseTo(0)
    expect(m.done).toBe(false)
  })
  it('stands still before the start and is done a moment after the finish', () => {
    expect(motion(s, ms, 0).speed).toBeLessThan(6)
    expect(motion(s, ms, ms + HOLD_MS).done).toBe(false)
    expect(motion(s, ms, ms + HOLD_MS + 1).done).toBe(true)
    expect(motion(s, ms, ms + 1000).speed).toBe(0)
  })
  it('reads backing up as negative speed', () => {
    const back: Sample[] = [
      { x: 0, z: 0, h: 0 },
      { x: 0, z: -2.5, h: 0 },
      { x: 0, z: -5, h: 0 },
    ]
    expect(motion(back, 500, 250).speed).toBeLessThan(0)
  })
})

describe('parseRun', () => {
  const ms = 1100,
    ok = () => ({
      ok: true,
      id: 'abc123def456',
      day: '2026-12-17',
      route: 'galaktyka',
      name: 'Kasia',
      car: 'sports',
      ms,
      path: encodePath(straight(ms)),
    })
  it('takes what the server sends', () => {
    const r = parseRun(ok())!
    expect(r.id).toBe('abc123def456')
    expect(r.car).toBe('sports')
    expect(r.samples).toHaveLength(6)
  })
  it('cleans the name and refuses what is not a run', () => {
    expect(parseRun({ ...ok(), name: '  Ka\u0000sia  ' })!.name).toBe('Ka sia')
    expect(parseRun({ ...ok(), name: '' })!.name).toBe('?')
    for (const bad of [
      null,
      'x',
      { ...ok(), ok: false },
      { ...ok(), car: 'tank' },
      { ...ok(), day: 'yesterday' },
      { ...ok(), ms: 0 },
      { ...ok(), ms: 1.5 },
      { ...ok(), ms: 5000 },
      { ...ok(), ms: 750 },
      { ...ok(), path: 'not a path' },
      { ...ok(), path: undefined },
      { ...ok(), route: 7 },
    ])
      expect(parseRun(bad)).toBeUndefined()
  })
})

describe('chooseGhost', () => {
  it('races the player just above the player', () => {
    const b = board({ me: row(4, 'me', 63_500) })
    expect(chooseGhost(b)).toEqual({ row: b.top[2], own: false })
  })
  it('races the own previous best at #1', () => {
    const me = row(1, 'me', 59_000)
    expect(chooseGhost(board({ top: [me, ...top(9).slice(0, 9)], me }))).toEqual({ row: me, own: true })
  })
  it('races #10 when the player is below the board, the nearest it shows', () => {
    const b = board({ me: row(27, 'me', 99_000) })
    expect(chooseGhost(b)).toEqual({ row: b.top[9], own: false })
    expect(chooseGhost(board({ me: row(11, 'me', 71_000) }))!.row.id).toBe('r10')
  })
  it('does not race the own row when the board shows only it', () => {
    const me = row(2, 'me', 61_000)
    expect(chooseGhost(board({ top: [me], me }))).toBeUndefined()
  })
  it('has no ghost without a time, or without a board', () => {
    expect(chooseGhost(board())).toBeUndefined()
    expect(chooseGhost(board(), undefined)).toBeUndefined()
    expect(chooseGhost(undefined, 60_000)).toBeUndefined()
    expect(chooseGhost(board({ top: [], entries: 0 }), 60_000)).toBeUndefined()
  })
  it('uses the time on this device when the board has no row of the player yet', () => {
    expect(chooseGhost(board(), 62_500)!.row.id).toBe('r3')
    expect(chooseGhost(board(), 62_000)!.row.id).toBe('r2')
    expect(chooseGhost(board(), 59_000)).toBeUndefined()
  })
})

describe('margin', () => {
  it('says how much the player won by', () => {
    expect(margin(70_000, 72_300)).toEqual({ won: true, text: 'Wygrałeś o 2,3 s' })
    expect(margin(60_000, 72_449)).toEqual({ won: true, text: 'Wygrałeś o 12,4 s' })
  })
  it('says how much was missing', () => {
    expect(margin(72_800, 72_000)).toEqual({ won: false, text: 'Brakło 0,8 s' })
    expect(margin(100_000, 40_000)).toEqual({ won: false, text: 'Brakło 60,0 s' })
  })
  it('never shows a zero margin, and calls equal times a draw', () => {
    expect(margin(70_000, 70_010).text).toBe('Wygrałeś o 0,1 s')
    expect(margin(70_010, 70_000).text).toBe('Brakło 0,1 s')
    expect(margin(70_000, 70_000)).toEqual({ won: undefined, text: 'Remis!' })
  })
})

describe('ghostLabel', () => {
  it('names the rival, or says it is the own best', () => {
    expect(ghostLabel('Kasia', false, '1:12,4')).toBe('Duch: Kasia • 1:12,4')
    expect(ghostLabel('Kasia', true, '1:12,4')).toBe('Duch: twój rekord dnia • 1:12,4')
  })
})

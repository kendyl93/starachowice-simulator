import { describe, expect, it } from 'vitest'
import { boardView, carName, formatTime, offerView, resultView, routeName } from './kursBoard'
import { routes } from './kurs'
import type { Board, Row } from './kursSubmit'

const row = (rank: number, id: string, name: string, ms: number, car: Row['car'] = 'sedan'): Row => ({
  rank,
  id,
  name,
  car,
  ms,
})
const board = (extra: Partial<Board> = {}): Board => ({
  day: '2026-12-17',
  route: 'galaktyka',
  top: [
    row(1, 'a', 'Kasia', 61_230, 'sports'),
    row(2, 'b', 'Tomek', 62_000),
    row(3, 'c', 'Ola', 63_999, 'suv'),
  ],
  entries: 3,
  ...extra,
})

describe('formatTime', () => {
  it('writes minutes, seconds and hundredths, cut like a stopwatch', () => {
    expect(formatTime(0)).toBe('0:00,00')
    expect(formatTime(9)).toBe('0:00,00')
    expect(formatTime(10)).toBe('0:00,01')
    expect(formatTime(61_239)).toBe('1:01,23')
    expect(formatTime(72_410)).toBe('1:12,41')
    expect(formatTime(599_999)).toBe('9:59,99')
    expect(formatTime(-5)).toBe('0:00,00')
  })
})

describe('names', () => {
  it('names every route and every car', () => {
    for (const r of routes) expect(routeName(r.id)).toBe(r.name)
    expect(routeName('nope')).toBe('nope')
    expect(carName('sports')).toBe('Sportowy')
  })
})

describe('the board', () => {
  it("lists today's top with the player's own row marked", () => {
    const v = boardView(board({ me: row(2, 'b', 'Tomek', 62_000) }))
    expect(v.rows.map((r) => [r.rank, r.name, r.car, r.time, r.own])).toEqual([
      [1, 'Kasia', 'Sportowy', '1:01,23', false],
      [2, 'Tomek', 'Sedan', '1:02,00', true],
      [3, 'Ola', 'SUV', '1:03,99', false],
    ])
    expect(v.mine).toBeUndefined() // already in the list
    expect(v.entries).toBe('3 kierowców dzisiaj')
  })
  it('shows the own row apart when it is below the top ten', () => {
    const top = Array.from({ length: 10 }, (_, i) => row(i + 1, `t${i}`, `Gracz ${i + 1}`, 60_000 + i))
    const v = boardView({ ...board({ top, entries: 40 }), me: row(27, 'me', 'Ja', 99_000) })
    expect(v.rows).toHaveLength(10)
    expect(v.rows.some((r) => r.own)).toBe(false)
    expect(v.mine).toMatchObject({ rank: 27, name: 'Ja', time: '1:39,00', own: true })
  })
  it("reads out yesterday's winner on one line", () => {
    expect(boardView(board({ yesterday: row(1, 'z', 'Ola', 59_000, 'city') })).yesterday).toBe(
      'Wczoraj wygrał: Ola • Miejski • 0:59,00',
    )
    expect(boardView(board()).yesterday).toBeUndefined()
  })
  it('says so when nobody has driven yet, and keeps names as plain text', () => {
    expect(boardView(board({ top: [], entries: 0 })).entries).toBe('Nikt jeszcze nie pojechał')
    expect(boardView(board({ top: [], entries: 1 })).entries).toBe('1 kierowca dzisiaj')
    const v = boardView(board({ top: [row(1, 'x', '<b>Hej</b>', 60_000)] }))
    expect(v.rows[0].name).toBe('<b>Hej</b>') // data, not markup: the page sets it with textContent
  })
})

describe('the result screen', () => {
  const base = { ms: 70_410, car: 'sedan' as const, best: 70_410, improved: true, online: true }
  it('celebrates a new best and gives the rank', () => {
    const v = resultView({ ...base, outcome: { kind: 'ok', rank: 4, entries: 12, improved: true } })
    expect(v).toEqual({
      time: '1:10,41',
      car: 'Sedan',
      headline: 'Nowy rekord dnia!',
      lines: ['Miejsce 4 z 12 dzisiaj'],
    })
  })
  it('says a slower run is not a record, and takes the rank from the board', () => {
    const v = resultView({
      ...base,
      ms: 75_000,
      best: 70_410,
      improved: false,
      board: board({ me: row(2, 'b', 'Ja', 70_410), entries: 7 }),
    })
    expect(v.headline).toBe('Przejazd ukończony')
    expect(v.lines).toEqual(['Miejsce 2 z 7 dzisiaj', 'Nie lepiej niż twój rekord dnia: 1:10,41'])
  })
  it('says the board is unreachable and that the run will be sent later', () => {
    const v = resultView({ ...base, outcome: { kind: 'queued' } })
    expect(v.lines).toEqual(['Tablica jest nieosiągalna. Wynik wyślę przy następnym wejściu do gry.'])
  })
  it('reports a 429 wait, a wrong route and a rejected run', () => {
    expect(resultView({ ...base, outcome: { kind: 'wait', seconds: 9 } }).lines[0]).toContain('za 9 s')
    expect(resultView({ ...base, outcome: { kind: 'dropped', why: 'wrong-route' } }).lines[0]).toContain(
      'Trasa dnia się zmieniła',
    )
    expect(resultView({ ...base, outcome: { kind: 'dropped', why: 'rejected' } }).lines[0]).toContain(
      'nie przyjął',
    )
  })
  it('does not send a run driven with the tuning panel', () => {
    expect(resultView({ ...base, tuned: true }).lines).toEqual([
      'Tryb ?tune zmienia jazdę: ten wynik nie idzie na tablicę.',
    ])
  })
  it('shows how the run went against the ghost, beside the rest', () => {
    const v = resultView({ ...base, ms: 70_000, ghost: { name: 'Kasia', ms: 72_300, own: false } })
    expect(v.vs).toEqual({ text: 'Wygrałeś o 2,3 s', won: true, who: 'Duch: Kasia • 1:12,30' })
    expect(v.headline).toBe('Nowy rekord dnia!')
    const lost = resultView({ ...base, ms: 70_800, ghost: { name: 'Ola', ms: 70_000, own: true } })
    expect(lost.vs).toEqual({ text: 'Brakło 0,8 s', won: false, who: 'Duch: twój rekord dnia • 1:10,00' })
    expect(resultView(base).vs).toBeUndefined()
  })
  it('keeps a run on another route off the board and says why', () => {
    const v = resultView({
      ...base,
      ranked: false,
      improved: false,
      outcome: undefined,
      ghost: { name: 'Kasia', ms: 80_000, own: false },
    })
    expect(v.headline).toBe('Przejazd ukończony')
    expect(v.lines).toEqual(['To nie jest dzisiejsza trasa dnia, więc ten czas nie idzie na tablicę.'])
    expect(v.vs?.text).toBe('Wygrałeś o 9,6 s')
  })
  it('works with no board at all', () => {
    expect(resultView({ ...base, online: false }).lines).toEqual([
      'Tablica jest niedostępna w tej wersji gry.',
    ])
    const slower = resultView({ ...base, ms: 80_000, improved: false })
    expect(slower.lines.at(-1)).toContain('nieosiągalna')
  })
})

describe("Piotr's offer", () => {
  it("names today's route, the player's best and yesterday's winner", () => {
    const v = offerView({
      route: 'zapora',
      best: 125_500,
      board: board({ yesterday: row(1, 'z', 'Ola', 59_000) }),
    })
    expect(v).toEqual({
      route: 'Zapora',
      best: 'Twój rekord dnia: 2:05,50',
      yesterday: 'Wczoraj wygrał: Ola • Sedan • 0:59,00',
      note: undefined,
    })
  })
  it('still offers the run when the board cannot be reached', () => {
    const v = offerView({ route: 'lubianka', reachable: false })
    expect(v.route).toBe('Lubianka')
    expect(v.best).toBeUndefined()
    expect(v.note).toContain('nieosiągalna')
  })
})

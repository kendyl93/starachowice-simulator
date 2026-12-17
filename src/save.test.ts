import { describe, expect, it } from 'vitest'
import { buy, cashFromUrl, fresh, nextGoal, parse, prices, saveKey, select, type Save } from './save'

const stored = (s: Partial<Save> & Record<string, unknown>) => JSON.stringify({ v: 1, ...s })

describe('save', () => {
  it('keeps one save per deploy base', () => {
    expect(saveKey('/starachowice-simulator/')).not.toBe(saveKey('/starachowice-simulator/v3/'))
  })
  it('starts fresh from nothing, bad JSON, the wrong shape or an old version', () => {
    for (const raw of [
      null,
      '',
      '{',
      'null',
      '42',
      '"x"',
      '[]',
      JSON.stringify({ cash: 50 }),
      '{"v":0,"cash":50}',
    ])
      expect(parse(raw)).toEqual(fresh())
  })
  it('reads a good save back', () => {
    const s: Save = {
      cash: 640,
      owned: ['sedan', 'suv'],
      selected: 'suv',
      hinted: true,
      shopHinted: true,
      pocket: ['kawa', 'bun'],
      kawa: 2,
      bun: true,
    }
    expect(parse(stored(s))).toEqual(s)
  })
  it('loads a save from before the shop, with an empty pocket and no boost running', () => {
    const old = JSON.stringify({ v: 1, cash: 250, owned: ['sedan', 'city'], selected: 'city', hinted: true })
    expect(parse(old)).toEqual({
      cash: 250,
      owned: ['sedan', 'city'],
      selected: 'city',
      hinted: true,
      shopHinted: false,
      pocket: [],
      kawa: 0,
      bun: false,
    })
  })
  it('repairs a bad pocket and boost state', () => {
    expect(parse(stored({ pocket: ['kawa', 'tank', 7, 'bun'] as never })).pocket).toEqual(['kawa', 'bun'])
    expect(parse(stored({ pocket: ['kawa', 'bun', 'kawa', 'bun', 'kawa'] as never })).pocket).toHaveLength(3)
    expect(parse(stored({ pocket: 'kawa' as never })).pocket).toEqual([])
    expect(parse(stored({ kawa: 9 })).kawa).toBe(3)
    expect(parse(stored({ kawa: -2 })).kawa).toBe(0)
    expect(parse(stored({ kawa: 'lots' as never })).kawa).toBe(0)
    expect(parse(stored({ bun: 'yes' as never })).bun).toBe(false)
  })
  it('repairs single bad fields', () => {
    expect(parse(stored({ cash: -5 })).cash).toBe(0)
    expect(parse(stored({ cash: 'lots' as never })).cash).toBe(0)
    expect(parse(stored({ cash: 12.9 })).cash).toBe(12)
    expect(parse(stored({ cash: 1e30 })).cash).toBe(1e9)
    expect(parse(stored({ owned: ['suv', 'tank', 7] as never })).owned).toEqual(['sedan', 'suv'])
    expect(parse(stored({ owned: 'suv' as never })).owned).toEqual(['sedan'])
    expect(parse(stored({ owned: ['sedan'], selected: 'sports' })).selected).toBe('sedan')
    expect(parse(stored({ owned: ['sedan'], selected: 'tank' as never })).selected).toBe('sedan')
  })
  it('always owns the sedan', () => {
    expect(parse(stored({ owned: [] })).owned).toEqual(['sedan'])
  })
  it('buys a car once, only with enough złoty', () => {
    const s = { ...fresh(), cash: 299 }
    expect(buy(s, 'city')).toBe(false)
    s.cash = 340
    expect(buy(s, 'city')).toBe(true)
    expect(s).toMatchObject({ cash: 340 - prices.city, owned: ['sedan', 'city'] })
    expect(buy(s, 'city')).toBe(false)
    expect(s.cash).toBe(40)
  })
  it('selects only a car it owns', () => {
    const s = { ...fresh(), cash: 3000 }
    expect(select(s, 'sports')).toBe(false)
    buy(s, 'sports')
    expect(select(s, 'sports')).toBe(true)
    expect(s.selected).toBe('sports')
  })
  it('names the next car it does not own yet, cheapest first', () => {
    const s = fresh()
    expect(nextGoal(s)).toBe('city')
    s.owned = ['sedan', 'suv']
    expect(nextGoal(s)).toBe('city')
    s.owned = ['sedan', 'city', 'suv', 'sports']
    expect(nextGoal(s)).toBeUndefined()
  })
  it('sets złoty from ?cash in a dev build only', () => {
    const at = (query: string) => new URL('https://example.test/v3/' + query)
    expect(cashFromUrl(at('?cash=3000'), true)).toBe(3000)
    expect(cashFromUrl(at('?cash=0'), true)).toBe(0)
    expect(cashFromUrl(at('?cash=3000'), false)).toBeUndefined()
    expect(cashFromUrl(at('?errand&cash=3000'), false)).toBeUndefined()
  })
  it('ignores a bad ?cash', () => {
    for (const q of ['', '?cash=-5', '?cash=12.5', '?cash=lots', '?cash=2000000000'])
      expect(cashFromUrl(new URL('https://example.test/' + q), true)).toBeUndefined()
  })
})

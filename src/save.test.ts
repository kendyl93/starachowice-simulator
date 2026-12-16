import { describe, expect, it } from 'vitest'
import { buy, fresh, nextGoal, parse, prices, saveKey, select, type Save } from './save'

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
    const s: Save = { cash: 640, owned: ['sedan', 'suv'], selected: 'suv', hinted: true }
    expect(parse(stored(s))).toEqual(s)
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
})

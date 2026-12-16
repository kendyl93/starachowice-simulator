import { describe, expect, it } from 'vitest'
import {
  BUN_PAR,
  boostPrices,
  buyBoost,
  effectivePar,
  finishRide,
  KAWA_RIDES,
  POCKET,
  tipFor,
  useBoost,
} from './boosts'
import { ERRAND_FARE, fare, par, STOP_SECONDS } from './fares'
import { fresh } from './save'

const rich = () => ({ ...fresh(), cash: 500 })

describe('pocket', () => {
  it('holds at most three items in total, of either kind', () => {
    const s = rich()
    expect(buyBoost(s, 'kawa')).toBe('ok')
    expect(buyBoost(s, 'bun')).toBe('ok')
    expect(buyBoost(s, 'kawa')).toBe('ok')
    expect(s.pocket).toHaveLength(POCKET)
    const cash = s.cash
    expect(buyBoost(s, 'bun')).toBe('full')
    expect(buyBoost(s, 'kawa')).toBe('full')
    expect(s.pocket).toHaveLength(POCKET)
    expect(s.cash).toBe(cash)
  })
  it('charges the price and refuses when there is not enough złoty', () => {
    const s = { ...fresh(), cash: boostPrices.kawa - 1 }
    expect(buyBoost(s, 'kawa')).toBe('poor')
    expect(s).toMatchObject({ cash: boostPrices.kawa - 1, pocket: [] })
    s.cash = boostPrices.kawa + 2
    expect(buyBoost(s, 'kawa')).toBe('ok')
    expect(s).toMatchObject({ cash: 2, pocket: ['kawa'] })
  })
  it('frees a place when an item is used', () => {
    const s = rich()
    for (const id of ['kawa', 'bun', 'bun'] as const) buyBoost(s, id)
    expect(useBoost(s, 0)).toEqual({ used: true, id: 'kawa' })
    expect(s.pocket).toEqual(['bun', 'bun'])
    expect(buyBoost(s, 'kawa')).toBe('ok')
  })
  it('uses nothing from an empty slot', () => {
    const s = rich()
    expect(useBoost(s, 0)).toEqual({ used: false, id: undefined })
    expect(useBoost(s, 5).used).toBe(false)
  })
  it('keeps a second Kawa or Drożdżówka while the first still runs', () => {
    const s = rich()
    for (const id of ['kawa', 'kawa', 'bun', 'bun'] as const) s.pocket.push(id)
    s.pocket.length = POCKET
    expect(useBoost(s, 0).used).toBe(true)
    expect(useBoost(s, 0)).toEqual({ used: false, id: 'kawa' })
    expect(s.pocket).toEqual(['kawa', 'bun'])
    expect(s.kawa).toBe(KAWA_RIDES)
    expect(useBoost(s, 1).used).toBe(true)
    expect(useBoost(s, 0).used).toBe(false)
  })
})

describe('boost effects', () => {
  const ride = { fare: 20, par: 40 }
  const tip = (s: Parameters<typeof tipFor>[0], taken: number) => tipFor(s, ride.fare, taken, ride.par)

  it('leaves tips alone without a boost', () => {
    const s = fresh()
    expect(tip(s, 20)).toBe(6)
    expect(tip(s, 39)).toBe(1)
    expect(tip(s, 40)).toBe(0)
  })
  it('doubles the tip with Kawa, and still no tip when late', () => {
    const s = { ...fresh(), kawa: KAWA_RIDES }
    expect(tip(s, 20)).toBe(12)
    expect(tip(s, 39)).toBe(2)
    expect(tip(s, 41)).toBe(0)
  })
  it('keeps Kawa for exactly three paid rides', () => {
    const s = { ...fresh(), kawa: KAWA_RIDES }
    const tips = [0, 1, 2, 3].map(() => {
      const t = tip(s, 20)
      finishRide(s)
      return t
    })
    expect(tips).toEqual([12, 12, 12, 6])
    expect(s.kawa).toBe(0)
  })
  it('gives Drożdżówka a longer timer for one ride', () => {
    const s = { ...fresh(), bun: true }
    expect(effectivePar(40, s)).toBe(40 * BUN_PAR)
    expect(tip(s, 50)).toBeGreaterThan(0)
    expect(tip(fresh(), 50)).toBe(0)
    expect(tip(s, 30)).toBeGreaterThan(tip(fresh(), 30))
    finishRide(s)
    expect(s.bun).toBe(false)
    expect(effectivePar(40, s)).toBe(40)
  })
  it('stacks Kawa and Drożdżówka', () => {
    const s = { ...fresh(), kawa: 2, bun: true }
    expect(tip(s, 30)).toBe(2 * tipFor({ kawa: 0, bun: true }, ride.fare, 30, ride.par))
  })
  it('pays back within three rides at the fares of the town', () => {
    const shorts = [216, 300],
      long = 1600,
      at = (length: number) => ({ fare: fare(length), par: par(length), taken: 0.75 * par(length) }),
      earned = (boost: Parameters<typeof tipFor>[0], length: number) => {
        const { fare: f, par: p, taken } = at(length)
        return tipFor(boost, f, taken, p) - tipFor(fresh(), f, taken, p)
      },
      mix = (boost: Parameters<typeof tipFor>[0]) =>
        0.75 * (shorts.reduce((sum, l) => sum + earned(boost, l), 0) / shorts.length) +
        0.25 * earned(boost, long)
    expect(mix({ kawa: 1, bun: false }) * KAWA_RIDES).toBeGreaterThanOrEqual(boostPrices.kawa)
    expect(mix({ kawa: 0, bun: true })).toBeGreaterThanOrEqual(boostPrices.bun)
  })
})

describe('errand fares', () => {
  it('pays half as much again as a normal ride of the same length', () => {
    for (const length of [100, 216, 1600])
      expect(fare(length, true)).toBe(Math.round((6 + length * 0.045) * ERRAND_FARE))
    expect(fare(216, true)).toBeGreaterThan(fare(216))
    expect(fare(216)).toBe(Math.round(6 + 216 * 0.045))
  })
  it('allows for the detour and the stop in the timer', () => {
    const direct = 216,
      detour = 141 + 300
    expect(par(direct)).toBeCloseTo((direct * 1.35) / 14 + 10)
    expect(par(detour, true)).toBeCloseTo((detour * 1.35) / 14 + 10 + STOP_SECONDS)
    expect(par(detour, true)).toBeGreaterThan(par(direct))
  })
})

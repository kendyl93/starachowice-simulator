import { describe, expect, it } from 'vitest'
import { BENCH, piotr, sit, taken } from './piotr'
import { distance, offset } from './geo'

describe('Piotr', () => {
  it('sits on the seat of his bench, on the −0.42 side, facing the way the seat faces', () => {
    const yaw = 1.2
    const seat = { p: [BENCH[0] + 0.3, BENCH[1] - 0.2] as [number, number], yaw }
    expect(sit([seat])).toBe(true)
    expect(piotr.at).toEqual(offset(seat.p, yaw, -0.42, 0))
    expect(piotr.yaw).toBe(yaw)
    expect(piotr.near(piotr.front())).toBe(true)
    expect(piotr.near([piotr.at[0] + 10, piotr.at[1]])).toBe(false)
  })
  it('leaves the other half of his bench to walkers, and never his own', () => {
    expect(taken(piotr.at)).toBe(true)
    expect(taken(offset(piotr.at, piotr.yaw, 0.84, 0))).toBe(false)
  })
  it('ignores a seat that is not on his bench', () => {
    const before = [...piotr.at]
    expect(sit([{ p: [BENCH[0] + 30, BENCH[1]], yaw: 0 }])).toBe(false)
    expect(piotr.at).toEqual(before)
    expect(distance(piotr.at, BENCH)).toBeLessThan(4)
  })
})

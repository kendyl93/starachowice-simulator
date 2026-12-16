import { describe, expect, it } from 'vitest'
import { canMove, distance, land, map } from './geo'
import { kamil } from './kamil'

describe('Kamil', () => {
  it('has the errand stop on Lelewela street, within sight of the shop', () => {
    expect(distance(kamil.stop, kamil.at)).toBeLessThan(20)
    expect(canMove(kamil.stop)).toBe(true)
    expect(map.roads.some((r) => r.width >= 6 && r.p.some((q) => distance(q, kamil.stop) < 60))).toBe(true)
  })
  it('opens the shop only on foot beside him', () => {
    const floor = land(kamil.at)
    expect(kamil.near(kamil.at, floor)).toBe(true)
    expect(kamil.near([kamil.at[0] + 3, kamil.at[1]], floor)).toBe(true)
    expect(kamil.near([kamil.at[0] + 9, kamil.at[1]], floor)).toBe(false)
    expect(kamil.near(kamil.stop, floor)).toBe(false)
    expect(kamil.near(kamil.at, floor + 3)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { bucketOf, MAX_BUCKET, medianSeconds, totals } from './counts'

describe('session buckets', () => {
  it('groups session seconds in 10-second buckets and lumps an hour or more together', () => {
    expect([0, 9, 10, 299, 300, 310].map(bucketOf)).toEqual([0, 0, 1, 29, 30, 31])
    expect(bucketOf(3599)).toBe(MAX_BUCKET - 1)
    expect(bucketOf(3600)).toBe(MAX_BUCKET)
    expect(bucketOf(86_400)).toBe(MAX_BUCKET)
  })
})

describe('median session', () => {
  it('is undefined with no sessions', () => {
    expect(medianSeconds([])).toBeUndefined()
    expect(medianSeconds([{ bucket: 3, n: 0 }])).toBeUndefined()
  })
  it('puts a lone session in the middle of its bucket', () => {
    expect(medianSeconds([{ bucket: 12, n: 1 }])).toBe(125)
  })
  it('finds the 5-minute line the gate cares about', () => {
    // 10 sessions at 60-69 s, 10 at 300-309 s: the median is where the two halves meet.
    expect(
      medianSeconds([
        { bucket: 6, n: 10 },
        { bucket: 30, n: 10 },
      ]),
    ).toBe(70)
    // 11 sessions at 300+ out of 21 puts the median inside the 300 bucket.
    const m = medianSeconds([
      { bucket: 6, n: 10 },
      { bucket: 30, n: 11 },
    ])!
    expect(m).toBeGreaterThanOrEqual(300)
    expect(m).toBeLessThan(310)
  })
  it('does not depend on the order of the buckets', () => {
    const h = [
      { bucket: 30, n: 5 },
      { bucket: 2, n: 3 },
      { bucket: 12, n: 7 },
    ]
    expect(medianSeconds(h)).toBe(medianSeconds([...h].reverse()))
  })
  it('interpolates inside a bucket', () => {
    // 4 sessions in one bucket: the median is the bucket's midpoint.
    expect(medianSeconds([{ bucket: 5, n: 4 }])).toBe(55)
    // 1 below and 3 in bucket 5: half is 2, one below it, so one third of the way... 1/3 into bucket 5.
    expect(
      medianSeconds([
        { bucket: 1, n: 1 },
        { bucket: 5, n: 3 },
      ]),
    ).toBeCloseTo(50 + 10 / 3, 6)
  })
})

describe('totals', () => {
  it('sums players, returns and visits, and divides for the return rate', () => {
    const t = totals(
      [
        { day: '2026-12-18', kind: 'new', n: 100 },
        { day: '2026-12-18', kind: 'visit', n: 100 },
        { day: '2026-12-19', kind: 'new', n: 50 },
        { day: '2026-12-19', kind: 'return', n: 30 },
        { day: '2026-12-19', kind: 'visit', n: 90 },
        { day: '2026-12-19', kind: 'bogus', n: 999 },
      ],
      [],
    )
    expect(t).toMatchObject({
      players: 150,
      returned: 30,
      returnRate: 0.2,
      visits: 190,
      sessions: 0,
      medianSeconds: undefined,
    })
    expect(t.days.map((d) => d.day)).toEqual(['2026-12-18', '2026-12-19'])
    expect(t.days[1]).toMatchObject({ new: 50, return: 30, visit: 90 })
  })
  it('has no return rate before the first player', () => {
    expect(totals([], []).returnRate).toBeUndefined()
  })
  it('takes the median over all days, and one per day', () => {
    const t = totals(
      [],
      [
        { day: '2026-12-18', bucket: 6, n: 4 },
        { day: '2026-12-19', bucket: 30, n: 6 },
      ],
    )
    expect(t.sessions).toBe(10)
    expect(t.days.map((d) => d.medianSeconds)).toEqual([65, 305])
    expect(t.medianSeconds).toBeGreaterThanOrEqual(300)
  })
})

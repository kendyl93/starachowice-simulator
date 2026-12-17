// The anonymous counter, the server's half of the maths. The server stores only sums: how many of each
// ping arrived on a Warsaw day, and a histogram of session lengths in 10-second buckets. No id ever
// reaches it, so nothing here can say who a player was. The client's half is src/counter.ts.

export const KINDS = ['new', 'return', 'visit'] as const
export type Kind = (typeof KINDS)[number]
export const isKind = (k: unknown): k is Kind => KINDS.includes(k as Kind)

export const BUCKET = 10, // seconds per histogram bucket
  MAX_BUCKET = 360, // the last bucket holds every session of an hour or more
  MAX_SECONDS = 86_400 // longer claims are cut to a day

export const bucketOf = (seconds: number) => Math.min(MAX_BUCKET, Math.floor(seconds / BUCKET))

export type Bucket = { bucket: number; n: number }
// The median session length in seconds from a histogram, interpolated inside its bucket; undefined
// with no sessions. One session of 125 s sits in bucket 12 and gives 125 s.
export function medianSeconds(histogram: readonly Bucket[]) {
  const sorted = histogram.filter((b) => b.n > 0).sort((a, b) => a.bucket - b.bucket),
    total = sorted.reduce((sum, b) => sum + b.n, 0)
  if (!total) return undefined
  let seen = 0
  for (const { bucket, n } of sorted) {
    if (seen + n >= total / 2) return (bucket + (total / 2 - seen) / n) * BUCKET
    seen += n
  }
}

export type Totals = {
  players: number // `new`: devices seen for the first time (gate: 300+)
  returned: number // `return`: devices that came back on a later day
  returnRate: number | undefined // returned / players (gate: 15%+)
  visits: number
  sessions: number
  medianSeconds: number | undefined // gate: 300 s (5 minutes)
  days: {
    day: string
    new: number
    return: number
    visit: number
    sessions: number
    medianSeconds?: number
  }[]
}

type CountRow = { day: string; kind: string; n: number }
type SessionRow = { day: string; bucket: number; n: number }
export function totals(counts: readonly CountRow[], sessions: readonly SessionRow[]): Totals {
  const byDay = new Map<string, Totals['days'][number]>()
  const histograms = new Map<string, Bucket[]>()
  const day = (d: string) => {
    if (!byDay.has(d)) byDay.set(d, { day: d, new: 0, return: 0, visit: 0, sessions: 0 })
    return byDay.get(d)!
  }
  for (const { day: d, kind, n } of counts) if (isKind(kind)) day(d)[kind] += n
  for (const { day: d, bucket, n } of sessions) {
    day(d).sessions += n
    histograms.set(d, [...(histograms.get(d) ?? []), { bucket, n }])
  }
  const days = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
  for (const d of days) d.medianSeconds = medianSeconds(histograms.get(d.day) ?? [])
  const sum = (key: 'new' | 'return' | 'visit' | 'sessions') => days.reduce((s, d) => s + d[key], 0)
  const all = new Map<number, number>()
  for (const { bucket, n } of sessions) all.set(bucket, (all.get(bucket) ?? 0) + n)
  const players = sum('new'),
    returned = sum('return')
  return {
    players,
    returned,
    returnRate: players ? returned / players : undefined,
    visits: sum('visit'),
    sessions: sum('sessions'),
    medianSeconds: medianSeconds([...all].map(([bucket, n]) => ({ bucket, n }))),
    days,
  }
}

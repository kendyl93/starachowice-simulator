// Progress kept in the browser: złoty, the taxis the player owns and the one waiting at the taxi spot.
// One save per deploy base, because `/starachowice-simulator/` and `/starachowice-simulator/v3/` share
// an origin, and so one localStorage.
import { isBoost, KAWA_RIDES, POCKET, type BoostId } from './boosts'

export const taxiIds = ['sedan', 'city', 'suv', 'sports'] as const
export type TaxiId = (typeof taxiIds)[number]
export const prices: Record<TaxiId, number> = { sedan: 0, city: 300, suv: 900, sports: 2500 }
export type Save = {
  cash: number
  owned: TaxiId[]
  selected: TaxiId
  hinted: boolean
  shopHinted: boolean
  pocket: BoostId[]
  kawa: number
  bun: boolean
}

const VERSION = 1,
  MAX_CASH = 1e9
export const saveKey = (base: string = import.meta.env.BASE_URL) => `starachowice:save:${base}`
const isTaxi = (id: unknown): id is TaxiId => taxiIds.includes(id as TaxiId)

export const fresh = (): Save => ({
  cash: 0,
  owned: ['sedan'],
  selected: 'sedan',
  hinted: false,
  shopHinted: false,
  pocket: [],
  kawa: 0,
  bun: false,
})

// Whatever is in storage, this returns a usable save: bad JSON, another shape or an old version
// start again from nothing, and single bad fields are repaired.
export function parse(raw: string | null): Save {
  try {
    const data = JSON.parse(raw ?? 'null') as Partial<Record<keyof Save | 'v', unknown>> | null
    if (!data || typeof data !== 'object' || data.v !== VERSION) return fresh()
    const owned = taxiIds.filter(
      (id) => id === 'sedan' || (Array.isArray(data.owned) && data.owned.includes(id)),
    )
    return {
      cash:
        typeof data.cash === 'number' && Number.isFinite(data.cash)
          ? Math.min(MAX_CASH, Math.max(0, Math.floor(data.cash)))
          : 0,
      owned,
      selected: isTaxi(data.selected) && owned.includes(data.selected) ? data.selected : 'sedan',
      hinted: data.hinted === true,
      shopHinted: data.shopHinted === true,
      pocket: Array.isArray(data.pocket) ? data.pocket.filter(isBoost).slice(0, POCKET) : [],
      kawa:
        typeof data.kawa === 'number' && Number.isFinite(data.kawa)
          ? Math.min(KAWA_RIDES, Math.max(0, Math.floor(data.kawa)))
          : 0,
      bun: data.bun === true,
    }
  } catch {
    return fresh()
  }
}

// The next taxi the player does not own yet, cheapest first.
export const nextGoal = (s: Save) => taxiIds.find((id) => !s.owned.includes(id))

export function buy(s: Save, id: TaxiId) {
  if (s.owned.includes(id) || s.cash < prices[id]) return false
  s.cash -= prices[id]
  s.owned = taxiIds.filter((t) => t === id || s.owned.includes(t))
  return true
}
export function select(s: Save, id: TaxiId) {
  if (!s.owned.includes(id)) return false
  s.selected = id
  return true
}

// Storage can be missing or refuse writes (private tabs, full quota): the game goes on without saving.
const storage = () => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}
// `?cash=3000` in a dev build: the złoty to set, or undefined for no such parameter or a bad value.
// Release builds ignore it, so a shared link cannot hand out a free sports car (the save in
// `localStorage` can still be edited by hand; this is not security).
export function cashFromUrl(url: URL, dev: boolean) {
  const cash = Number(url.searchParams.get('cash'))
  return dev && url.searchParams.has('cash') && Number.isInteger(cash) && cash >= 0 && cash <= MAX_CASH
    ? cash
    : undefined
}
function load() {
  const s = parse(storage()?.getItem(saveKey()) ?? null)
  // Dev only: the value leaves the address so a reload keeps the saved one.
  if (typeof location !== 'undefined') {
    const url = new URL(location.href),
      cash = cashFromUrl(url, import.meta.env.DEV)
    if (cash !== undefined) {
      s.cash = cash
      url.searchParams.delete('cash')
      history.replaceState(null, '', url)
    }
  }
  return s
}

export const save = load()
export function persist() {
  try {
    storage()?.setItem(saveKey(), JSON.stringify({ v: VERSION, ...save }))
  } catch {
    // Not saving is better than a crash mid-ride.
  }
}

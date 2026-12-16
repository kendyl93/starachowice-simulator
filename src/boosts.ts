import type { Save } from './save'

export const boostIds = ['kawa', 'bun'] as const
export type BoostId = (typeof boostIds)[number]

export const POCKET = 3,
  KAWA_RIDES = 3,
  BUN_PAR = 1.5,
  TIP_SHARE = 0.6

export const boostPrices: Record<BoostId, number> = { kawa: 14, bun: 5 }
export const boosts: Record<BoostId, { name: string; icon: string; blurb: string }> = {
  kawa: { name: 'Kawa', icon: '☕', blurb: `Podwójne napiwki przez ${KAWA_RIDES} kursy.` },
  bun: { name: 'Drożdżówka', icon: '🥐', blurb: 'Dłuższy czas na napiwek w jednym kursie.' },
}
export const isBoost = (id: unknown): id is BoostId => boostIds.includes(id as BoostId)

export type Bought = 'ok' | 'full' | 'poor'
export function buyBoost(s: Save, id: BoostId): Bought {
  if (s.pocket.length >= POCKET) return 'full'
  if (s.cash < boostPrices[id]) return 'poor'
  s.cash -= boostPrices[id]
  s.pocket.push(id)
  return 'ok'
}

export function useBoost(s: Save, slot: number): { used: boolean; id?: BoostId } {
  const id = s.pocket[slot]
  if (!id || (id === 'kawa' ? s.kawa > 0 : s.bun)) return { used: false, id }
  s.pocket.splice(slot, 1)
  if (id === 'kawa') s.kawa = KAWA_RIDES
  else s.bun = true
  return { used: true, id }
}

export const effectivePar = (par: number, s: Pick<Save, 'bun'>) => (s.bun ? par * BUN_PAR : par)

export function tipFor(s: Pick<Save, 'kawa' | 'bun'>, fare: number, taken: number, par: number) {
  const limit = effectivePar(par, s),
    tip = taken < limit ? Math.max(1, Math.round(fare * TIP_SHARE * (1 - taken / limit))) : 0
  return s.kawa > 0 ? tip * 2 : tip
}

export function finishRide(s: Pick<Save, 'kawa' | 'bun'>) {
  if (s.kawa > 0) s.kawa--
  s.bun = false
}

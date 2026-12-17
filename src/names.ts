// Names and chat come from strangers: strip control characters, squeeze spaces, cut to length.
// Pure, so the game and the Worker (relay/) apply the same rules to a player's name.
export const NAME_MAX = 16

export const clean = (raw: unknown, max: number) =>
  typeof raw === 'string' ? [...raw.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, max).join('').trim() : ''
export const cleanName = (raw: unknown) => clean(raw, NAME_MAX)

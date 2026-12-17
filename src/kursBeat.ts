// "Pobij mnie": the link a player shares and what a friend sees when opening it. Pure, so the parsing
// of the address, the link and the wording are tested without a page.
//
// The link is `<deploy base>?beat=<run id>`. The id names the sharer's best run of the day (the same
// id the board rows carry); it holds no personal data, only what the board already shows.
export const SHARE_TITLE = 'Kurs dnia'
export const SHARE_TEXT = 'Pobij mnie na Kursie dnia'

// The server's run ids: lowercase letters and digits, 8 to 32 of them (relay/src/board.ts).
const isRunId = (id: string) => /^[a-z0-9]{8,32}$/.test(id)

export type Beat = { kind: 'none' } | { kind: 'bad' } | { kind: 'id'; id: string }

// What `location.search` asks for. A `beat` that is empty or not an id is `bad` (the player gets a
// message and a normal start); no `beat` at all is `none`.
export function parseBeat(search: string): Beat {
  const raw = new URLSearchParams(search).get('beat')
  if (raw === null) return { kind: 'none' }
  const id = raw.trim().toLowerCase()
  return isRunId(id) ? { kind: 'id', id } : { kind: 'bad' }
}

// The link to share, built from the page's own address and the deploy base (`import.meta.env.BASE_URL`),
// so a change of base changes the link too.
export function beatLink(pageHref: string, base: string, id: string) {
  const url = new URL(base, pageHref)
  url.search = ''
  url.hash = ''
  url.searchParams.set('beat', id)
  return url.href
}

// The address without `beat`, so a reload starts normally; other parameters stay.
export function withoutBeat(pageHref: string) {
  const url = new URL(pageHref)
  url.searchParams.delete('beat')
  return url.pathname + url.search + url.hash
}

// "Kasię" for "Kasia": a plain first name ending in -a, one capitalised word, takes -ę. Anything else
// (a nickname, a name of another shape) cannot be declined by rule, so it is named as it is.
export function challengeBanner(name: string, time: string) {
  return /^\p{Lu}\p{Ll}*a$/u.test(name) && name.length > 2
    ? `Pobij ${name.slice(0, -1)}ę: ${time}`
    : `Pobij gracza ${name}: ${time}`
}

export const BEAT_GONE = 'Ten link „Pobij mnie” wygasł albo jest nieznany. Zaczynasz normalnie.'
export const BEAT_BAD = 'Ten link „Pobij mnie” jest nieprawidłowy. Zaczynasz normalnie.'
export const BEAT_OFFLINE = 'Nie udało się wczytać wyzwania „Pobij mnie”. Zaczynasz normalnie.'
export const BEAT_NO_BOARD = 'Wyzwanie „Pobij mnie” nie działa w tej wersji gry. Zaczynasz normalnie.'
export const NOT_TODAYS = 'To nie jest dzisiejsza trasa dnia, więc ten czas nie idzie na tablicę.'

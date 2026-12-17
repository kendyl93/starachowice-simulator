// Kurs dnia, what the player reads: times, the board and the result screen as plain data. Pure, so
// the wording and the rules (who is highlighted, what is said when the server is out of reach) are
// tested without a page. Everything here is text: src/kursMode.ts puts it on screen with textContent,
// never as HTML, because the names come from other players.
import type { CarId } from './kurs'
import { routes } from './kurs'
import { ghostLabel, margin } from './ghost'
import { NOT_TODAYS } from './kursBeat'
import type { Board, Outcome, Row } from './kursSubmit'
import { taxis } from './taxis'

// 1:12,41 — minutes, seconds and hundredths, cut (not rounded) like a stopwatch.
export function formatTime(ms: number) {
  const cs = Math.floor(Math.max(0, ms) / 10),
    minutes = Math.floor(cs / 6000),
    seconds = Math.floor((cs % 6000) / 100)
  return `${minutes}:${String(seconds).padStart(2, '0')},${String(cs % 100).padStart(2, '0')}`
}

export const carName = (id: CarId) => taxis[id].name
export const routeName = (id: string) => routes.find((r) => r.id === id)?.name ?? id

export type RowView = { rank: number; name: string; car: string; time: string; own: boolean }
const rowView = (r: Row, own: boolean): RowView => ({
  rank: r.rank,
  name: r.name,
  car: carName(r.car),
  time: formatTime(r.ms),
  own,
})

export type BoardView = {
  rows: RowView[] // today's top ten
  mine?: RowView // the player's own row when it is not among them
  entries: string // "12 kierowców dzisiaj"
  yesterday?: string // "Wczoraj wygrał: Kasia • Sportowy • 1:12,41"
}

const drivers = (n: number) =>
  n === 0 ? 'Nikt jeszcze nie pojechał' : n === 1 ? '1 kierowca dzisiaj' : `${n} kierowców dzisiaj`

export function boardView(board: Board): BoardView {
  const own = board.me?.id,
    rows = board.top.map((r) => rowView(r, r.id === own))
  return {
    rows,
    mine: board.me && !rows.some((r) => r.own) ? rowView(board.me, true) : undefined,
    entries: drivers(board.entries),
    yesterday: board.yesterday
      ? `Wczoraj wygrał: ${board.yesterday.name} • ${carName(board.yesterday.car)} • ${formatTime(board.yesterday.ms)}`
      : undefined,
  }
}

// ---- The result screen ----

export type ResultInput = {
  ms: number
  car: CarId
  best: number // the day's best on this device, this run included when it is the best
  improved: boolean
  // What the server said; undefined when the run was not sent (not a new best, or no board here).
  outcome?: Outcome
  board?: Board // read after the send, with the player's own row
  online: boolean // false in a build that never talks to the live board
  tuned?: boolean // ?tune changes the driving numbers, so the run is never sent
  ghost?: { name: string; ms: number; own: boolean } // the run raced, when it was on screen
  ranked?: boolean // false for a "Pobij mnie" run on a route that is not today's: shown, never sent
}
export type ResultView = {
  time: string
  car: string
  headline: string
  lines: string[]
  // How the run went against the ghost: "Wygrałeś o 2,3 s", and whose time that was.
  vs?: { text: string; won: boolean | undefined; who: string }
}

export function resultView({
  ms,
  car,
  best,
  improved,
  outcome,
  board,
  online,
  tuned,
  ghost,
  ranked = true,
}: ResultInput): ResultView {
  const vs = ghost && {
    ...margin(ms, ghost.ms),
    who: ghostLabel(ghost.name, ghost.own, formatTime(ghost.ms)),
  }
  if (!ranked)
    return {
      time: formatTime(ms),
      car: carName(car),
      headline: 'Przejazd ukończony',
      lines: [NOT_TODAYS],
      vs,
    }
  const lines: string[] = []
  const rank = outcome?.kind === 'ok' ? outcome.rank : board?.me?.rank,
    entries = outcome?.kind === 'ok' ? outcome.entries : board?.entries
  if (rank) lines.push(`Miejsce ${rank}${entries ? ` z ${entries}` : ''} dzisiaj`)
  if (!improved) lines.push(`Nie lepiej niż twój rekord dnia: ${formatTime(best)}`)
  if (tuned) lines.push('Tryb ?tune zmienia jazdę: ten wynik nie idzie na tablicę.')
  else if (!online) lines.push('Tablica jest niedostępna w tej wersji gry.')
  else if (outcome?.kind === 'queued')
    lines.push('Tablica jest nieosiągalna. Wynik wyślę przy następnym wejściu do gry.')
  else if (outcome?.kind === 'wait') lines.push(`Za dużo prób naraz. Wynik wyślę za ${outcome.seconds} s.`)
  else if (outcome?.kind === 'dropped')
    lines.push(
      outcome.why === 'wrong-route'
        ? 'Trasa dnia się zmieniła. Ten wynik nie wejdzie na tablicę.'
        : 'Serwer nie przyjął tego przejazdu.',
    )
  else if (!rank && !improved)
    lines.push('Tablica jest nieosiągalna. Twój rekord dnia czeka na następny raz.')
  return {
    time: formatTime(ms),
    car: carName(car),
    headline: improved ? 'Nowy rekord dnia!' : 'Przejazd ukończony',
    lines,
    vs,
  }
}

// ---- Piotr's offer ----

export type OfferInput = { route: string; best?: number; board?: Board; reachable?: boolean }
export type OfferView = { route: string; best?: string; yesterday?: string; note?: string }

// `route` is the route id the player would drive: the date's, unless the server said another.
export function offerView({ route, best, board, reachable = true }: OfferInput): OfferView {
  return {
    route: routeName(route),
    best: best === undefined ? undefined : `Twój rekord dnia: ${formatTime(best)}`,
    yesterday: board ? boardView(board).yesterday : undefined,
    note: reachable ? undefined : 'Tablica jest nieosiągalna. Przejazd możesz jechać, wynik wyślę później.',
  }
}

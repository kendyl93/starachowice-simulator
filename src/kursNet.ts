// Kurs dnia on the wire: the two HTTP calls to the relay's Board (see relay/README.md). The rules for
// what to send and when are in src/kursSubmit.ts; this file only moves bytes and never throws, so the
// game works the same with no network at all.
import { RELAY_HTTP } from './relayUrl'
import { parseBoard, type Board, type Post } from './kursSubmit'
import { parseRun, type GhostRun } from './ghost'

// A dev server started without VITE_RELAY_URL would otherwise post test runs to the live board.
export const BOARD_ON = !(import.meta.env.DEV && !import.meta.env.VITE_RELAY_URL)
const TIMEOUT = 7000

export const post: Post = async (body) => {
  if (!BOARD_ON) return undefined
  try {
    const r = await fetch(`${RELAY_HTTP}/board/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    })
    return { status: r.status, body: await r.json().catch(() => undefined) }
  } catch {
    return undefined
  }
}

// Today's board, with the caller's own row when `player` is given; undefined when it cannot be read.
export async function getBoard(player?: string): Promise<Board | undefined> {
  if (!BOARD_ON) return undefined
  try {
    const r = await fetch(`${RELAY_HTTP}/board${player ? `?player=${encodeURIComponent(player)}` : ''}`, {
      signal: AbortSignal.timeout(TIMEOUT),
    })
    return r.ok ? parseBoard(await r.json()) : undefined
  } catch {
    return undefined
  }
}

// A stored run for a ghost. `gone` is a run the server does not have (expired, never existed, or
// removed); `offline` is no answer, or an answer that is not a run.
export type RunReply = { kind: 'ok'; run: GhostRun } | { kind: 'gone' } | { kind: 'offline' }
export async function getRun(id: string): Promise<RunReply> {
  if (!BOARD_ON) return { kind: 'offline' }
  try {
    const r = await fetch(`${RELAY_HTTP}/board/run/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (r.status === 404 || r.status === 400) return { kind: 'gone' }
    const run = r.ok ? parseRun(await r.json()) : undefined
    return run ? { kind: 'ok', run } : { kind: 'offline' }
  } catch {
    return { kind: 'offline' }
  }
}

import { localMode, openLocalRoom } from './localRoom'
import { openRoom } from './relayRoom'
import type { Room } from './room'

// Everything the game knows about the network. The transport lives in relayRoom.ts; this file is
// the protocol on top of it: who is in the room, and which messages are allowed through.
//
// Every message is JSON with `v: 1` and a `type`. Unknown types reach `onMessage` untouched
// (and are ignored by whoever does not know them), so new ones, say a shared `world` state sent
// by the host, need no change here.
//   hello  { id, name }                        sent on joining, then every few seconds
//   roster { host, players: [{ id, name }] }   the host's answer to a first hello
//   pose   { id, t, x, y, z, yaw, mode, stride, airborne, carColor?, carModel?, taxi? }
//          carModel is a name from carModels.ts (older clients send none: a sedan); taxi puts the roof sign on
//   chat   { id, text, t }
//   leave  { id }
export type Mode = 'walk' | 'scooter' | 'car'
export type Wire = { v: 1; type: string; [key: string]: unknown }
export type Player = { id: string; name: string; host: boolean }

export const NAME_MAX = 16,
  CHAT_MAX = 200,
  CHAT_GAP = 1000
const SILENCE = 5000,
  GREETING = 4000,
  CROWD = 24

// Names and chat come from strangers: strip control characters, squeeze spaces, cut to length.
const clean = (raw: unknown, max: number) =>
  typeof raw === 'string' ? [...raw.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, max).join('').trim() : ''
export const cleanName = (raw: unknown) => clean(raw, NAME_MAX)
export const cleanText = (raw: unknown) => clean(raw, CHAT_MAX)

const wire = (raw: unknown): Wire | undefined => {
  const m = raw as Partial<Wire> | null
  return m && typeof m === 'object' && m.v === 1 && typeof m.type === 'string' ? (m as Wire) : undefined
}
const identity = (raw: unknown) => (typeof raw === 'string' && /^[\w-]{1,24}$/.test(raw) ? raw : '')

export interface Net {
  readonly id: string
  readonly name: string
  // Is this window the host right now?
  readonly host: boolean
  // To everyone else; `v: 1` is added.
  send(msg: { type: string; [key: string]: unknown }): void
  // Says something in the room. 'wait' means one second has not passed since the last line.
  chat(text: string): 'sent' | 'wait' | 'empty'
  // Messages from other players, except the membership ones handled here.
  onMessage(cb: (msg: Wire) => void): void
  onPeerJoin(cb: (player: Player) => void): void
  onPeerLeave(cb: (player: Player) => void): void
  // Anyone joined, left or was introduced by a roster, or the host changed.
  onChange(cb: () => void): void
  // The room could not be rejoined after the host left.
  onClose(cb: () => void): void
  // Everyone else currently in the room.
  peers(): Player[]
  close(): void
}

export async function connect(rawName: string, timeout = 8000, signal?: AbortSignal): Promise<Net> {
  const name = cleanName(rawName)
  if (!name) throw new Error('A name is required.')
  const session = createSession(name)
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => session.abort()
  try {
    await Promise.race([
      session.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Connecting timed out.')), timeout)
        signal?.addEventListener('abort', () => reject(new Error('Cancelled.')))
      }),
    ])
  } catch (error) {
    stop()
    throw error
  } finally {
    clearTimeout(timer)
  }
  return session.net()
}

function createSession(name: string) {
  const me = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const players = new Map<string, { name: string; seen: number }>()
  const links = new Map<string, string>() // host only: client link -> player id
  const lastChat = new Map<string, number>() // host only: client link -> time of its last chat line
  const listeners = {
    message: [] as ((msg: Wire) => void)[],
    join: [] as ((p: Player) => void)[],
    leave: [] as ((p: Player) => void)[],
    change: [] as (() => void)[],
    close: [] as (() => void)[],
  }
  let hostId = '',
    closed = false,
    lastSent = 0,
    lastSweep = Date.now()

  // The host checks what clients say before relaying or reading it. Chat is capped in length and
  // rate here even if a modified client skips the same limits on its side.
  const admit = (raw: unknown, link: string) => {
    const m = wire(raw)
    if (!m) return false
    if (m.type !== 'chat') return true
    const now = Date.now()
    if (
      typeof m.text !== 'string' ||
      m.text.length > CHAT_MAX ||
      now - (lastChat.get(link) ?? 0) < CHAT_GAP * 0.9
    )
      return false
    lastChat.set(link, now)
    return true
  }
  const room: Room = localMode() ? openLocalRoom(admit) : openRoom(admit)
  const send = (msg: { type: string; [key: string]: unknown }) => room.send({ v: 1, ...msg })
  const hello = () => send({ type: 'hello', id: me, name })
  const list = (): Player[] => [...players].map(([id, p]) => ({ id, name: p.name, host: id === hostId }))

  function add(id: string, label: string, announce: boolean) {
    const known = players.get(id)
    players.set(id, { name: label, seen: Date.now() })
    if (known || id === me) return
    if (players.size > CROWD) return void players.delete(id)
    if (announce) listeners.join.forEach((cb) => cb({ id, name: label, host: id === hostId }))
    listeners.change.forEach((cb) => cb())
  }
  function remove(id: string) {
    const gone = players.get(id)
    if (!gone) return
    const wasHost = id === hostId
    players.delete(id)
    listeners.leave.forEach((cb) => cb({ id, name: gone.name, host: wasHost }))
    listeners.change.forEach((cb) => cb())
  }

  room.onMessage((raw, link) => {
    const m = wire(raw)
    if (!m) return
    const id = identity(m.id)
    if (m.type === 'hello') {
      const label = cleanName(m.name)
      if (!id || id === me || !label) return
      add(id, label, true)
      // A host answers the first hello on a link with everyone it knows.
      if (room.host && links.get(link) !== id) {
        links.set(link, id)
        const others = [{ id: me, name }, ...list().filter((p) => p.id !== id)]
        room.sendTo(link, {
          v: 1,
          type: 'roster',
          host: me,
          players: others.map(({ id, name }) => ({ id, name })),
        })
      }
    } else if (m.type === 'roster') {
      hostId = identity(m.host)
      listeners.change.forEach((cb) => cb())
      if (Array.isArray(m.players))
        for (const p of m.players.slice(0, CROWD)) {
          const known = identity(p?.id),
            label = cleanName(p?.name)
          if (known && known !== me && label && !players.has(known)) add(known, label, false)
        }
    } else if (m.type === 'leave') {
      if (!id || id === me) return
      const wasHost = id === hostId
      remove(id)
      // The host is leaving on purpose: no need to wait for its link to time out.
      if (wasHost && !room.host) room.reelect()
    } else {
      // Anything from someone we have not been introduced to is dropped; hello will fix that.
      if (id) {
        const who = players.get(id)
        if (!who) return
        who.seen = Date.now()
      }
      listeners.message.forEach((cb) => cb(m))
    }
  })
  room.onLink((up, link) => {
    if (up) return
    lastChat.delete(link)
    if (room.host) {
      const id = links.get(link)
      links.delete(link)
      if (!id) return
      if (players.has(id)) send({ type: 'leave', id })
      remove(id)
    } else if (hostId) {
      // The link to the host is gone, so the host is: a new one is being elected.
      const gone = hostId
      hostId = ''
      remove(gone)
    }
  })
  // After every election: the host is us, or whoever answers our hello with a roster.
  room.onRole((host) => {
    links.clear()
    hostId = host ? me : ''
    if (!host) hello()
  })
  room.onLost(() => {
    if (closed) return
    shutdown()
    listeners.close.forEach((cb) => cb())
  })

  // Presence: say hello again now and then (it is how a player who was dropped comes back), and
  // drop anyone who has been silent for five seconds. If this window itself was frozen (a hidden
  // tab) the silence is ours, not theirs.
  const beat = setInterval(hello, GREETING)
  const sweep = setInterval(() => {
    const now = Date.now()
    const frozen = now - lastSweep > SILENCE / 2
    lastSweep = now
    for (const [id, p] of players) {
      if (frozen) p.seen = now
      else if (now - p.seen > SILENCE) remove(id)
    }
  }, 1000)
  const wake = () => !document.hidden && hello()
  document.addEventListener('visibilitychange', wake)

  function shutdown() {
    closed = true
    clearInterval(beat)
    clearInterval(sweep)
    document.removeEventListener('visibilitychange', wake)
    players.clear()
  }

  const net: Net = {
    id: me,
    name,
    get host() {
      return room.host
    },
    send,
    chat(text) {
      const line = cleanText(text),
        now = Date.now()
      if (!line) return 'empty'
      if (now - lastSent < CHAT_GAP) return 'wait'
      lastSent = now
      send({ type: 'chat', id: me, text: line, t: now })
      return 'sent'
    },
    onMessage: (cb) => void listeners.message.push(cb),
    onPeerJoin: (cb) => void listeners.join.push(cb),
    onPeerLeave: (cb) => void listeners.leave.push(cb),
    onChange: (cb) => void listeners.change.push(cb),
    onClose: (cb) => void listeners.close.push(cb),
    peers: list,
    close() {
      if (closed) return
      send({ type: 'leave', id: me })
      shutdown()
      // Give the goodbye a moment to leave before the link is torn down.
      setTimeout(() => room.close(), 150)
    },
  }
  return {
    ready: room.ready,
    net: () => net,
    abort() {
      shutdown()
      room.close()
    },
  }
}

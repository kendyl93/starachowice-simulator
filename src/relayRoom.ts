import type { Room } from './room'

// The room, over one WebSocket to the relay in relay/ (a Cloudflare Worker). The relay picks the
// host and passes messages along, so players connect from any network, and a host that vanishes
// is replaced as soon as the relay notices. Frames are described in relay/src/index.ts.
// `VITE_RELAY_URL=ws://localhost:8787/v2` points a dev build at `npm run dev` in relay/.
const RELAY = import.meta.env.VITE_RELAY_URL || 'wss://lubianka-relay.lubianka-relay.workers.dev/v2'

const PING = 3000,
  SILENT = 10_000, // no frame for this long, pongs included, means the socket is dead
  GIVE_UP = 20_000

type Frame = { m?: unknown; from?: string; role?: 'host' | 'client'; link?: string; up?: boolean }

// `admit` runs on the host for every message a client sends; returning false drops it. The relay
// has already checked chat; this keeps what the host itself reads to the same rules.
export function openRoom(admit: (msg: unknown, link: string) => boolean = () => true): Room {
  const listeners = {
    message: [] as ((msg: unknown, link: string) => void)[],
    link: [] as ((up: boolean, link: string) => void)[],
    role: [] as ((host: boolean) => void)[],
    lost: [] as (() => void)[],
  }
  const clients = new Set<string>() // host only: the client links the relay has told us about
  let socket: WebSocket | undefined,
    role: 'host' | 'client' | undefined,
    closed = false,
    offline = 0,
    heard = 0,
    tick = 0,
    attempt = 0,
    timer: ReturnType<typeof setTimeout> | undefined
  let settle!: () => void, refuse!: (e: Error) => void
  const ready = new Promise<void>((resolve, reject) => {
    settle = resolve
    refuse = reject
  })
  ready.catch(() => {})

  const emitLink = (up: boolean, link: string) => listeners.link.forEach((cb) => cb(up, link))
  const deliver = (data: unknown, link: string) => listeners.message.forEach((cb) => cb(data, link))
  const put = (frame: unknown) => {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame))
  }

  // Whatever we were linked to is gone until the relay gives us a role again.
  function unlink() {
    if (role === 'host') for (const link of clients) emitLink(false, link)
    else if (role === 'client') emitLink(false, 'host')
    clients.clear()
    role = undefined
  }

  function receive(frame: Frame) {
    if (frame.role) {
      unlink()
      role = frame.role
      offline = 0
      attempt = 0
      settle()
      listeners.role.forEach((cb) => cb(role === 'host'))
    } else if (typeof frame.link === 'string') {
      if (role !== 'host') return
      if (frame.up) clients.add(frame.link)
      else if (!clients.delete(frame.link)) return
      emitLink(!!frame.up, frame.link)
    } else if ('m' in frame) {
      if (role === 'host') {
        if (typeof frame.from === 'string' && admit(frame.m, frame.from)) deliver(frame.m, frame.from)
      } else if (role === 'client') deliver(frame.m, 'host')
    }
  }

  function open() {
    if (closed) return
    offline ||= Date.now()
    const ws = new WebSocket(RELAY)
    socket = ws
    heard = tick = Date.now()
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return
      heard = Date.now()
      if (data === 'pong' || typeof data !== 'string') return
      try {
        receive(JSON.parse(data))
      } catch {
        // Not a frame we know.
      }
    }
    ws.onclose = () => socket === ws && drop()
  }

  // The socket died: tell net.ts, then try again, or give up after long enough without a room.
  function drop() {
    const ws = socket
    socket = undefined
    if (ws) {
      ws.onmessage = ws.onclose = null
      ws.close()
    }
    unlink()
    if (closed) return
    offline ||= Date.now()
    if (Date.now() - offline > GIVE_UP) {
      shut()
      refuse(new Error('room unreachable'))
      listeners.lost.forEach((cb) => cb())
      return
    }
    clearTimeout(timer)
    timer = setTimeout(open, Math.min(500 * 2 ** attempt++, 4000) + Math.random() * 300)
  }

  // Ping, and treat a long silence as a dead socket. A window that was itself frozen (a hidden
  // tab) must not mistake its own silence for the relay's.
  const beat = setInterval(() => {
    const now = Date.now()
    if (now - tick > PING * 2) heard = now
    tick = now
    if (!socket) return
    if (socket.readyState === WebSocket.OPEN) put('ping')
    if (now - heard > SILENT || socket.readyState >= WebSocket.CLOSING) drop()
  }, PING)
  // Back from the background: reconnect now rather than at the next retry.
  const wake = () => {
    if (document.hidden || closed || socket) return
    clearTimeout(timer)
    open()
  }
  document.addEventListener('visibilitychange', wake)

  function shut() {
    closed = true
    clearTimeout(timer)
    clearInterval(beat)
    document.removeEventListener('visibilitychange', wake)
    const ws = socket
    socket = undefined
    if (ws) {
      ws.onmessage = ws.onclose = null
      ws.close()
    }
  }

  open()
  return {
    get host() {
      return role === 'host'
    },
    ready,
    send: (msg) => put({ m: msg }),
    sendTo: (link, msg) => put({ to: link, m: msg }),
    onMessage: (cb) => void listeners.message.push(cb),
    onLink: (cb) => void listeners.link.push(cb),
    onRole: (cb) => void listeners.role.push(cb),
    onLost: (cb) => void listeners.lost.push(cb),
    // The relay hands the room on as soon as the old host's socket closes.
    reelect: () => {},
    close() {
      if (closed) return
      shut()
      refuse(new Error('closed'))
    },
  }
}

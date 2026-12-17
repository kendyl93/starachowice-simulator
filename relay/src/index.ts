import { DurableObject } from 'cloudflare:workers'
import { BoardStore, handle, isOwner, Limiter } from './board'

// The multiplayer relay. Every player opens one WebSocket to the single Room below, which keeps
// the game's star shape without WebRTC: the oldest socket is the host, and the Room passes
// messages along and tells the host when a client link opens or closes.
//
// Frames are JSON text, plus the bare strings 'ping' and 'pong' for keep-alive.
//   client -> room   { m }          to everyone else (the host may add `to: link` for one only)
//   room -> client   { m, from? }   `from` is the sender's link, given to the host only
//                    { role: 'host' | 'client' }   on joining and after the host leaves
//                    { link, up }   host only: a client joined or left

type Env = { ROOM: DurableObjectNamespace<Room>; BOARD: DurableObjectNamespace<Board>; ADMIN_TOKEN?: string }
type Tag = { id: string; seq: number; host: boolean; chat: number }

const CROWD = 24,
  FRAME_MAX = 32_768, // the town snapshot the world keeper sends is a few kilobytes
  CHAT_MAX = 200,
  CHAT_GAP = 900,
  SILENT = 15_000, // a socket that has not pinged for this long is dead, whatever TCP says
  SWEEP = 5000
// The live game, a local dev server, and Lubianka.html opened from disk (its origin is "null").
const allowed = (origin: string | null) =>
  !origin ||
  origin === 'null' ||
  origin === 'https://kendyl93.github.io' ||
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)

const rooms: Record<string, string> = { '/v1': 'lubianka', '/v2': 'lubianka-v2' }

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    // The board, the counter and the owner's commands are plain HTTP, handled by the one Board.
    if (/^\/(board|count|admin)(\/|$)/.test(url.pathname)) {
      if (!allowed(request.headers.get('Origin'))) return new Response('Forbidden', { status: 403 })
      return env.BOARD.get(env.BOARD.idFromName('board')).fetch(request)
    }
    const room = rooms[url.pathname]
    if (!room) return new Response('Lubianka relay', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
    if (!allowed(request.headers.get('Origin'))) return new Response('Forbidden', { status: 403 })
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request)
  },
} satisfies ExportedHandler<Env>

// Null once the socket has left.
const tag = (ws: WebSocket) => ws.deserializeAttachment() as Tag
const put = (ws: WebSocket, frame: unknown) => {
  try {
    ws.send(JSON.stringify(frame))
  } catch {
    // A socket that is closing takes the frame with it.
  }
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Answered without waking the Room, and the time it was answered tells the sweep who is alive.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  // Sockets still in the room, oldest first.
  private sockets(except?: WebSocket) {
    return this.ctx
      .getWebSockets()
      .filter((s) => s !== except && s.readyState === WebSocket.OPEN && tag(s))
      .sort((a, b) => tag(a).seq - tag(b).seq)
  }

  async fetch() {
    const present = this.sockets()
    if (present.length >= CROWD) return new Response('Room is full', { status: 503 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    const host = present.find((s) => tag(s).host)
    const me: Tag = {
      id: crypto.randomUUID().slice(0, 8),
      seq: Date.now() + Math.random(),
      host: !host,
      chat: 0,
    }
    server.serializeAttachment(me)
    put(server, { role: me.host ? 'host' : 'client' })
    if (host) put(host, { link: me.id, up: true })
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + SWEEP)
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > FRAME_MAX) return
    let frame: { m?: unknown; to?: unknown }
    try {
      frame = JSON.parse(raw)
    } catch {
      return
    }
    const m = frame?.m as { v?: unknown; type?: unknown; text?: unknown } | undefined
    if (!m || typeof m !== 'object' || m.v !== 1 || typeof m.type !== 'string') return
    const me = tag(ws),
      others = this.sockets(ws)
    if (me.host) {
      if (typeof frame.to !== 'string') return others.forEach((s) => put(s, { m }))
      const one = others.find((s) => tag(s).id === frame.to)
      if (one) put(one, { m })
      return
    }
    // Chat is capped in length and rate here, even if a modified client skips its own limits.
    if (m.type === 'chat') {
      const now = Date.now()
      if (typeof m.text !== 'string' || m.text.length > CHAT_MAX || now - me.chat < CHAT_GAP) return
      ws.serializeAttachment({ ...me, chat: now })
    }
    for (const s of others) put(s, tag(s).host ? { m, from: me.id } : { m })
  }

  webSocketClose(ws: WebSocket) {
    this.leave(ws)
  }
  webSocketError(ws: WebSocket) {
    this.leave(ws)
  }

  // Drop sockets that stopped pinging: a phone that lost its network can leave its socket open
  // for minutes, and a host stuck like that would keep everyone else from being introduced.
  async alarm() {
    const now = Date.now()
    for (const ws of this.sockets()) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? tag(ws).seq
      if (now - last > SILENT) {
        ws.close(4000, 'silent')
        this.leave(ws)
      }
    }
    if (this.sockets().length) await this.ctx.storage.setAlarm(Date.now() + SWEEP)
  }

  private leave(ws: WebSocket) {
    const me = tag(ws)
    if (!me) return
    ws.serializeAttachment(null)
    try {
      ws.close(1000, 'bye')
    } catch {
      // Already closed.
    }
    const rest = this.sockets(ws)
    const host = rest.find((s) => tag(s).host)
    if (host) return put(host, { link: me.id, up: false })
    // The host left: the oldest socket takes over, and everyone hears the new roles.
    const next = rest[0]
    if (!next) return
    next.serializeAttachment({ ...tag(next), host: true })
    for (const s of rest) put(s, { role: s === next ? 'host' : 'client' })
  }
}

// The Kurs dnia board and the anonymous counter, in SQLite storage. One instance serves everyone:
// at a few hundred players a day that is far under what a Durable Object handles. The logic is in
// board.ts. The owner's commands need ADMIN_TOKEN, a Worker secret (see relay/README.md).
export class Board extends DurableObject<Env> {
  private store = new BoardStore(this.ctx.storage.sql)
  private limiter = new Limiter()

  async fetch(request: Request) {
    return handle(this.store, this.limiter, request, await isOwner(request, this.env.ADMIN_TOKEN))
  }
}

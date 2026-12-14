import { Peer, type DataConnection } from 'peerjs'

// The only file that knows about PeerJS. A room is a star: one peer owns ROOM_ID and relays
// every message to the others. Swapping in a WebSocket relay means re-implementing `Room`.
export const ROOM_ID = 'starachowice-lubianka-v1'

export interface Room {
  // True while this window owns ROOM_ID. Changes after a re-election.
  readonly host: boolean
  // Settles once the first role is held (host registered, or linked to the host).
  readonly ready: Promise<void>
  // To everyone else in the room; the host does the relaying.
  send(msg: unknown): void
  // Host only: to a single client link.
  sendTo(link: string, msg: unknown): void
  // `link` is the client link on the host and the constant 'host' on a client.
  onMessage(cb: (msg: unknown, link: string) => void): void
  // Host: a client link opened or closed. Client: the link to the host went down.
  onLink(cb: (up: boolean, link: string) => void): void
  // After every election, including the first one.
  onRole(cb: (host: boolean) => void): void
  // Re-election kept failing for too long; the room is closed.
  onLost(cb: () => void): void
  // Client: the host said goodbye, so skip waiting for its link to time out and elect a new one.
  reelect(): void
  close(): void
}

const GIVE_UP = 20_000,
  SILENT = 8000 // a host heard from this rarely is gone, even if its link has not closed yet
const options = { debug: 0 }

// `admit` runs on the host for every message a client sends; returning false drops it.
export function openRoom(admit: (msg: unknown, link: string) => boolean = () => true): Room {
  const listeners = {
    message: [] as ((msg: unknown, link: string) => void)[],
    link: [] as ((up: boolean, link: string) => void)[],
    role: [] as ((host: boolean) => void)[],
    lost: [] as (() => void)[],
  }
  const clients = new Map<string, DataConnection>()
  let peer: Peer | undefined,
    upstream: DataConnection | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    host = false,
    closed = false,
    offline = 0,
    abandon: (() => void) | undefined
  let settle!: () => void, refuse!: (e: Error) => void
  const ready = new Promise<void>((resolve, reject) => {
    settle = resolve
    refuse = reject
  })
  ready.catch(() => {})

  const deliver = (data: unknown, link: string) => listeners.message.forEach((cb) => cb(data, link))
  const push = (c: DataConnection | undefined, data: unknown) => {
    try {
      if (c?.open) c.send(data)
    } catch {
      // A link that is closing takes the message with it.
    }
  }
  function announce() {
    offline = 0
    settle()
    listeners.role.forEach((cb) => cb(host))
  }
  // Try again later, or give up if we have been without a room for too long.
  function retry(wait: number) {
    if (closed) return
    offline ||= Date.now()
    if (Date.now() - offline > GIVE_UP) {
      closed = true
      peer?.destroy()
      refuse(new Error('room unreachable'))
      listeners.lost.forEach((cb) => cb())
      return
    }
    timer = setTimeout(elect, wait)
  }
  function retire(mine: Peer) {
    if (peer === mine) peer = undefined
    mine.destroy()
  }
  // The broker drops a registration when its socket dies; ask for it back with the same id.
  function keepAlive(mine: Peer) {
    mine.on('disconnected', () => {
      const again = () => {
        if (peer !== mine || mine.destroyed || closed) return
        if (mine.disconnected) mine.reconnect()
        setTimeout(() => mine.disconnected && again(), 2000)
      }
      setTimeout(again, 1000)
    })
  }

  // Claim ROOM_ID. If someone else holds it, link to them instead.
  function elect() {
    if (closed) return
    const mine = new Peer(ROOM_ID, options)
    peer = mine
    let claimed = false
    mine.on('open', () => {
      if (peer !== mine) return
      claimed = host = true
      mine.on('connection', accept)
      keepAlive(mine)
      announce()
    })
    mine.on('error', (err) => {
      if (peer !== mine || claimed) return
      retire(mine)
      if (err.type === 'unavailable-id') join()
      else retry(500 + Math.random() * 700)
    })
  }

  // PeerJS leaves a link whose ICE path died open until it is torn down, which takes much longer
  // than a hiccup should; run `then` as soon as the path has failed for good.
  function failing(conn: DataConnection, then: () => void) {
    const pc = conn.peerConnection
    pc?.addEventListener('iceconnectionstatechange', () => pc.iceConnectionState === 'failed' && then())
  }

  function accept(conn: DataConnection) {
    const gone = () => {
      if (clients.get(conn.peer) !== conn) return
      clients.delete(conn.peer)
      listeners.link.forEach((cb) => cb(false, conn.peer))
    }
    conn.on('open', () => {
      clients.set(conn.peer, conn)
      listeners.link.forEach((cb) => cb(true, conn.peer))
      failing(conn, () => conn.close())
    })
    conn.on('data', (data) => {
      if (!admit(data, conn.peer)) return
      for (const [id, other] of clients) if (id !== conn.peer) push(other, data)
      deliver(data, conn.peer)
    })
    conn.on('close', gone)
    conn.on('error', gone)
  }

  function join() {
    if (closed) return
    const mine = new Peer(options)
    peer = mine
    mine.on('open', () => {
      if (peer !== mine) return
      const link = mine.connect(ROOM_ID, { serialization: 'json', reliable: true })
      let heard = Date.now(),
        tick = heard
      // A host that crashed or lost its network leaves the link open for half a minute. Anything
      // sends something every few seconds, so a long silence means it is gone. A window that was
      // itself frozen (a hidden tab) must not mistake its own silence for the host's.
      const watch = setInterval(() => {
        if (peer !== mine) return clearInterval(watch)
        const now = Date.now()
        if (now - tick > 2500) heard = now
        tick = now
        if (upstream === link && now - heard > SILENT) lost()
      }, 1000)
      // A host that never answers (a stale registration) must not stall the election for good.
      const dial = setTimeout(() => upstream !== link && lost(), 10_000)
      link.on('open', () => {
        if (peer !== mine) return
        clearTimeout(dial)
        upstream = link
        host = false
        heard = Date.now()
        failing(link, lost)
        announce()
      })
      link.on('data', (data) => {
        heard = Date.now()
        if (peer === mine) deliver(data, 'host')
      })
      const lost = () => {
        clearInterval(watch)
        clearTimeout(dial)
        if (peer !== mine) return
        abandon = undefined
        retire(mine)
        if (upstream === link) {
          upstream = undefined
          listeners.link.forEach((cb) => cb(false, 'host'))
          // Host gone: race for the room. A random head start keeps the losers from all colliding,
          // and the floor gives the broker time to forget the host's registration.
          retry(300 + Math.random() * 1200)
        } else retry(500 + Math.random() * 700)
      }
      abandon = () => upstream === link && lost()
      link.on('close', lost)
      link.on('error', lost)
    })
    mine.on('error', () => {
      // The host is unknown to the broker (it just left, or its registration is stale).
      if (peer !== mine || upstream) return
      retire(mine)
      retry(500 + Math.random() * 700)
    })
  }

  elect()
  return {
    get host() {
      return host
    },
    ready,
    send(msg) {
      if (host) for (const c of clients.values()) push(c, msg)
      else push(upstream, msg)
    },
    sendTo: (link, msg) => push(clients.get(link), msg),
    onMessage: (cb) => void listeners.message.push(cb),
    onLink: (cb) => void listeners.link.push(cb),
    onRole: (cb) => void listeners.role.push(cb),
    onLost: (cb) => void listeners.lost.push(cb),
    reelect: () => abandon?.(),
    close() {
      if (closed) return
      closed = true
      clearTimeout(timer)
      refuse(new Error('closed'))
      peer?.destroy()
      peer = undefined
    },
  }
}

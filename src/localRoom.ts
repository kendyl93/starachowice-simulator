import type { Room } from './peerRoom'

// A stand-in for peerRoom.ts that needs no network: windows of the same browser find each other
// through a BroadcastChannel, and the Web Locks API picks the host (whoever holds the lock; when
// that window closes the lock passes to the next in line). Turned on with `?local` in the address,
// for testing on one machine where WebRTC cannot connect two windows.
const CHANNEL = 'starachowice-lubianka-local',
  LOCK = 'starachowice-lubianka-local-host',
  BEAT = 1000,
  SILENT = 3500

type Frame = {
  k: 'hi' | 'host' | 'beat' | 'bye' | 'up' | 'down'
  from: string
  to?: string // 'down' and 'host': one link only
  except?: string // 'down': everyone but this link
  data?: unknown
}

export const localMode = () => new URLSearchParams(location.search).has('local') && !!navigator.locks

export function openLocalRoom(admit: (msg: unknown, link: string) => boolean = () => true): Room {
  const me = Math.random().toString(36).slice(2, 10),
    channel = new BroadcastChannel(CHANNEL),
    stop = new AbortController()
  const listeners = {
    message: [] as ((msg: unknown, link: string) => void)[],
    link: [] as ((up: boolean, link: string) => void)[],
    role: [] as ((host: boolean) => void)[],
  }
  const clients = new Map<string, number>() // host only: link -> when we last heard from it
  let host = false,
    closed = false,
    linked = false, // client only: the host has answered
    hostLink = '',
    heard = 0
  let settle!: () => void, release!: () => void
  const ready = new Promise<void>((resolve) => (settle = resolve))
  const held = new Promise<void>((resolve) => (release = resolve))
  const post = (frame: Omit<Frame, 'from'>) => channel.postMessage({ ...frame, from: me })
  const deliver = (data: unknown, link: string) => listeners.message.forEach((cb) => cb(data, link))

  function becomeHost() {
    lost()
    host = true
    linked = false
    hostLink = ''
    listeners.role.forEach((cb) => cb(true))
    settle()
    post({ k: 'host' })
  }
  function linkUp(from: string) {
    hostLink = from
    heard = Date.now()
    if (linked) return
    linked = true
    listeners.role.forEach((cb) => cb(false))
    settle()
  }
  function lost() {
    if (!linked) return
    linked = false
    hostLink = ''
    listeners.link.forEach((cb) => cb(false, 'host'))
  }
  function drop(link: string) {
    if (clients.delete(link)) listeners.link.forEach((cb) => cb(false, link))
  }
  function seen(link: string) {
    if (!clients.has(link)) {
      clients.set(link, Date.now())
      listeners.link.forEach((cb) => cb(true, link))
    }
    clients.set(link, Date.now())
  }

  channel.onmessage = ({ data }: MessageEvent<Frame>) => {
    if (closed || !data || data.from === me) return
    if (host) {
      if (data.k === 'hi') {
        seen(data.from)
        post({ k: 'host', to: data.from })
      } else if (data.k === 'beat') seen(data.from)
      else if (data.k === 'bye') drop(data.from)
      else if (data.k === 'up') {
        seen(data.from)
        if (!admit(data.data, data.from)) return
        post({ k: 'down', except: data.from, data: data.data })
        deliver(data.data, data.from)
      }
    } else if (data.k === 'host') {
      if (!data.to || data.to === me) linkUp(data.from)
    } else if (data.k === 'bye') {
      if (data.from === hostLink) lost()
    } else if (data.k === 'down' && linked && data.from === hostLink) {
      if (data.to && data.to !== me) return
      if (data.except === me) return
      heard = Date.now()
      deliver(data.data, 'host')
    }
  }

  const timer = setInterval(() => {
    const now = Date.now()
    if (host) {
      post({ k: 'host' })
      for (const [link, last] of clients) if (now - last > SILENT) drop(link)
    } else if (linked) {
      post({ k: 'beat' })
      if (now - heard > SILENT) lost()
    } else post({ k: 'hi' })
  }, BEAT)
  const goodbye = () => post({ k: 'bye' })
  addEventListener('pagehide', goodbye)

  // The first window gets the lock and hosts; the others queue behind it and say hello.
  void navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
    if (lock) {
      becomeHost()
      return held
    }
    post({ k: 'hi' })
    void navigator.locks
      .request(LOCK, { signal: stop.signal }, () => {
        if (closed) return
        becomeHost()
        return held
      })
      .catch(() => {})
  })

  return {
    get host() {
      return host
    },
    ready,
    send(msg) {
      if (host) post({ k: 'down', data: msg })
      else if (linked) post({ k: 'up', data: msg })
    },
    sendTo: (link, msg) => post({ k: 'down', to: link, data: msg }),
    onMessage: (cb) => void listeners.message.push(cb),
    onLink: (cb) => void listeners.link.push(cb),
    onRole: (cb) => void listeners.role.push(cb),
    onLost: () => {},
    reelect: lost,
    close() {
      if (closed) return
      goodbye()
      closed = true
      clearInterval(timer)
      removeEventListener('pagehide', goodbye)
      stop.abort()
      release()
      channel.close()
    },
  }
}

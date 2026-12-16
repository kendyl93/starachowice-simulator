import type * as T from 'three'
import { distance, type Point } from './geo'
import { cleanText, connect, type Mode, type Net, type Player, type Wire } from './net'
import { localMode } from './localRoom'
import type { Marker } from './radar'
import { remotes as makeRemotes } from './remotes'

// Everything the player sees of other people: avatars, the counter, the player list, toasts and
// chat. It also names the world keeper, the one window that runs pedestrians and traffic for
// everyone (town.ts): whoever keeps it now while its tab is in front, else the host, else the
// awake player with the lowest id.
export type Local = {
  x: number
  y: number
  z: number
  yaw: number
  mode: Mode
  stride: number
  airborne: boolean
  carColor: number
  carModel: string
  taxi: boolean
}
const el = (id: string) => document.getElementById(id)!
const SEND_EVERY = 100,
  AWAKE_FOR = 2500, // a player whose last pose is older than this, or says it is away, is asleep
  FADE_AFTER = 10_000,
  CHAT_LINES = 6
const doing: Record<Mode, string> = { walk: 'pieszo', scooter: 'hulajnoga', car: 'samochód' }
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places

export function multiplayer(scene: T.Scene) {
  const others = makeRemotes(scene)
  const muted = new Set<string>()
  const spoke = new Map<string, number>()
  // When each player last sent a pose from a tab in front, for picking the keeper.
  const awake = new Map<string, number>()
  const listeners: ((m: Wire, from: string) => void)[] = []
  let net: Net | undefined,
    local: Local | undefined,
    sentMode: Mode | undefined,
    sender: ReturnType<typeof setInterval> | undefined,
    fader: ReturnType<typeof setInterval> | undefined,
    lister: ReturnType<typeof setInterval> | undefined,
    typing = false

  const counter = el('online'),
    panel = el('players'),
    list = el('players-list'),
    toasts = el('toasts'),
    chat = el('chat'),
    log = el('chat-log'),
    form = el('chat-form'),
    input = el('chat-input') as HTMLInputElement
  const now = () => performance.now() / 1000

  function toast(text: string) {
    const t = document.createElement('div')
    t.className = 'toast'
    t.textContent = text
    toasts.append(t)
    while (toasts.children.length > 3) toasts.firstElementChild!.remove()
    setTimeout(() => t.remove(), 3600)
  }

  // --- Pose out ---
  function sendPose() {
    if (!net || !local) return
    const { x, y, z, yaw, mode, stride, airborne, carColor, carModel, taxi } = local
    net.send({
      type: 'pose',
      id: net.id,
      t: round(now(), 3),
      x: round(x),
      y: round(y),
      z: round(z),
      yaw: round(yaw, 3),
      mode,
      stride: round(stride),
      airborne,
      carColor: mode === 'car' ? carColor : undefined,
      carModel: mode === 'car' ? carModel : undefined,
      taxi: mode === 'car' && taxi ? true : undefined,
      // A hidden tab stops drawing frames, so it cannot keep the world going.
      away: document.hidden || undefined,
    })
  }
  document.addEventListener('visibilitychange', sendPose)

  // --- The world keeper ---
  // `current` keeps the world while it is here and awake; otherwise the host, else the lowest id.
  function keeperId(current?: string) {
    if (!net) return undefined
    const me = net.id,
      all = [{ id: me, host: net.host }, ...net.peers()]
    const up = (id: string) =>
      id === me ? !document.hidden : performance.now() - (awake.get(id) ?? -Infinity) < AWAKE_FOR
    if (current && all.some((p) => p.id === current) && up(current)) return current
    const host = all.find((p) => p.host)
    if (host && up(host.id)) return host.id
    return (
      all
        .filter((p) => up(p.id))
        .map((p) => p.id)
        .sort()[0] ?? me
    )
  }

  // --- Counter and player list ---
  const rows = new Map<
    string,
    { li: HTMLElement; name: HTMLElement; mode: HTMLElement; dist: HTMLElement; mute?: HTMLButtonElement }
  >()
  function row(id: string, me: boolean) {
    let r = rows.get(id)
    if (r) return r
    const li = document.createElement('li'),
      name = document.createElement('span'),
      mode = document.createElement('span'),
      dist = document.createElement('span')
    name.className = 'who'
    mode.className = 'doing'
    dist.className = 'away'
    li.append(name, mode, dist)
    r = { li, name, mode, dist }
    if (!me) {
      const mute = document.createElement('button')
      mute.type = 'button'
      mute.onclick = () => {
        const on = !muted.has(id)
        on ? muted.add(id) : muted.delete(id)
        others.mute(id, on)
        if (on)
          log.querySelectorAll<HTMLElement>(`li[data-id="${CSS.escape(id)}"]`).forEach((l) => l.remove())
        refresh()
      }
      li.append(mute)
      r.mute = mute
    }
    rows.set(id, r)
    return r
  }
  function refresh() {
    if (!net) return
    counter.textContent = `Online: ${1 + net.peers().length}`
    if (panel.hidden) return
    const where = new Map(others.list().map((r) => [r.id, r]))
    const here: Point | undefined = local && [local.x, local.z]
    const people = net.peers().map((p) => {
      const r = where.get(p.id)
      return { ...p, me: false, mode: r?.mode, away: r && here ? distance(here, r.pos) : undefined }
    })
    people.sort((a, b) => (a.away ?? Infinity) - (b.away ?? Infinity) || a.name.localeCompare(b.name))
    const all = [
      {
        id: net.id,
        name: net.name,
        host: net.host,
        me: true,
        mode: local?.mode,
        away: undefined as number | undefined,
      },
      ...people,
    ]
    const order: HTMLElement[] = []
    for (const p of all) {
      const r = row(p.id, p.me)
      r.name.replaceChildren(p.name + (p.me ? ' (ty)' : ''))
      if (p.host) {
        const host = document.createElement('small')
        host.textContent = 'host'
        host.title = 'Gospodarz pokoju'
        r.name.append(' ', host)
      }
      r.mode.textContent = p.mode ? doing[p.mode] : '—'
      r.dist.textContent = p.away === undefined ? (p.me ? '' : '—') : `${Math.round(p.away)} m`
      if (r.mute) {
        const on = muted.has(p.id)
        r.mute.textContent = on ? 'Odcisz' : 'Wycisz'
        r.mute.setAttribute('aria-pressed', String(on))
        r.mute.setAttribute('aria-label', `${on ? 'Odcisz' : 'Wycisz'}: ${p.name}`)
      }
      order.push(r.li)
    }
    for (const [id, r] of rows)
      if (!all.some((p) => p.id === id)) {
        r.li.remove()
        rows.delete(id)
      }
    // Only move rows that are out of place, so a click on a button is never interrupted.
    order.forEach((li, i) => list.children[i] !== li && list.insertBefore(li, list.children[i] ?? null))
  }
  function showPlayers(open: boolean) {
    panel.hidden = !open
    counter.setAttribute('aria-expanded', String(open))
    clearInterval(lister)
    if (!open) return
    refresh()
    lister = setInterval(refresh, 500)
  }

  // --- Chat ---
  function line(id: string, who: string, text: string) {
    const li = document.createElement('li'),
      name = document.createElement('b')
    li.dataset.id = id
    li.dataset.at = String(Date.now())
    name.textContent = `${who}: `
    li.append(name, document.createTextNode(text))
    log.append(li)
    while (log.children.length > CHAT_LINES) log.firstElementChild!.remove()
  }
  const fade = () => {
    for (const li of log.children as Iterable<HTMLElement>)
      li.classList.toggle('old', !typing && Date.now() - Number(li.dataset.at) > FADE_AFTER)
  }
  function openChat() {
    if (!net || typing) return
    typing = true
    form.hidden = false
    input.value = ''
    fade()
    input.focus()
  }
  function closeChat() {
    if (!typing) return
    typing = false
    form.hidden = true
    input.blur()
    el('game').focus()
    fade()
  }
  function submit() {
    if (!net) return
    const text = cleanText(input.value),
      sent = net.chat(text)
    if (sent === 'wait') return toast('Poczekaj sekundę przed kolejną wiadomością')
    if (sent === 'sent') line(net.id, net.name, text)
    closeChat()
  }
  input.addEventListener('keydown', (e) => {
    // Typing must never reach the game's own key handling.
    e.stopPropagation()
    if (e.key === 'Tab') e.preventDefault()
    else if (e.key === 'Escape') {
      e.preventDefault()
      closeChat()
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      submit()
    }
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    submit()
  })

  // --- The room ---
  function receive(m: Wire) {
    if (!net) return
    const id = String(m.id)
    const who = net.peers().find((p) => p.id === id)
    if (!who) return
    if (m.type === 'pose') {
      others.pose(who, m, now())
      if (m.away) awake.delete(id)
      else awake.set(id, performance.now())
    } else if (m.type === 'chat') {
      const text = cleanText(m.text),
        last = spoke.get(id) ?? 0
      spoke.set(id, Date.now())
      // The host already limits this; a second check costs nothing.
      if (!text || muted.has(id) || Date.now() - last < 800) return
      line(id, who.name, text)
      others.say(id, text, now())
    } else listeners.forEach((cb) => cb(m, id))
  }
  function teardown() {
    clearInterval(sender)
    clearInterval(fader)
    showPlayers(false)
    closeChat()
    others.clear()
    rows.clear()
    list.replaceChildren()
    log.replaceChildren()
    muted.clear()
    spoke.clear()
    awake.clear()
    for (const id of ['online', 'chat', 'chatBtn']) el(id).hidden = true
    net = undefined
  }
  function join(who: string, signal: AbortSignal) {
    return connect(who, 8000, signal).then(
      (room) => {
        net = room
        if (localMode()) toast('Tryb lokalny: tylko okna tej przeglądarki')
        room.onMessage(receive)
        room.onPeerJoin((p: Player) => {
          toast(`Dołącza: ${p.name}`)
          refresh()
        })
        room.onPeerLeave((p: Player) => {
          toast(`Wychodzi: ${p.name}`)
          others.remove(p.id)
          muted.delete(p.id)
          awake.delete(p.id)
          refresh()
        })
        room.onChange(refresh)
        room.onClose(() => {
          toast('Utracono połączenie z grą. Grasz sam.')
          teardown()
        })
        sender = setInterval(sendPose, SEND_EVERY)
        fader = setInterval(fade, 400)
        for (const id of ['online', 'chat', 'chatBtn']) el(id).hidden = false
        form.hidden = true
        refresh()
        return true
      },
      () => false,
    )
  }
  window.addEventListener('pagehide', () => net?.close())
  counter.addEventListener('click', () => net && showPlayers(!!panel.hidden))
  el('players-close').addEventListener('click', () => showPlayers(false))
  el('chatBtn').addEventListener('click', openChat)

  return {
    join,
    active: () => !!net,
    id: () => net?.id,
    keeperId,
    hostId: () => (net?.host ? net.id : net?.peers().find((p) => p.host)?.id),
    // Messages for town.ts: to everyone else, and from them (any type this file does not handle).
    send: (msg: { type: string; [key: string]: unknown }) => net?.send({ ...msg, id: net.id }),
    onMessage: (cb: (m: Wire, from: string) => void) => void listeners.push(cb),
    // The other players as bodies in the world, for the keeper to keep the town around them.
    bodies: () => (net ? others.list() : []),
    // The local player's latest pose: sent at 10 Hz, and at once when the mode changes.
    pose(p: Local) {
      local = p
      if (p.mode !== sentMode) {
        sentMode = p.mode
        sendPose()
      }
    },
    update(elapsed: number, dt: number, camera: T.PerspectiveCamera) {
      if (net) others.update(elapsed, dt, camera, now())
    },
    // Where the other players are, for the radar and the map.
    positions: (): Marker[] =>
      net ? others.list().map(({ pos, yaw, name, color }) => ({ pos, yaw, name, color })) : [],
    // Opens the list; false if there is no room to list.
    togglePlayers() {
      if (!net) return false
      showPlayers(!!panel.hidden)
      return !panel.hidden
    },
    playersOpen: () => !panel.hidden,
    // Returns whether anything was open, so Esc can close it before pausing.
    closePlayers() {
      if (panel.hidden) return false
      showPlayers(false)
      return true
    },
    openChat,
    closeChat,
    typing: () => typing,
  }
}

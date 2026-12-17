// Kurs dnia in the game: Piotr's offer, the run (countdown, zones, clock, path), the result screen with
// the board, the name entry and the sending. The rules live in the pure modules (kursRun, kursSubmit,
// kursBoard); this file puts them on screen and into the world. All text from the server or from other
// players goes in with textContent, never as HTML.
import * as T from 'three'
import { people } from './actors'
import { group } from './art'
import { remoteCar, steering } from './car'
import { angle, distance, land, type Point } from './geo'
import { chooseGhost, ghostLabel, motion, type GhostRun } from './ghost'
import {
  boardView,
  carName,
  formatTime,
  offerView,
  resultView,
  routeName,
  type ResultInput,
  type RowView,
} from './kursBoard'
import {
  BEAT_BAD,
  BEAT_GONE,
  BEAT_NO_BOARD,
  BEAT_OFFLINE,
  beatLink,
  challengeBanner,
  parseBeat,
  SHARE_TEXT,
  SHARE_TITLE,
  withoutBeat,
} from './kursBeat'
import { BOARD_ON, getBoard, getRun, post } from './kursNet'
import { FINISH_ZONE, KursRun, type Finished } from './kursRun'
import { routeOn, routes, START, warsaw, type CarId, type Route } from './kurs'
import {
  afterRun,
  bestToday,
  dueOnOpen,
  flush,
  kursKey,
  parseStored,
  withoutStale,
  type Board,
  type Outcome,
  type Stored,
} from './kursSubmit'
import { cleanName, NAME_MAX } from './names'
import { piotr } from './piotr'
import { taxis } from './taxis'

const el = (id: string) => document.getElementById(id)!
const lines = people.find((p) => p.name === 'Piotr')!
const START_ZONE = 3.5
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const tenths = (ms: number) => formatTime(ms).slice(0, -1) // 1:12,4
const GHOST_TINT = 0xcdeaff
// The phone's own share sheet when there is one on a touch screen; otherwise the link is copied.
const nativeShare = () => matchMedia('(pointer: coarse)').matches && typeof navigator.share === 'function'

export type KursIO = {
  // Piotr's voice: a line from `people`, read aloud.
  say(line: string): void
  ping(freq: number, volume?: number): void
  // Put the player's taxi at the start and the player at the wheel, whatever they were doing.
  place(): void
  // Out of the car, on foot beside it.
  leave(): void
  open(panel: string, focus: string): void
  close(): void
  notify(text: string, seconds?: number): void
  car(): CarId
  // The multiplayer nick the player may already have typed, to suggest a name.
  nick(): string
}

// ---- What stays on the device ----

const storage = () => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}
function randomId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Plain-http pages (a phone on the local network) have no randomUUID.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  )
}
const tuned = new URLSearchParams(location.search).has('tune')

export function kursMode(scene: T.Scene, io: KursIO) {
  let stored: Stored = parseStored(storage()?.getItem(kursKey()) ?? null)
  const persist = () => {
    try {
      storage()?.setItem(kursKey(), JSON.stringify(stored))
    } catch {
      // Not saving is better than a crash mid-run.
    }
  }
  const today = () => warsaw(Date.now()).day

  // ---- The route: the date's, unless the server says another ----
  let serverRoute: string | undefined
  const routeId = () => serverRoute ?? routeOn(today()).id
  const route = (): Route => routes.find((r) => r.id === routeId()) ?? routeOn(today())

  // ---- World: the two zones and the finish label ----
  const zones = group(scene)
  const ring = (radius: number, color: number, opacity: number) => {
    const material = new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide })
    const flat = new T.Mesh(new T.RingGeometry(radius - 0.4, radius, 64), material)
    flat.rotation.x = -Math.PI / 2
    const wall = new T.Mesh(new T.CylinderGeometry(radius, radius, 2.2, 64, 1, true), material.clone())
    ;(wall.material as T.MeshBasicMaterial).opacity = opacity * 0.2
    wall.position.y = 1.1
    const g = new T.Group()
    g.add(flat, wall)
    zones.add(g)
    return g
  }
  const finishZone = ring(FINISH_ZONE, 0xffcc13, 0.85),
    startZone = ring(START_ZONE, 0x6fe39a, 0.85)
  zones.visible = false
  const mark = document.createElement('div')
  mark.className = 'marker'
  mark.innerHTML = '<i><span>!</span></i><b></b>'
  mark.hidden = true
  el('markers').append(mark)
  const label = mark.querySelector('b')!
  const v = new T.Vector3()

  // ---- State of a run ----
  let run: KursRun | undefined,
    epoch = 0, // bumped when a run starts or the screen is left, so a late answer cannot repaint a newer one
    visits = 0,
    shownCount = -1,
    shownText = ''
  const active = () => !!run && (run.phase === 'count' || run.phase === 'go')

  // ---- The ghost: a stored run raced beside the player, drawn as a translucent car ----
  // `car` is made at the first frame after "go" and removed when the run ends or the ghost has
  // finished. `raced` outlives the car: the result screen needs to know whom the run was against.
  let ghost: { run: GhostRun; own: boolean; car?: ReturnType<typeof remoteCar> } | undefined,
    raced: { name: string; ms: number; own: boolean } | undefined
  const runs = new Map<string, GhostRun>() // by run id and time: a row's path changes when its player improves
  let challenge: GhostRun | undefined // a "Pobij mnie" run, kept for every try until the player leaves
  function dropGhost() {
    ghost?.car?.remove()
    ghost = undefined
  }
  const hudGhost = (text: string) => {
    el('kurs-hud-ghost').textContent = text
    el('kurs-hud-ghost').hidden = !text
  }
  // Finds the run to race and holds it for `r`. Late answers do nothing once the run is over.
  async function summon(r: KursRun) {
    if (challenge) {
      raced = { name: challenge.name, ms: challenge.ms, own: false }
      ghost = { run: challenge, own: false }
      return
    }
    const fresh = await pendingBoard
    if (run !== r) return
    const pick = chooseGhost(fresh ?? board, bestToday(stored, today(), r.route.id))
    if (!pick) return
    const key = `${pick.row.id}:${pick.row.ms}`
    let found = runs.get(key)
    if (!found) {
      const reply = await getRun(pick.row.id)
      if (run !== r || reply.kind !== 'ok') return
      found = reply.run
      runs.set(key, found)
    }
    if (found.route !== r.route.id) return
    raced = { name: found.name, ms: found.ms, own: pick.own }
    ghost = { run: found, own: pick.own }
    hudGhost(ghostLabel(found.name, pick.own, tenths(found.ms)))
  }
  function moveGhost(r: KursRun, dt: number) {
    if (!ghost || r.phase !== 'go') return
    const m = motion(ghost.run.samples, ghost.run.ms, r.ms)
    if (m.done) return dropGhost()
    ghost.car ??= remoteCar(scene, GHOST_TINT, taxis[ghost.run.car].model, false, true)
    const p: Point = [m.pose.x, m.pose.z]
    ghost.car.place(p, m.pose.h, land(p), m.speed, steering(m.speed, m.turn), dt)
  }

  // ---- Piotr's offer ----
  let board: Board | undefined,
    reachable = true,
    pendingBoard: Promise<Board | undefined> = Promise.resolve(undefined)
  const fetchBoard = () => (pendingBoard = getBoard(stored.player))
  function renderOffer() {
    const view = offerView({
      route: routeId(),
      best: bestToday(stored, today(), routeId()),
      board,
      reachable,
    })
    el('piotr-route').textContent = view.route
    const facts = [view.best, view.yesterday].filter((t): t is string => !!t),
      list = el('piotr-facts')
    list.replaceChildren(
      ...facts.map((t) => {
        const li = document.createElement('li')
        li.textContent = t
        return li
      }),
    )
    el('piotr-msg').textContent = view.note ?? ''
  }
  async function loadBoard() {
    const mine = ++epoch
    const b = await fetchBoard()
    if (mine !== epoch) return
    board = b
    reachable = !!b
    serverRoute = b && routes.some((r) => r.id === b.route) ? b.route : undefined
    if (!el('piotr').hidden) renderOffer()
    else if (!el('kurs-result').hidden) renderResult()
  }
  function open() {
    challenge = undefined
    serverRoute = undefined
    board = undefined
    reachable = BOARD_ON
    const line = lines.lines[visits++ % lines.lines.length]
    io.open('piotr', 'piotr-go')
    el('piotr-line').textContent = line
    renderOffer()
    io.say(line)
    void loadBoard()
  }

  // ---- The result screen ----
  type Shown = {
    result?: {
      ms: number
      car: CarId
      best: number
      improved: boolean
      route: string
      ranked: boolean
      vs?: { name: string; ms: number; own: boolean }
    }
    outcome?: Outcome
    board?: Board
    sending: boolean
    quote?: string
  }
  let shown: Shown = { sending: false }
  const needName = () => !cleanName(stored.name) && !!stored.pending
  // The run a "Pobij mnie" link would name: the player's own best of today, once the board has it.
  const shareId = () =>
    tuned || !BOARD_ON || shown.result?.ranked === false ? undefined : (shown.board ?? board)?.me?.id

  function boardRow(r: RowView) {
    const li = document.createElement('li')
    li.classList.toggle('own', r.own)
    for (const [cls, text] of [
      ['rank', `${r.rank}.`],
      ['name', r.name],
      ['car', r.car],
      ['time', r.time],
    ]) {
      const span = document.createElement('span')
      span.className = cls
      span.textContent = text
      li.append(span)
    }
    return li
  }
  function renderResult() {
    const { result } = shown,
      b = shown.board ?? board,
      input: ResultInput | undefined = result && {
        ms: result.ms,
        car: result.car,
        best: result.best,
        improved: result.improved,
        outcome: shown.outcome,
        board: shown.board,
        online: BOARD_ON,
        tuned,
        ranked: result.ranked,
        ghost: result.vs,
      },
      view = input && resultView(input)
    el('kurs-where').textContent = `Kurs dnia • ${routeName(result?.route ?? routeId())}`
    el('kurs-car').textContent = result ? view!.car : ''
    el('kurs-title').textContent = view?.headline ?? 'Tablica dnia'
    el('kurs-time').textContent = view?.time ?? ''
    el('kurs-time').hidden = !view
    el('kurs-quote').textContent = shown.quote ?? ''
    el('kurs-quote').hidden = !shown.quote
    el('kurs-lines').replaceChildren(
      ...(view?.lines ?? []).map((t) => {
        const li = document.createElement('li')
        li.textContent = t
        return li
      }),
    )
    const vs = view?.vs
    el('kurs-vs').hidden = !vs
    el('kurs-vs-text').textContent = vs?.text ?? ''
    el('kurs-vs-who').textContent = vs?.who ?? ''
    el('kurs-vs').dataset.won = String(vs?.won ?? '')
    el('kurs-today').hidden = result?.ranked === false
    el('kurs-share').textContent = nativeShare() ? 'Udostępnij' : 'Kopiuj link'
    el('kurs-share').hidden = !shareId()
    if (!shareId()) el('kurs-share-msg').textContent = ''
    el('kurs-name-form').hidden = !(result && needName())
    el('kurs-again').textContent = result ? 'Jeszcze raz' : 'Jedź trasę'
    const bv = b && boardView(b)
    el('kurs-board').replaceChildren(...(bv?.rows ?? []).map(boardRow))
    el('kurs-mine').replaceChildren(...(bv?.mine ? [boardRow(bv.mine)] : []))
    el('kurs-mine').hidden = !bv?.mine
    el('kurs-entries').textContent = bv
      ? bv.entries
      : shown.sending
        ? 'Ładuję tablicę…'
        : BOARD_ON
          ? 'Tablica jest nieosiągalna.'
          : 'Tablica jest niedostępna w tej wersji gry.'
    el('kurs-yesterday').textContent = bv?.yesterday ?? ''
    el('kurs-yesterday').hidden = !bv?.yesterday
  }

  // Sends the waiting run, if the record can name it. A 429 schedules itself again.
  let timer: ReturnType<typeof setTimeout> | undefined
  async function send() {
    if (shown.sending || !stored.pending || tuned) return
    shown.sending = true
    const sent = stored.pending
    try {
      const done = await flush(stored, post)
      if (stored.pending === sent) {
        stored = done.stored
        persist()
      }
      shown.outcome = done.outcome
      if (done.outcome?.kind === 'wait') {
        clearTimeout(timer)
        timer = setTimeout(() => void send().then(refresh), done.outcome.seconds * 1000 + 250)
      }
    } finally {
      shown.sending = false
    }
  }
  // The board as it is after the send, with the player's own row.
  async function refresh() {
    const mine = epoch
    const b = await fetchBoard()
    if (mine !== epoch) return
    shown.board = b
    if (b) board = b
    if (!el('kurs-result').hidden) renderResult()
  }
  // Piotr's word on the run, once the rank is known (or known to be out of reach).
  let reacted = false
  function react() {
    const { result } = shown
    if (reacted || !result) return
    reacted = true
    const rank = shown.outcome?.kind === 'ok' ? shown.outcome.rank : shown.board?.me?.rank,
      pool = result.improved
        ? rank && rank <= 3
          ? lines.kurs!.podium
          : lines.kurs!.record
        : lines.kurs!.slower,
      line = pool[Math.floor(Math.random() * pool.length)]
    shown.quote = line
    io.say(line)
    if (!el('kurs-result').hidden) renderResult()
  }
  async function settle() {
    if (shown.result?.ranked === false) return
    const mine = epoch
    if (!needName() && !tuned) {
      await send()
      if (mine !== epoch) return
      if (BOARD_ON) await refresh()
      if (mine !== epoch) return
    }
    react()
  }

  function finished(r: KursRun, f: Finished) {
    ++epoch
    reacted = false
    let result: Shown['result']
    const vs = raced
    // A "Pobij mnie" run on another day's route is shown, never stored or sent.
    const ranked = r.route.id === routeId()
    if (!ranked && !tuned) {
      result = { ms: f.ms, car: r.car, best: f.ms, improved: false, route: r.route.id, ranked, vs }
    } else if (tuned) {
      // ?tune changes the driving numbers: the time is shown and counts for nothing.
      const best = bestToday(stored, today(), r.route.id)
      result = {
        ms: f.ms,
        car: r.car,
        best: Math.min(best ?? f.ms, f.ms),
        improved: best === undefined || f.ms < best,
        route: r.route.id,
        ranked,
        vs,
      }
    } else {
      const after = afterRun(stored, { day: today(), route: r.route.id, car: r.car, ms: f.ms, path: f.path })
      stored = after.stored
      if (after.send && !stored.player) stored = { ...stored, player: randomId() }
      persist()
      result = {
        ms: f.ms,
        car: r.car,
        best: after.best,
        improved: after.improved,
        route: r.route.id,
        ranked,
        vs,
      }
    }
    shown = { result, sending: false }
    ;(el('kurs-name') as HTMLInputElement).value ||= cleanName(io.nick())
    renderResult()
    io.open('kurs-result', needName() ? 'kurs-name' : 'kurs-again')
    void settle()
  }
  function tooLong(r: KursRun) {
    ++epoch
    shown = { sending: false }
    renderResult()
    el('kurs-where').textContent = `Kurs dnia • ${r.route.name}`
    el('kurs-title').textContent = 'Za długo'
    const li = document.createElement('li')
    li.textContent = 'Przejazd trwał ponad 5 minut i nie mieści się na tablicy. Spróbuj jeszcze raz.'
    el('kurs-lines').replaceChildren(li)
    io.open('kurs-result', 'kurs-again')
  }

  // ---- The run ----
  function begin() {
    // The run is dropped first, so closing the panel is not read as leaving the car.
    run = undefined
    ++epoch
    clearTimeout(timer)
    dropGhost()
    raced = undefined
    io.close()
    const r = (challenge && routes.find((x) => x.id === challenge!.route)) || route()
    io.place()
    run = new KursRun(r, io.car())
    shownCount = -1
    shownText = ''
    zones.visible = true
    startZone.position.set(START[0], land(START) + 0.08, START[1])
    finishZone.position.set(r.to[0], land(r.to) + 0.08, r.to[1])
    el('kurs-hud').hidden = el('taxi-nav').hidden = false
    el('kurs-hud-route').textContent = `Kurs dnia • ${r.name}`
    el('kurs-hud-state').textContent = carName(run.car)
    el('kurs-hud-time').textContent = '0:00,0'
    hudGhost(challenge ? challengeBanner(challenge.name, tenths(challenge.ms)) : '')
    void summon(run)
  }
  function hideRun() {
    dropGhost()
    zones.visible = false
    mark.hidden = true
    el('kurs-count').hidden = el('kurs-hud').hidden = el('taxi-nav').hidden = true
  }
  function stop() {
    run = undefined
    challenge = undefined
    ++epoch
    hideRun()
  }

  function update(c: { pos: Point; yaw: number; carYaw: number; camera: T.Camera; t: number }, dt: number) {
    if (!run) return
    const r = run
    if (active()) {
      const phase = r.update(dt, { x: c.pos[0], z: c.pos[1], h: c.carYaw })
      if (phase === 'go') io.ping(880, 0.5)
      else if (phase === 'done') {
        io.ping(1040, 0.5)
        hideRun()
        finished(r, r.finished!)
        return
      } else if (phase === 'long') {
        hideRun()
        tooLong(r)
        return
      }
    }
    moveGhost(r, dt)
    if (!active()) return
    // The countdown and the clock.
    const big = el('kurs-count')
    if (r.phase === 'count') {
      if (r.count !== shownCount) {
        shownCount = r.count
        big.textContent = String(r.count)
        io.ping(440, 0.4)
      }
      big.hidden = false
    } else if (r.flashing) {
      big.textContent = 'JEDŹ!'
      big.hidden = false
    } else big.hidden = true
    const text = tenths(r.ms)
    if (text !== shownText) {
      shownText = text
      el('kurs-hud-time').textContent = text
    }
    // The arrow and the label over the finish.
    const to = r.route.to,
      m = Math.round(distance(c.pos, to))
    el('taxi-dist').textContent = `${m} m`
    const rel = wrap(angle(c.pos, to) - c.yaw)
    el('taxi-arrow').style.transform = `rotate(${-rel}rad)`
    label.textContent = `Meta • ${m} m`
    v.set(to[0], land(to) + 3, to[1]).project(c.camera)
    mark.hidden = v.z > 1 || v.z < 0 || Math.abs(v.x) > 1
    if (!mark.hidden) {
      mark.style.left = (1 + v.x) * 50 + '%'
      mark.style.top = `calc(${(1 - v.y) * 50}% + ${Math.sin(c.t * 2.4) * 3}px)`
    }
  }

  // ---- First visit: a hint when the player first comes near Piotr ----
  function near(p: Point, onFoot: boolean) {
    if (stored.hinted || !onFoot || run || distance(p, piotr.at) > 24) return
    stored = { ...stored, hinted: true }
    persist()
    io.notify('Piotr siedzi na ławce przy Lelewela. Zagadaj do niego: Kurs dnia, jedna trasa dziennie.', 6)
  }

  // ---- Buttons ----
  el('piotr-go').onclick = begin
  el('piotr-close').onclick = () => io.close()
  el('piotr-board').onclick = () => {
    const mine = ++epoch
    shown = { sending: false, board }
    renderResult()
    io.open('kurs-result', 'kurs-again')
    void fetchBoard().then((b) => {
      if (mine !== epoch) return
      shown.board = b
      if (b) board = b
      renderResult()
    })
  }
  el('kurs-again').onclick = begin
  el('kurs-share').onclick = async () => {
    const id = shareId(),
      msg = el('kurs-share-msg')
    if (!id) return
    const url = beatLink(location.href, import.meta.env.BASE_URL, id)
    msg.textContent = ''
    if (nativeShare()) {
      try {
        await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      msg.textContent = 'Link skopiowany. Wyślij go znajomym.'
    } catch {
      msg.textContent = `Skopiuj ręcznie: ${url}`
    }
  }
  el('kurs-close').onclick = () => io.close()
  el('kurs-restart').onclick = begin
  el('kurs-quit').onclick = () => {
    stop()
    io.leave()
  }
  const form = el('kurs-name-form') as HTMLFormElement,
    input = el('kurs-name') as HTMLInputElement
  input.maxLength = NAME_MAX
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = cleanName(input.value)
    if (!name) {
      el('kurs-name-msg').textContent = 'Wpisz imię, żeby wejść na tablicę.'
      return
    }
    el('kurs-name-msg').textContent = ''
    stored = { ...stored, name }
    persist()
    renderResult()
    void settle()
  }

  // The game's own `close()` calls this: leaving a result screen leaves the car too.
  function closed() {
    if (run && (run.phase === 'done' || run.phase === 'long')) {
      run = undefined
      challenge = undefined
      ++epoch
      hideRun()
      io.leave()
    }
  }

  // When the game opens: a run that could not be sent last time, if it is from today, goes now.
  stored = withoutStale(stored, today())
  if (dueOnOpen(stored, today()) && !tuned) void send().then(() => persist())

  // A "Pobij mnie" address. The run it names starts loading at once (while the start panel is still up);
  // `start` waits for it, then goes straight to the countdown on that run's route, or says why not and
  // leaves the game as it is. Either way the address is cleaned, so a reload starts normally.
  function link(search: string) {
    const beat = parseBeat(search)
    if (beat.kind === 'none') return undefined
    // The run to race, or the sentence that says why there is none.
    const load = async (): Promise<GhostRun | string> => {
      if (beat.kind !== 'id') return BEAT_BAD
      if (!BOARD_ON) return BEAT_NO_BOARD
      const got = await getRun(beat.id)
      if (got.kind === 'gone') return BEAT_GONE
      if (got.kind === 'offline' || !routes.some((r) => r.id === got.run.route)) return BEAT_OFFLINE
      return got.run
    }
    const loading = load()
    return {
      async start() {
        try {
          history.replaceState(history.state, '', withoutBeat(location.href))
        } catch {
          // The address stays as it is; harmless.
        }
        const slow = setTimeout(() => io.notify('Wczytuję wyzwanie „Pobij mnie”…', 4), 700)
        const got = await loading
        clearTimeout(slow)
        if (run) return
        if (typeof got === 'string') return io.notify(got, 7)
        challenge = got
        begin()
      },
    }
  }

  return {
    link,
    open,
    stop,
    update,
    near,
    closed,
    active,
    // A run is on screen in any phase, up to the result being closed.
    busy: () => !!run,
    restart: begin,
    // The car is held on the line while the numbers count down.
    frozen: () => run?.phase === 'count',
    target: (): Point | null => (active() ? run!.route.to : null),
  }
}

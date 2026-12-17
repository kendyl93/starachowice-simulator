import * as T from 'three'
import { character } from './actors'
import { group } from './art'
import { effectivePar, finishRide, tipFor } from './boosts'
import { fare as fareFor, par as parFor } from './fares'
import { angle, canMove, distance, estateStart, land, map, offset, type Point } from './geo'
import { kamil } from './kamil'
import { spots } from './kurs'
import { nextGoal, persist, prices, save } from './save'
import type { speech, Speaker } from './speech'
import { taxis } from './taxis'

type Place = { name: string; at: Point; ask: string }
// Real places on the map, each right on a street a car can reach.
const places: Place[] = [
  { name: 'Lelewela', at: spots.lelewela, ask: 'Na Lelewela, pod blok! Tylko bez szaleństw na zakrętach.' },
  {
    name: 'Wysockiego',
    at: estateStart,
    ask: 'Na Wysockiego, proszę! Zakupy ciążą, a to dopiero poniedziałek.',
  },
  {
    name: 'Galaktyka 2',
    at: spots.galaktyka,
    ask: 'Na Prądzyńskiego, pod Galaktykę! Pizza sama się nie zje.',
  },
  {
    name: 'Kościół MBNP',
    at: spots.kosciol,
    ask: 'Pod kościół Matki Bożej, na Jana Pawła. Zdążę przed dzwonami?',
  },
  { name: 'Lubianka', at: spots.lubianka, ask: 'Nad Lubiankę, do budek z frytkami! Daleko, ale warto.' },
]
// Residents who can hail a cab: Mirek, Zbyszek, Ola, Heniek, Basia, Bartek, Jadzia. Kamil has no voice yet.
const riders = [1, 2, 3, 4, 5, 6, 7]
const thanks = ['Miłego dnia życzę!', 'Kłaniam się! Pozdrowienia dla mamy.']
const errands = [
  { item: 'chleb', cost: 4 },
  { item: 'mleko', cost: 5 },
  { item: 'bułki', cost: 6 },
  { item: 'ser', cost: 7 },
  { item: 'masło', cost: 8 },
  { item: 'jajka', cost: 9 },
]

const PICKUP_RANGE = 8,
  ZONE = 6.5,
  STOPPED = 1.5,
  PAUSE = 4.5,
  HINT_PAUSE = 8,
  ERRAND_SHARE = 0.25,
  ERRAND_CLEARANCE = 100,
  DWELL = 1,
  BANNER = 3,
  SHOP_HINT_CASH = 40
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const el = (id: string) => document.getElementById(id)!

type Errand = { item: string; cost: number; fronted: number }
type Ride = { to: Place; rider: number; fare: number; par: number; errand?: Errand }
type Ctx = {
  pos: Point
  floor: number
  speed: number
  yaw: number
  carYaw: number
  camera: T.Camera
  t: number
}

// A taxi job: someone waves from the kerb, you stop, take them to a named place, get paid.
export function taxi(scene: T.Scene, chatter: ReturnType<typeof speech>) {
  const errandFlag = new URLSearchParams(location.search).has('errand')
  const bodies = new Map<number, ReturnType<typeof character>>()
  const body = (id: number) => {
    if (!bodies.has(id)) bodies.set(id, character(scene, id))
    return bodies.get(id)!
  }
  const gold = new T.MeshBasicMaterial({
    color: 0xffcc13,
    transparent: true,
    opacity: 0.85,
    side: T.DoubleSide,
  })
  const zone = group(scene)
  const ring = new T.Mesh(new T.RingGeometry(ZONE - 0.4, ZONE, 64), gold)
  ring.rotation.x = -Math.PI / 2
  zone.add(ring)
  const wall = new T.Mesh(new T.CylinderGeometry(ZONE, ZONE, 2.2, 64, 1, true), gold.clone())
  wall.material.opacity = 0.16
  wall.position.y = 1.1
  zone.add(wall)
  zone.visible = false

  const mark = document.createElement('div')
  mark.className = 'marker'
  mark.innerHTML = '<i><span>!</span></i><b></b>'
  mark.hidden = true
  el('markers').append(mark)
  const label = mark.querySelector('b')!

  const speaker: Speaker = { pos: [0, 0], floor: 0, voice: 0 }
  const v = new T.Vector3()
  let on = false,
    state: 'wait' | 'stop' | 'ride' | 'paid' = 'wait',
    ride: Ride,
    pickup: Point = [0, 0],
    kerb: Point = [0, 0],
    lastDrop = -1,
    rides = 0,
    earned = 0,
    pause = PAUSE,
    since = 0,
    clockStart = 0,
    paidAt = 0,
    dwell = 0,
    bannerUntil = 0,
    shown: ReturnType<typeof character> | undefined

  // Where a person can stand: at the edge of the carriageway, square to the nearest street.
  function curb(at: Point): Point {
    let nearest = Infinity,
      along = 0
    for (const { p } of map.roads)
      for (let i = 1; i < p.length; i++) {
        const [a, b] = [p[i - 1], p[i]],
          len = distance(a, b) || 1,
          t = Math.max(
            0,
            Math.min(1, ((at[0] - a[0]) * (b[0] - a[0]) + (at[1] - a[1]) * (b[1] - a[1])) / len ** 2),
          ),
          d = distance(at, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
        if (d < nearest) [nearest, along] = [d, angle(a, b)]
      }
    return [2.6, -2.6].map((x) => offset(at, along, x, 0)).find((q) => canMove(q)) ?? at
  }
  function pose(who: ReturnType<typeof character>, p: Point, face: number, t: number, wave: boolean) {
    who.root.visible = true
    who.root.position.set(p[0], land(p) + 0.03, p[1])
    who.root.rotation.y = face
    who.animate(t, 0, 0, false, false, false, wave)
  }
  function hide() {
    if (shown) shown.root.visible = false
    shown = undefined
  }

  function next(from: Point) {
    const byDistance = places.map((p, i) => ({ p, i, d: distance(from, p.at) })).sort((a, b) => a.d - b.d)
    const near = byDistance.filter(({ d, i }) => d > 90 && d < 700 && i !== lastDrop)
    const here = near.length
      ? rides
        ? near[Math.floor(Math.random() * near.length)]
        : near[0]
      : byDistance[0]
    const long = places.length - 1
    const far = rides >= 2 && here.i !== long && Math.random() < 0.25
    const targets = places
      .map((_, i) => i)
      .filter((i) => i !== here.i && (far ? i === long : i !== long || here.i === long))
    const clear = (p: Place) => distance(p.at, kamil.stop) > ERRAND_CLEARANCE,
      stopTargets = targets.filter((i) => clear(places[i])),
      wanted = errandFlag || (rides > 0 && Math.random() < ERRAND_SHARE),
      errand = wanted && clear(here.p) && stopTargets.length > 0,
      pool = errand ? stopTargets : targets,
      there = places[pool[Math.floor(Math.random() * pool.length)]],
      length = distance(here.p.at, there.at),
      route = errand ? distance(here.p.at, kamil.stop) + distance(kamil.stop, there.at) : length
    ride = {
      to: there,
      rider: riders[Math.floor(Math.random() * riders.length)],
      fare: fareFor(length, errand),
      par: parFor(route, errand),
      errand: errand ? { ...errands[Math.floor(Math.random() * errands.length)], fronted: 0 } : undefined,
    }
    kerb = curb(here.p.at)
    pickup = here.p.at
    speaker.voice = ride.rider
    speaker.aboard = false
    state = 'wait'
    since = 0
  }

  function board(p: Point, floor: number) {
    state = ride.errand ? 'stop' : 'ride'
    clockStart = since
    dwell = 0
    hide()
    speaker.pos = p
    speaker.floor = floor
    speaker.aboard = true
    void chatter.say(
      speaker,
      ride.errand ? `Zatrzymaj się u Kamila na Lelewela i kup mi ${ride.errand.item}.` : ride.to.ask,
      0,
    )
  }

  function buyErrand(t: number) {
    const errand = ride.errand!
    errand.fronted = Math.min(errand.cost, save.cash)
    save.cash -= errand.fronted
    persist()
    state = 'ride'
    bannerUntil = t + BANNER
    const banner = el('taxi-result')
    banner.innerHTML = `<b>Kupione: ${errand.item}</b><span>${errand.cost} zł. Pasażer odda przy wysiadce.</span>`
    banner.hidden = false
    void chatter.say(speaker, ride.to.ask, 0)
  }

  function pay(t: number, p: Point, carYaw: number) {
    const taken = since - clockStart,
      par = effectivePar(ride.par, save),
      tip = tipFor(save, ride.fare, taken, ride.par),
      doubled = save.kawa > 0 && tip > 0,
      refund = ride.errand?.fronted ?? 0
    earned = ride.fare + tip + refund
    save.cash += earned
    finishRide(save)
    rides++
    lastDrop = places.indexOf(ride.to)
    state = 'paid'
    paidAt = t
    const side = [2.6, -2.6].map((x) => offset(p, carYaw, x, 0)).find((q) => canMove(q)) ?? p
    shown = body(ride.rider)
    kerb = side
    speaker.floor = land(side)
    speaker.pos = side
    speaker.aboard = false
    const line = thanks[Math.floor(Math.random() * thanks.length)]
    void chatter.say(speaker, line, 0.9)
    const banner = el('taxi-result')
    banner.innerHTML =
      `<b>Kurs ${ride.fare} zł</b>` +
      (tip
        ? `<span>+ ${tip} zł napiwku za szybką jazdę (${clock(taken)})${doubled ? ' • Kawa ×2' : ''}</span>`
        : `<span>Bez napiwku: ${clock(taken)}. Szybciej niż ${clock(par)} dostaniesz napiwek.</span>`) +
      (refund ? `<span>+ ${refund} zł zwrotu za ${ride.errand!.item}</span>` : '')
    // The first paid ride, once ever: where the next taxi is sold.
    const want = nextGoal(save)
    pause = PAUSE
    const hints: string[] = []
    if (want && !save.hinted) {
      save.hinted = true
      hints.push(`W komisie na Jeleniej: ${taxis[want].lower} za ${prices[want]} zł.`)
    } else if (save.cash >= SHOP_HINT_CASH && !save.shopHinted) {
      save.shopHinted = true
      hints.push('Kamil na Lelewela sprzedaje kawę: podwójne napiwki przez 3 kursy.')
    }
    for (const text of hints) {
      pause = HINT_PAUSE
      const hint = document.createElement('span')
      hint.textContent = text
      banner.append(hint)
    }
    persist()
    banner.hidden = false
  }

  function start(p: Point) {
    on = true
    el('taxi').hidden = false
    el('taxi-nav').hidden = false
    next(p)
  }
  function stop() {
    if (!on) return
    on = false
    bannerUntil = 0
    if (state === 'ride' && ride.errand?.fronted) {
      save.cash += ride.errand.fronted
      ride.errand.fronted = 0
      persist()
    }
    hide()
    zone.visible = mark.hidden = true
    chatter.hush()
    for (const id of ['taxi', 'taxi-nav', 'taxi-result']) el(id).hidden = true
  }

  function update(c: Ctx, dt: number) {
    if (!on) return
    const stopped = Math.abs(c.speed) < STOPPED
    if (state !== 'paid') since += dt
    let goal: Point = pickup
    if (state === 'ride' || state === 'stop') {
      goal = state === 'stop' ? kamil.stop : ride.to.at
      speaker.pos = c.pos
      speaker.floor = c.floor
    }
    if (bannerUntil && c.t > bannerUntil && state !== 'paid') {
      el('taxi-result').hidden = true
      bannerUntil = 0
    }
    if (state === 'wait') {
      pose(body(ride.rider), kerb, angle(kerb, pickup), c.t, true)
      shown = body(ride.rider)
      goal = kerb
      if (stopped && distance(c.pos, kerb) < PICKUP_RANGE) board(c.pos, c.floor)
    } else if (state === 'stop') {
      dwell = stopped && distance(c.pos, goal) < ZONE ? dwell + dt : 0
      if (dwell > DWELL) buyErrand(c.t)
    } else if (state === 'ride') {
      if (stopped && distance(c.pos, goal) < ZONE) pay(c.t, c.pos, c.carYaw)
    } else {
      pose(body(ride.rider), kerb, angle(kerb, c.pos), c.t, false)
      speaker.pos = kerb
      if (c.t - paidAt > pause) {
        hide()
        el('taxi-result').hidden = true
        next(c.pos)
      }
    }
    const active = state !== 'paid'
    zone.visible = active
    if (active) zone.position.set(goal[0], land(goal) + 0.08, goal[1])
    const m = Math.round(distance(c.pos, goal))
    // Panel and arrow.
    el('taxi-cash').textContent = `${save.cash} zł`
    const want = nextGoal(save)
    el('taxi-goal').hidden = !want
    if (want)
      el('taxi-goal').textContent =
        `Do ${taxis[want].to}: ${save.cash} / ${prices[want]} zł` +
        (save.cash >= prices[want] ? ' • jedź do komisu na Jeleniej!' : '')
    if (state === 'wait') {
      el('taxi-state').textContent = 'Wolny'
      el('taxi-to').textContent = 'Pasażer macha do ciebie'
      el('taxi-time').textContent = `Zatrzymaj się przy nim • ${m} m`
    } else if (state === 'ride' || state === 'stop') {
      const taken = since - clockStart,
        left = effectivePar(ride.par, save) - taken,
        tipClock = `${clock(taken)}  •  ${left > 0 ? `napiwek jeszcze ${clock(left)}` : 'bez napiwku'}`
      el('taxi-state').textContent = state === 'stop' ? 'Zakupy' : 'Kurs'
      el('taxi-to').textContent = state === 'stop' ? `U Kamila: ${ride.errand!.item}` : `Do: ${ride.to.name}`
      el('taxi-time').textContent =
        state === 'stop'
          ? `Potem: ${ride.to.name}  •  ${left > 0 ? `napiwek ${clock(left)}` : 'bez napiwku'}`
          : tipClock
    } else {
      el('taxi-state').textContent = 'Zapłacone'
      el('taxi-to').textContent = `Razem +${earned} zł`
      el('taxi-time').textContent = 'Zaraz kolejny pasażer…'
    }
    el('taxi-nav').hidden = !active
    if (active) {
      const rel = wrap(angle(c.pos, goal) - c.yaw)
      el('taxi-arrow').style.transform = `rotate(${-rel}rad)`
      el('taxi-dist').textContent = `${m} m`
    }
    // World marker above the target.
    label.textContent =
      state === 'wait' ? `Pasażer • ${m} m` : `${state === 'stop' ? 'Sklep u Kamila' : ride.to.name} • ${m} m`
    v.set(goal[0], land(goal) + 3, goal[1]).project(c.camera)
    mark.hidden = !active || v.z > 1 || v.z < 0 || Math.abs(v.x) > 1
    if (!mark.hidden) {
      mark.style.left = (1 + v.x) * 50 + '%'
      mark.style.top = `calc(${(1 - v.y) * 50}% + ${Math.sin(c.t * 2.4) * 3}px)`
    }
  }

  return {
    start,
    stop,
    update,
    active: () => on,
    target: (): Point | null =>
      on && state !== 'paid' ? (state === 'wait' ? kerb : state === 'stop' ? kamil.stop : ride.to.at) : null,
  }
}

import * as T from 'three'
import { character } from './actors'
import { group } from './art'
import { angle, canMove, distance, estateStart, land, map, offset, type Point } from './geo'
import { nextGoal, persist, prices, save } from './save'
import type { speech, Speaker } from './speech'
import { taxis } from './taxis'

type Place = { name: string; at: Point; ask: string }
// Real places on the map, each right on a street a car can reach.
const places: Place[] = [
  { name: 'Lelewela', at: [1226, -947], ask: 'Na Lelewela, pod blok! Tylko bez szaleństw na zakrętach.' },
  {
    name: 'Wysockiego',
    at: estateStart,
    ask: 'Na Wysockiego, proszę! Zakupy ciążą, a to dopiero poniedziałek.',
  },
  { name: 'Galaktyka 2', at: [1002, -1169], ask: 'Na Prądzyńskiego, pod Galaktykę! Pizza sama się nie zje.' },
  {
    name: 'Kościół MBNP',
    at: [971, -970],
    ask: 'Pod kościół Matki Bożej, na Jana Pawła. Zdążę przed dzwonami?',
  },
  { name: 'Lubianka', at: [-197.6, -94], ask: 'Nad Lubiankę, do budek z frytkami! Daleko, ale warto.' },
]
// Residents who can hail a cab: Mirek, Zbyszek, Ola, Heniek, Basia, Bartek, Jadzia. Kamil has no voice yet.
const riders = [1, 2, 3, 4, 5, 6, 7]
const thanks = ['Miłego dnia życzę!', 'Kłaniam się! Pozdrowienia dla mamy.']

const PICKUP_RANGE = 8,
  ZONE = 6.5,
  STOPPED = 1.5,
  PAUSE = 4.5,
  HINT_PAUSE = 8
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const el = (id: string) => document.getElementById(id)!

type Ride = { to: Place; rider: number; fare: number; par: number }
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
    state: 'wait' | 'ride' | 'paid' = 'wait',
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
    const there = places[targets[Math.floor(Math.random() * targets.length)]]
    const length = distance(here.p.at, there.at)
    ride = {
      to: there,
      rider: riders[Math.floor(Math.random() * riders.length)],
      fare: Math.round(6 + length * 0.045),
      par: (length * 1.35) / 14 + 10,
    }
    kerb = curb(here.p.at)
    pickup = here.p.at
    speaker.voice = ride.rider
    state = 'wait'
    since = 0
  }

  function board(p: Point, floor: number) {
    state = 'ride'
    clockStart = since
    hide()
    speaker.pos = p
    speaker.floor = floor
    void chatter.say(speaker, ride.to.ask, 0)
  }

  function pay(t: number, p: Point, carYaw: number) {
    const taken = since - clockStart
    const tip = taken < ride.par ? Math.max(1, Math.round(ride.fare * 0.6 * (1 - taken / ride.par))) : 0
    earned = ride.fare + tip
    save.cash += earned
    rides++
    lastDrop = places.indexOf(ride.to)
    state = 'paid'
    paidAt = t
    const side = [2.6, -2.6].map((x) => offset(p, carYaw, x, 0)).find((q) => canMove(q)) ?? p
    shown = body(ride.rider)
    kerb = side
    speaker.floor = land(side)
    speaker.pos = side
    const line = thanks[Math.floor(Math.random() * thanks.length)]
    void chatter.say(speaker, line, 0.9)
    const banner = el('taxi-result')
    banner.innerHTML =
      `<b>Kurs ${ride.fare} zł</b>` +
      (tip
        ? `<span>+ ${tip} zł napiwku za szybką jazdę (${clock(taken)})</span>`
        : `<span>Bez napiwku: ${clock(taken)}. Szybciej niż ${clock(ride.par)} dostaniesz napiwek.</span>`)
    // The first paid ride, once ever: where the next taxi is sold.
    const want = nextGoal(save)
    pause = PAUSE
    if (want && !save.hinted) {
      save.hinted = true
      pause = HINT_PAUSE
      const hint = document.createElement('span')
      hint.textContent = `W komisie na Jeleniej: ${taxis[want].lower} za ${prices[want]} zł.`
      banner.append(hint)
    }
    persist()
    banner.hidden = false
  }

  function start(p: Point) {
    on = true
    el('quest').hidden = true
    el('taxi').hidden = false
    el('taxi-nav').hidden = false
    next(p)
  }
  function stop() {
    if (!on) return
    on = false
    hide()
    zone.visible = mark.hidden = true
    chatter.hush()
    for (const id of ['taxi', 'taxi-nav', 'taxi-result']) el(id).hidden = true
    el('quest').hidden = false
  }

  function update(c: Ctx, dt: number) {
    if (!on) return
    const stopped = Math.abs(c.speed) < STOPPED
    if (state !== 'paid') since += dt
    let goal: Point = pickup
    if (state === 'ride') {
      goal = ride.to.at
      speaker.pos = c.pos
      speaker.floor = c.floor
    }
    if (state === 'wait') {
      pose(body(ride.rider), kerb, angle(kerb, pickup), c.t, true)
      shown = body(ride.rider)
      goal = kerb
      if (stopped && distance(c.pos, kerb) < PICKUP_RANGE) board(c.pos, c.floor)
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
    } else if (state === 'ride') {
      const taken = since - clockStart,
        left = ride.par - taken
      el('taxi-state').textContent = 'Kurs'
      el('taxi-to').textContent = `Do: ${ride.to.name}`
      el('taxi-time').textContent =
        `${clock(taken)}  •  ${left > 0 ? `napiwek jeszcze ${clock(left)}` : 'bez napiwku'}`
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
    label.textContent = state === 'wait' ? `Pasażer • ${m} m` : `${ride.to.name} • ${m} m`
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
    target: (): Point | null => (on && state !== 'paid' ? (state === 'wait' ? kerb : ride.to.at) : null),
  }
}

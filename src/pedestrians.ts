import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { character, people } from './actors'
import { fling, fly, gap, KNOCK, type Fling } from './car'
import {
  angle,
  boundary,
  distance,
  elevation,
  inWater,
  land,
  map,
  movers,
  nearPath,
  offset,
  seats,
  solid,
  woodenDeck,
  type Point,
} from './geo'
import { piotr, taken } from './piotr'
import type { Speaker, speech } from './speech'
import { otherVoice } from './voices'
import type { Pose, traffic } from './traffic'

// Everyday small talk between residents, 2–4 lines, speakers alternating.
export const exchanges = [
  [
    'Dzień dobry! Ale dziś słońce przygrzewa.',
    'Dzień dobry. Oby tak do niedzieli, bo pranie wisi na balkonie.',
    'W radiu mówili, że od środy ma się ochłodzić.',
    'To trzeba korzystać, póki jest.',
  ],
  [
    'W warzywniaku znowu wszystko podrożało.',
    'Wszystko idzie w górę. Tylko emerytura stoi w miejscu.',
    'Ano. Trzeba na promocje polować.',
  ],
  [
    'Nad zalewem teraz pięknie, odkąd port zrobili.',
    'Prawda? Wieczorem aż miło się przejść po molo.',
    'Tylko w weekend ludzi tyle, że szpilki nie wetkniesz.',
  ],
  [
    'Jak tam wnuki? Rosną?',
    'Jak na drożdżach! Starszy już do pierwszej klasy chodzi.',
    'A pamiętam, jak jeszcze w wózku jeździł.',
    'No właśnie. Człowiek nawet nie wie, kiedy to leci.',
  ],
  [
    'Jak tam kolano? Lepiej?',
    'Trochę lepiej. Doktor kazał dużo chodzić, to chodzę.',
    'I dobrze. Ruch to zdrowie.',
    'Tylko schody na czwarte piętro dalej dają w kość.',
  ],
  [
    'Na którą w niedzielę do kościoła?',
    'Na dziesiątą, jak zawsze. O tej porze kazanie krótsze.',
    'To widzimy się pod kościołem.',
  ],
  [
    'Spółdzielnia wreszcie ławki pod blokiem pomalowała.',
    'No nareszcie. Stare to już same drzazgi miały.',
    'Teraz jeszcze by tę dziurę na parkingu załatali.',
    'Oj, na to chyba do wiosny poczekamy.',
  ],
  [
    'Podobno w zalewie szczupaki biorą.',
    'Zbyszek mówił, że od tygodnia nic nie złowił.',
    'Bo Zbyszek więcej gada, niż łowi.',
  ],
  [
    'Autobus do centrum dalej co pół godziny?',
    'Co pół godziny, a w niedzielę to i co godzinę.',
    'To się chyba pieszo przejdę. Zdrowiej.',
  ],
  [
    'Chmury idą od Wąchocka. Będzie lało.',
    'Ojej, a parasol w domu został.',
    'To trzeba się pospieszyć. Do zobaczenia!',
  ],
  [
    'Na molo nowa budka z lodami stoi.',
    'Te pistacjowe podobno najlepsze.',
    'To w niedzielę z wnukami pójdzie się sprawdzić.',
  ],
  ['Star w niedzielę gra u siebie?', 'Gra. Może tym razem wygrają.', 'Co tydzień to samo mówimy.'],
  [
    'Pomidory na działce w tym roku obrodziły.',
    'U mnie też. Nie ma komu dawać.',
    'To proszę przynieść, chętnie wezmę na przetwory.',
  ],
  [
    'Do przychodni to się teraz nie można dodzwonić.',
    'Mnie się udało za dwudziestym razem.',
    'To i tak szczęście.',
  ],
  [
    'W niedzielę odpust przy kościele.',
    'Wiem, wnuczek już o watę cukrową pyta.',
    'Bez obwarzanka z odpustu to nie ma lata.',
  ],
  [
    'Słychać, że nasz blok będą ocieplać.',
    'Najwyższy czas. Zimą to w kuchni szron na oknie.',
    'Byle przed zimą skończyli, a nie w grudniu z rusztowaniami.',
  ],
  // Work in town: who employs whom, from the Star truck works to today's plants.
  [
    'Za Stara to pół miasta w fabryce robiło.',
    'Ponad dwadzieścia tysięcy ludzi! Rano autobusy pełne robotników.',
    'A teraz w tej fabryce autobusy robią, zamiast ciężarówek.',
    'Świat się kręci. Byle robota była.',
  ],
  [
    'Podobno w fabryce MAN szukają spawaczy.',
    'Mój zięć już złożył papiery. Szkielety autobusów by spawał.',
    'To niech się trzyma. Blisko domu, nie trzeba nigdzie jeździć.',
  ],
  [
    'W telewizji mówili, że nasze elektryczne autobusy jeżdżą po całej Europie.',
    'A jak! Prosto z fabryki MAN w Starachowicach.',
    'I pomyśleć, że kiedyś stąd tylko Stary wyjeżdżały.',
  ],
  [
    'Wnuczka skończyła studia i zostaje w Krakowie.',
    'U mnie syn w Warszawie. Mówi, że tam więcej płacą.',
    'Wszyscy młodzi wyjeżdżają. Tylko na święta pociągi pełne.',
    'Ano. A my tu z kotem zostajemy.',
  ],
  [
    'Na którą zmianę dziś idziesz?',
    'Na drugą, od czternastej. Do strefy autobusem pojadę.',
    'Dobrze, że miejskie autobusy teraz za darmo.',
    'No, przynajmniej na bilet nie wydaję.',
  ],
  [
    'Łazienkę remontuję. Płytki z Cerradu, prosto z Radomskiej.',
    'Swoje, starachowickie! A wannę skąd?',
    'Z Cersanitu. Też od nas, to po co daleko szukać.',
  ],
  [
    'Córka dostała pracę w szpitalu, na pielęgniarkę.',
    'O, gratulacje! Pielęgniarki zawsze potrzebne.',
    'Tylko te nocne dyżury… Ale ona to lubi.',
  ],
]

// MAX walkers around each player, CROWD in all however many players there are.
const MAX = 16,
  CROWD = 40,
  RADIUS = 60,
  EARSHOT = 25
const paths = new Set(['footway', 'path', 'pedestrian', 'track', 'cycleway'])
const streets = new Set([
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
])
const jackets = [
  0x8a3b3b, 0x3c5a7a, 0x5b6b3a, 0x7a5a8a, 0xc08a3a, 0x2f4f4f, 0x9a6a4a, 0x46607a, 0xb85a5a, 0x6a7a8a,
  0x3a3a48, 0xd0c4a8, 0x4f7f6a, 0xa04870,
]
const pants = [0x322f31, 0x36445a, 0x4a4238, 0x2a3440, 0x5a5a5a, 0x6b5a46]
const hairs = [0x251d1a, 0x4a3426, 0x6b4a2e, 0x1a1414, 0x9a6a3a, 0x3a2a20, 0xb08850]
const greys = [0x8c8278, 0xb2a798, 0xc8c2ba, 0x6b6058]
const skins = [0xe3b89c, 0xd9a888, 0xd2a07f, 0xc99070, 0xe8c2a8, 0xb98060]
const shoes = [0x191b1a, 0x191b1a, 0x4a3426, 0x6b5a46, 0xe8e4da]
// Said once back on their feet after the player's car knocked them over.
export const annoyed = ['Ej!', 'Uważaj, panie!', 'Gdzie pan patrzy?!', 'No żesz…', 'Prawo jazdy z chipsów?']
// Flight, then a moment lying on the back, then up again. `tilt` tips the body over.
type Knock = { f: Fling; from: Point; lie: number; tilt: number }
const any = <V>(list: V[]) => list[Math.floor(Math.random() * list.length)]
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const norm = (x: number, z: number): Point => {
  const l = Math.hypot(x, z) || 1
  return [x / l, z / l]
}
const clear = (p: Point) => !boundary(p) && !inWater(p) && !woodenDeck(p) && !solid(p, 0.22)
function line(a: Point, b: Point, step = 0.6) {
  const n = Math.max(1, Math.ceil(distance(a, b) / step))
  for (let i = 0; i <= n; i++)
    if (!clear([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false
  return true
}

// Footways and paths are walked 0.45 m right of centre so walkers pass each
// other; streets on a sidewalk strip beyond the kerb. Each side is checked on
// first use; `sides` lists the clear ones, +1 being right of a→b.
type Link = { a: Point; b: Point; u: number; v: number; off: number; road: boolean; sides?: number[] }
type Edge = { to: number; link: Link }
function graph() {
  const nodes: { p: Point; next: Edge[] }[] = [],
    ids = new Map<string, number>(),
    links: Link[] = []
  const id = (p: Point) => {
    if (!ids.has(String(p))) ids.set(String(p), nodes.push({ p, next: [] }) - 1)
    return ids.get(String(p))!
  }
  for (const { p, kind, name, width } of map.roads) {
    const road = streets.has(kind)
    if (!road && !paths.has(kind)) continue
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i]
      if (distance(a, b) < 0.2 || boundary(a) || boundary(b)) continue
      const link: Link = { a, b, u: id(a), v: id(b), off: road ? width / 2 + (name ? 0.8 : 0.6) : 0.45, road }
      nodes[link.u].next.push({ to: link.v, link })
      nodes[link.v].next.push({ to: link.u, link })
      links.push(link)
    }
  }
  return { nodes, links }
}
function usable(l: Link) {
  if (!l.sides) {
    const yaw = angle(l.a, l.b),
      d = distance(l.a, l.b)
    const fits = (o: number) =>
      [-1, 1].filter((s) => line(offset(l.a, yaw, s * o, 0), offset(l.a, yaw, s * o, d), 1.2))
    l.sides = fits(l.off)
    if (!l.sides.length && l.road) l.sides = fits((l.off -= 0.5))
  }
  return l.sides.length > 0
}
// Side relative to travel along e, flipped to one that is clear.
const fit = (e: Edge, side: number) =>
  e.link.sides!.includes(e.to === e.link.v ? side : -side) ? side : -side
// Carriageways cars drive on, bucketed like geo's obstacles.
const lanes = new Map<string, { path: Point[]; r: number }[]>()
for (const { p, kind, name, width } of map.roads) {
  if (!streets.has(kind) || (kind === 'service' && !name)) continue
  const r = width / 2 + 0.2
  for (let i = 1; i < p.length; i++) {
    const path = [p[i - 1], p[i]]
    const [x0, x1] = [path[0][0], path[1][0]].sort((a, b) => a - b),
      [z0, z1] = [path[0][1], path[1][1]].sort((a, b) => a - b)
    for (let x = Math.floor((x0 - r) / 12); x <= (x1 + r) / 12; x++)
      for (let z = Math.floor((z0 - r) / 12); z <= (z1 + r) / 12; z++) {
        const key = `${x},${z}`
        if (!lanes.has(key)) lanes.set(key, [])
        lanes.get(key)!.push({ path, r })
      }
  }
}
const onRoad = (p: Point) =>
  lanes.get(`${Math.floor(p[0] / 12)},${Math.floor(p[1] / 12)}`)?.some((s) => nearPath(p, s.path, s.r)) ??
  false

// One character per pedestrian, each articulated part merged into a single
// vertex-coloured mesh: about ten draws a person instead of forty. The look comes from `k` alone,
// so walker `k` looks the same in every player's window.
const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
function dress(scene: T.Scene, k: number) {
  let seed = Math.imul(k + 1, 2654435761) >>> 0 || 1
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const any = <V>(list: V[]) => list[Math.floor(rand() * list.length)]
  // Every fourth walker is a pensioner: Krysia's voice with shopping, or Heniek's.
  const old = k % 4 === 0,
    id = old ? (k % 8 === 0 ? 0 : 4) : 1 + (k % 7)
  const female = !!people[id].look.female
  const model = character(scene, id, {
    female,
    old,
    hair: any(
      female
        ? old
          ? ['bun', 'bob', 'short']
          : ['long', 'long', 'bob', 'ponytail', 'bun']
        : old
          ? ['bald', 'bald', 'short', 'crop']
          : ['short', 'short', 'crop', 'crop', 'bald'],
    ),
    hairColor: any(old ? greys : hairs),
    skin: any(skins),
    jacket: any(jackets),
    pants: any(pants),
    shoes: any(shoes),
    skirt: female && rand() < (old ? 0.7 : 0.35),
    glasses: rand() < (old ? 0.5 : 0.12),
    build: rand() * 1.5 - 0.7 + (old ? 0.35 : 0),
    height: (female ? 0.92 : 0.97) + rand() * 0.08 - (old ? 0.03 : 0),
    bags: old && female ? [any(jackets), any(jackets)] : undefined,
  })
  const owners: T.Object3D[] = []
  model.root.traverse((o) => o.children.some((c) => c instanceof T.Mesh) && owners.push(o))
  for (const g of owners) {
    const parts = g.children.filter(
      (c): c is T.Mesh => c instanceof T.Mesh && !(c.material as T.Material).transparent,
    )
    if (!parts.length) continue
    const geos = parts.map((m) => {
      m.updateMatrix()
      const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
      geo.deleteAttribute('uv')
      const c = (m.material as T.MeshStandardMaterial).color
      const tint = new Float32Array(geo.getAttribute('position').count * 3)
      for (let j = 0; j < tint.length; j += 3) c.toArray(tint, j)
      geo.setAttribute('color', new T.BufferAttribute(tint, 3))
      g.remove(m)
      return geo
    })
    const merged = new T.Mesh(mergeGeometries(geos), cloth)
    merged.castShadow = merged.receiveShadow = true
    g.add(merged)
  }
  return { ...model, old, voice: id, k }
}
type Model = ReturnType<typeof dress>

type Slot = { p: Point; front: Point; yaw: number; taken?: Walker }
type Walker = Speaker & {
  id: number
  voice: number
  model: Model
  yaw: number
  pace: number
  swing: number
  prev: number
  cur: number
  edge: Edge
  side: number
  to: Edge
  turn: number
  pts: Point[]
  wait: number
  look: number
  stuck: number
  curb: number
  dodged: boolean
  step: number
  stride: number
  slot?: Slot
  sit: number
  rest: number
  chat?: Speaker
  free: number
  road: boolean
  inside: boolean
  knock?: Knock
  // Height and tip of a knocked body: from `knock` in the keeper's window, from snapshots elsewhere.
  lift: number
  tilt: number
}
// Anyone the town is kept around: the player in this window first, then the other players.
export type Body = { pos: Point; floor: number }
// What the world keeper sends 10 times a second, rounded. Lift and tilt are left out when both are 0.
export type WalkerRow = [
  id: number,
  x: number,
  z: number,
  yaw: number,
  stride: number,
  sit: number,
  lift?: number,
  tilt?: number,
]
export type HomeRow = [
  i: number,
  x: number,
  z: number,
  yaw: number,
  stride: number,
  lift?: number,
  tilt?: number,
]
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places
const knocked = (lift: number, tilt: number): [] | [number, number] =>
  lift || tilt ? [round(lift), round(tilt)] : []

// Generic residents walking the OSM footways and sidewalks near the players.
// They cross streets only at nodes shared with another way, wait at the kerb
// for moving cars, sit on estate benches, and stop to chat when a player is
// close enough to hear. The eight named residents keep their spots.
// In multiplayer one window, the world keeper, runs all of this; the others `follow` its snapshots.
export function pedestrians(
  scene: T.Scene,
  chatter: ReturnType<typeof speech>,
  cars: ReturnType<typeof traffic>,
  busy: () => boolean,
) {
  const { nodes, links } = graph()
  const slots: Slot[] = seats
    .flatMap(({ p, yaw }) =>
      [-0.42, 0.42].map((x) => ({ p: offset(p, yaw, x, 0), front: offset(p, yaw, x, 0.85), yaw })),
    )
    .filter((s) => !taken(s.p))
  const walkers: Walker[] = [],
    pool: Model[] = []
  const homes = people.map((r) => ({
    p: [...r.pos] as Point,
    to: [...r.pos] as Point,
    yaw: 0,
    next: 3 + Math.random() * 8,
    step: 0,
    stride: 0,
    free: 0,
    still: !clear(r.pos),
    knock: undefined as Knock | undefined,
    back: [] as Point[],
    lift: 0,
    tilt: 0,
  }))
  const partners = new Map<Speaker, Speaker>()
  const road: Point[] = []
  let made = 0,
    now = 0,
    last = 0,
    census = 0,
    fill = true,
    talking = false,
    calm = 12,
    quiet = 0,
    player: Point = [0, 0],
    level = 0,
    bodies: Body[] = [],
    kept = true,
    seen: Point = [0, 0],
    recent: number[] = []
  movers.push(
    (p, thrown) =>
      !thrown && walkers.some((w) => !w.inside && !w.knock && !w.tilt && distance(w.pos, p) < 0.5),
  )
  // The nearest player to p, and how far.
  function closest(p: Point) {
    let best = bodies[0] ?? { pos: player, floor: level },
      d = distance(p, best.pos)
    for (const b of bodies) {
      const e = distance(p, b.pos)
      if (e < d) [best, d] = [b, e]
    }
    return { body: best, d }
  }

  // A player's car: fast enough and people fly aside, slower and they step out of the way.
  // Returns how many flew. Krysia is left alone, so the race always finds her in place.
  // `only` is another player's car: the people its window saw it touch, by `ref`. They lag a
  // little behind here, so they are hit wherever they are within a few metres.
  function knock(c: Pose, only?: Set<string>) {
    let flew = 0
    const hit = (p: Point, ref: string): Knock | Point | undefined => {
      const g = gap(c, p)
      if (only ? !only.has(ref) || g > 4 : g > 0.3) return
      if (Math.abs(c.speed) > KNOCK)
        return (flew++, { f: fling(c, p), from: p, lie: 1.2 + Math.random(), tilt: 0 })
      const s = Math.sin(c.yaw),
        k = Math.cos(c.yaw),
        side = Math.sign((p[0] - c.x) * k - (p[1] - c.z) * s) || 1,
        push = 0.36 - Math.min(g, 0.3)
      const q: Point = [p[0] + k * side * push, p[1] - s * side * push]
      return clear(q) ? q : undefined
    }
    for (const w of walkers) {
      if (w.knock) continue
      const r = hit(w.pos, 'w' + w.id)
      if (r && 'f' in r) {
        leave(w)
        w.knock = r
      } else if (r) w.pos = r
    }
    homes.forEach((h, i) => {
      if (!i || h.knock || people[i].seated) return
      const r = hit(h.p, 'r' + i)
      if (r && 'f' in r) [h.knock, h.back] = [r, [r.from, people[i].pos]]
      else if (r) h.p = r
    })
    return flew
  }
  // Who a car touches now, without moving anyone: what a window that is not the keeper reports.
  function hits(c: Pose) {
    const refs = walkers.filter((w) => !w.tilt && gap(c, w.pos) <= 0.3).map((w) => 'w' + w.id)
    homes.forEach((h, i) => i && !people[i].seated && !h.tilt && gap(c, h.p) <= 0.3 && refs.push('r' + i))
    return refs
  }
  // Advance a knocked body; true once it is back on its feet.
  function tumble(k: Knock, at: { pos: Point; floor: number }, dt: number) {
    if (!k.f.rest) {
      at.pos = fly(k.f, at.pos, dt)
      at.floor = elevation(at.pos, at.floor)
      k.tilt = k.f.h > 0 ? wrap(k.f.spin) : T.MathUtils.damp(k.tilt, -Math.PI / 2, 9, dt)
      return false
    }
    k.lie -= dt
    k.tilt = T.MathUtils.damp(k.tilt, k.lie > 0 ? -Math.PI / 2 : 0, k.lie > 0 ? 9 : 6, dt)
    return k.lie < -0.7
  }
  function pose(root: T.Object3D, at: { lift: number; tilt: number }) {
    root.position.y += at.lift
    root.rotation.x = at.tilt
  }

  // Corner at the far node of the current edge: a mitre when staying on the
  // same side, two points (a crossing) when switching sides or turning back.
  function plan(w: Walker) {
    const here = nodes[w.cur].next
    const out = here.filter((e) => e.to !== w.prev && usable(e.link))
    const to = out.length ? any(out) : here.find((e) => e.to === w.prev)!
    const turn = fit(
      to,
      !to.link.road
        ? 1
        : to.to === w.prev
          ? -w.side
          : !w.edge.link.road || (here.length > 2 && Math.random() < 0.3)
            ? any([1, -1])
            : w.side,
    )
    const [ux, uz] = nodes[w.prev].p,
      v = nodes[w.cur].p,
      [tx, tz] = nodes[to.to].p
    const [ix, iz] = norm(v[0] - ux, v[1] - uz),
      [ox, oz] = norm(tx - v[0], tz - v[1])
    const a: Point = [-iz * w.side, ix * w.side],
      b: Point = [-oz * turn, ox * turn]
    const p = w.edge.link.off,
      q = to.link.off
    let pts: Point[]
    if (a[0] * b[0] + a[1] * b[1] > -0.3) {
      const [mx, mz] = norm(a[0] + b[0], a[1] + b[1]),
        k = Math.max(p, q) / Math.max(0.5, mx * a[0] + mz * a[1])
      pts = [[v[0] + mx * k, v[1] + mz * k]]
    } else
      pts = [
        [v[0] + a[0] * p, v[1] + a[1] * p],
        [v[0] + b[0] * q, v[1] + b[1] * q],
      ]
    w.pts = pts.map((c) => (clear(c) ? c : v))
    w.to = to
    w.turn = turn
  }
  function advance(w: Walker) {
    w.prev = w.cur
    w.cur = w.to.to
    w.edge = w.to
    w.side = w.turn
    plan(w)
    if (w.road) return
    if (Math.random() < 0.07) {
      w.wait = 2 + Math.random() * 6
      w.look = w.yaw + (Math.random() - 0.5) * 3
    } else if (now > w.rest) {
      const s = slots.find((s) => !s.taken && distance(s.front, w.pos) < 9 && line(w.pos, s.front, 0.4))
      if (!s) return
      w.rest = now + 60
      if (Math.random() < 0.5) return
      s.taken = w
      w.slot = s
      w.pts.unshift(s.front, s.p, s.front, [...w.pos])
    }
  }
  function reverse(w: Walker) {
    const back = nodes[w.cur].next.find((e) => e.to === w.prev)!
    ;[w.prev, w.cur] = [w.cur, w.prev]
    w.edge = back
    w.side = fit(back, back.link.road ? -w.side : 1)
    w.dodged = false
    leave(w)
    plan(w)
  }
  function leave(w: Walker) {
    if (w.slot) w.slot.taken = undefined
    w.slot = undefined
    w.sit = 0
  }
  // Most walkers set off towards the nearest player, so the street ahead feels busy.
  function spawn(l: Link, f: number) {
    const to = closest([(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2]).body.pos
    const toward = distance(l.b, to) < distance(l.a, to) === Math.random() < 0.7
    const [u, v] = toward ? [l.u, l.v] : [l.v, l.u]
    const edge = nodes[u].next.find((e) => e.link === l)!,
      side = fit(edge, l.road ? any([1, -1]) : 1)
    const a = nodes[u].p,
      b = nodes[v].p,
      yaw = angle(a, b),
      pos = offset(a, yaw, side * l.off, distance(a, b) * (v === l.v ? f : 1 - f))
    const w = person(pool.pop() ?? dress(scene, made++), pos, yaw)
    Object.assign(w, { prev: u, cur: v, edge, side, to: edge, turn: side })
    plan(w)
    walkers.push(w)
  }
  // A walker standing at pos, not yet on any way: `spawn` and `settle` put it on one.
  function person(model: Model, pos: Point, yaw: number): Walker {
    model.root.visible = true
    const pace = model.old ? 0.8 + Math.random() * 0.25 : 1 + Math.random() * 0.45
    const nowhere = nodes[links[0].u].next[0]
    return {
      id: model.k,
      pos,
      floor: elevation(pos),
      voice: model.voice,
      model,
      yaw,
      pace,
      swing: 0.45 + pace * 0.25,
      prev: nowhere.link.u,
      cur: nowhere.to,
      edge: nowhere,
      side: 1,
      to: nowhere,
      turn: 1,
      pts: [],
      wait: 0,
      look: yaw,
      stuck: 0,
      curb: 0,
      dodged: false,
      step: Math.random() * 6,
      stride: 0,
      sit: 0,
      rest: now + 20,
      free: now + 5,
      road: false,
      inside: false,
      lift: 0,
      tilt: 0,
    }
  }
  // A walker taken over from the previous keeper: put it on the nearest way it can use, heading
  // the way it faces, on the side of the way it stands.
  function settle(w: Walker) {
    const dist = (l: Link) => {
      const dx = l.b[0] - l.a[0],
        dz = l.b[1] - l.a[1],
        t = T.MathUtils.clamp(
          ((w.pos[0] - l.a[0]) * dx + (w.pos[1] - l.a[1]) * dz) / (dx * dx + dz * dz || 1),
          0,
          1,
        )
      return Math.hypot(w.pos[0] - l.a[0] - t * dx, w.pos[1] - l.a[1] - t * dz)
    }
    const l = links
      .filter((l) => nearPath(w.pos, [l.a, l.b], 12))
      .sort((a, b) => dist(a) - dist(b))
      .find(usable)
    if (!l) return false
    const dx = l.b[0] - l.a[0],
      dz = l.b[1] - l.a[1]
    const forward = -Math.sin(w.yaw) * dx - Math.cos(w.yaw) * dz >= 0
    const [u, v] = forward ? [l.u, l.v] : [l.v, l.u]
    const edge = nodes[u].next.find((e) => e.to === v && e.link === l)!
    const [ix, iz] = norm(nodes[v].p[0] - nodes[u].p[0], nodes[v].p[1] - nodes[u].p[1])
    const right = (w.pos[0] - nodes[u].p[0]) * -iz + (w.pos[1] - nodes[u].p[1]) * ix >= 0
    const side = fit(edge, l.road ? (right ? 1 : -1) : 1)
    Object.assign(w, {
      prev: u,
      cur: v,
      edge,
      side,
      to: edge,
      turn: side,
      pts: [],
      rest: now + 20,
      free: now + 5,
    })
    plan(w)
    return true
  }
  // Something within reach straight ahead: the player, a named resident or another walker.
  function ahead(w: Walker, yaw: number) {
    const fx = -Math.sin(yaw),
      fz = -Math.cos(yaw)
    const near = (p: Point, reach: number) => {
      const dx = p[0] - w.pos[0],
        dz = p[1] - w.pos[1],
        along = dx * fx + dz * fz
      return along > 0.05 && along < reach && Math.abs(dx * fz - dz * fx) < 0.55
    }
    return (
      bodies.some((b) => Math.abs(b.floor - w.floor) < 1.5 && near(b.pos, 1.1)) ||
      walkers.some((o) => o !== w && Math.abs(o.floor - w.floor) < 1 && near(o.pos, 0.85)) ||
      homes.some((h) => near(h.p, 0.8))
    )
  }
  function walk(w: Walker, dt: number) {
    if (!w.pts.length) advance(w)
    if (w.wait > 0) return 0
    const target = w.pts[0],
      d = distance(w.pos, target)
    const yaw = d > 0.01 ? angle(w.pos, target) : w.yaw,
      len = Math.min(d, w.pace * dt)
    const next = offset(w.pos, yaw, 0, len)
    w.yaw += wrap(yaw - w.yaw) * Math.min(1, dt * 7)
    // Wait at the kerb while a car is moving close by; cars yield once we're out.
    if (!w.road && w.curb < 8 && onRoad(next) && cars.near(next, 14)) {
      w.curb += dt
      return 0
    }
    if (ahead(w, yaw) || (cars.blocks(next, 0.3) && !cars.blocks(w.pos, 0.3))) {
      w.stuck += dt
      // Step round a standing obstacle, then give up and turn back.
      if (w.stuck > 1.2 && !w.dodged && !w.slot)
        for (const s of [1, -1]) {
          const p = offset(w.pos, yaw, s * 0.8, 1.4)
          if (!line(w.pos, p, 0.4)) continue
          w.pts.unshift(p)
          w.dodged = true
          break
        }
      if (w.stuck > 4) {
        w.stuck = 0
        reverse(w)
      }
      return 0
    }
    w.stuck = 0
    if (w.road) w.curb = 0
    if (len < d) w.pos = next
    else {
      w.pos = target
      w.pts.shift()
      w.dodged = false
      if (w.slot && target === w.slot.p) {
        w.sit = 15 + Math.random() * 30
        w.yaw = w.slot.yaw
      }
    }
    return len
  }

  // Small talk: two walkers passing, or a walker by a named resident, within
  // earshot of the player. Never over the F dialog or another line.
  async function converse(a: Walker, b: Speaker) {
    talking = true
    a.chat = b
    partners.set(b, a)
    if ('model' in b) (b as Walker).chat = a
    if (b.voice === a.voice) a.voice = otherVoice(a.voice)
    let k = Math.floor(Math.random() * exchanges.length)
    while (recent.includes(k)) k = Math.floor(Math.random() * exchanges.length)
    recent = [k, ...recent].slice(0, 5)
    const pause = (s: number) => new Promise((done) => setTimeout(done, s * 1000))
    try {
      await pause(0.7)
      for (const [i, text] of exchanges[k].entries()) {
        if (busy() || closest(a.pos).d > 35) break
        const who = i % 2 ? b : a
        await chatter.say(who, text, 0.9 * T.MathUtils.clamp(1.2 - distance(who.pos, player) / 25, 0.35, 1))
        await pause(0.35)
      }
    } finally {
      a.chat = undefined
      if ('model' in b) (b as Walker).chat = undefined
      else homes[people.indexOf(b as (typeof people)[number])].free = now + 90
      partners.delete(b)
      a.free = now + 60
      talking = false
      calm = now + 25 + Math.random() * 25
    }
  }
  function strike() {
    if (talking || now < calm || now < quiet || busy() || chatter.speaking()) return
    const free = (w: Walker) => !w.chat && !w.slot && !w.road && now > w.free
    for (const a of walkers) {
      if (!free(a) || closest(a.pos).d > EARSHOT) continue
      const b: Speaker | undefined =
        walkers.find((o) => o !== a && free(o) && distance(o.pos, a.pos) < 3.5) ??
        people.find(
          (r, i) =>
            i > 0 &&
            !('shouts' in r) &&
            !r.seated &&
            now > homes[i].free &&
            distance(homes[i].p, a.pos) < 3 &&
            Math.abs(r.floor - a.floor) < 1.5 &&
            closest(r.pos).d > 4,
        )
      if (!b) continue
      a.free = now + 15
      if ('model' in b) (b as Walker).free = now + 15
      if (Math.random() < 0.6) return void converse(a, b)
    }
  }

  // Named residents: Krysia stays exactly where the race puts her; the others
  // shuffle a metre or so around their spot and face whoever they talk to.
  // Krysia is everyone's own (each player races her), so only she moves in a window that follows.
  function residents(dt: number, keep: boolean) {
    people.forEach((r, i) => {
      const h = homes[i]
      if (!i) {
        h.p = r.pos
        h.yaw = angle(r.pos, player)
        return
      }
      // Piotr sits where he is, facing the way the bench does.
      if (r.seated) {
        h.p = r.pos
        h.yaw = piotr.yaw
        return
      }
      if (!keep) return
      h.lift = h.knock?.f.h ?? 0
      h.tilt = h.knock?.tilt ?? 0
      if (h.knock) {
        const at = { pos: h.p, floor: r.floor }
        if (tumble(h.knock, at, dt)) h.knock = undefined
        h.p = at.pos
        return
      }
      // Back home after a knock: retrace the flight, then the last step to the spot.
      if (h.back.length) {
        const len = Math.min(distance(h.p, h.back[0]), 1.3 * dt),
          yaw = angle(h.p, h.back[0])
        h.yaw += wrap(yaw - h.yaw) * Math.min(1, dt * 6)
        h.p = offset(h.p, yaw, 0, len)
        h.step += len * 3
        h.stride = T.MathUtils.damp(h.stride, 0.5, 6, dt)
        if (distance(h.p, h.back[0]) < 0.02) h.back.shift()
        if (!h.back.length) h.to = [...h.p]
        return
      }
      const near = closest(h.p)
      const look = partners.get(r)?.pos ?? (near.d < 7 ? near.body.pos : undefined)
      let moving = false
      if (look) h.yaw += wrap(angle(h.p, look) - h.yaw) * Math.min(1, dt * 5)
      else if (distance(h.p, h.to) > 0.02) {
        const yaw = angle(h.p, h.to),
          len = Math.min(distance(h.p, h.to), 0.45 * dt)
        h.yaw += wrap(yaw - h.yaw) * Math.min(1, dt * 5)
        h.p = offset(h.p, yaw, 0, len)
        h.step += len * 5
        moving = true
      } else if (now > h.next && !h.still) {
        h.next = now + 5 + Math.random() * 10
        const c = offset(r.pos, Math.random() * 7, 0, 0.4 + Math.random() * 0.9)
        if (clear(c) && line(h.p, c, 0.3) && closest(c).d > 1.2 && Math.abs(land(c) - land(r.pos)) < 0.25)
          h.to = c
      }
      h.stride = T.MathUtils.damp(h.stride, moving ? 0.5 : 0, 6, dt)
    })
  }

  // Keep a ring of walkers around every player, scaled to the walkable length there.
  function populate(from: Point) {
    const near = links.filter((l) => bodies.some((b) => nearPath(b.pos, [l.a, l.b], RADIUS)))
    const length = near.reduce((sum, l) => sum + distance(l.a, l.b), 0)
    const want = Math.min(MAX * bodies.length, CROWD, Math.round(length / 40))
    for (let i = walkers.length - 1; i >= 0; i--) {
      const w = walkers[i]
      if (w.chat || closest(w.pos).d < RADIUS + 15) continue
      drop(i)
    }
    for (
      let tries = 0, born = 0;
      tries < 30 && walkers.length < want && near.length && (fill || born < 3);
      tries++
    ) {
      const l = any(near),
        f = Math.random()
      const p: Point = [l.a[0] + (l.b[0] - l.a[0]) * f, l.a[1] + (l.b[1] - l.a[1]) * f]
      const d = closest(p).d
      // Right after a jump, walkers may appear close to this window's player.
      const min = fill && distance(p, from) <= d + 0.01 ? 6 : 28
      if (d < min || d > RADIUS || walkers.some((w) => distance(w.pos, p) < 3) || !usable(l)) continue
      spawn(l, f)
      born++
    }
    fill = false
  }
  function drop(i: number) {
    const w = walkers[i]
    leave(w)
    w.model.root.visible = false
    pool.push(w.model)
    walkers.splice(i, 1)
  }
  function think(w: Walker, dt: number) {
    let moved = 0
    if (w.knock) {
      const k = w.knock
      const lying = k.f.rest && k.lie > 0
      if (tumble(k, w, dt)) {
        w.knock = undefined
        w.pts.unshift(k.from)
        w.stuck = 0
      }
      if (!lying && k.f.rest && k.lie > 0 && !busy() && !chatter.speaking(w) && Math.random() < 0.7)
        void chatter.say(w, any(annoyed), 0.8)
    } else if (w.chat) w.yaw += wrap(angle(w.pos, w.chat.pos) - w.yaw) * Math.min(1, dt * 5)
    else if (chatter.speaking(w))
      w.yaw += wrap(angle(w.pos, closest(w.pos).body.pos) - w.yaw) * Math.min(1, dt * 5)
    else if (w.sit > 0) {
      if ((w.sit -= dt) <= 0) leave(w)
    } else if (w.wait > 0) {
      w.wait -= dt
      w.yaw += wrap(w.look - w.yaw) * Math.min(1, dt * 2)
    } else moved = walk(w, dt)
    if (moved) w.floor = elevation(w.pos, w.floor)
    w.step += (moved * 3) / w.swing
    w.stride = T.MathUtils.damp(w.stride, moved ? w.swing : 0, 6, dt)
    w.lift = w.knock?.f.h ?? 0
    w.tilt = w.knock?.tilt ?? 0
  }

  // `players` starts with this window's own. `keep` is false while another window is the world
  // keeper: then `follow` moves everyone and this only draws them.
  function update(t: number, players: Body[], keep = true) {
    const dt = Math.min(0.1, Math.max(0, t - last))
    last = now = t
    const from = players[0].pos
    player = from
    level = players[0].floor
    bodies = players
    if (distance(from, seen) > 60) fill = true
    seen = from
    if (keep && !kept) for (let i = walkers.length - 1; i >= 0; i--) if (!settle(walkers[i])) drop(i)
    kept = keep
    if (keep && (t - census > 0.5 || fill)) {
      census = t
      populate(from)
    }
    if (chatter.speaking()) quiet = t + 4
    road.length = 0
    for (const w of walkers) {
      w.road = onRoad(w.pos)
      if (w.road) road.push(w.pos)
      w.inside = distance(w.pos, from) < 0.5
      if (keep) think(w, dt)
      const { root, animate } = w.model
      root.position.set(w.pos[0], w.floor + 0.03, w.pos[1])
      root.rotation.y = w.yaw
      pose(root, w)
      animate(t, w.step, w.knock || w.tilt ? 0 : w.stride, false, false, w.sit > 0)
    }
    residents(dt, keep)
    if (keep) strike()
  }

  // The keeper's side of the network: everyone it keeps, rounded.
  function snapshot() {
    const w: WalkerRow[] = walkers.map((w) => [
      w.id,
      round(w.pos[0]),
      round(w.pos[1]),
      round(w.yaw),
      round(w.stride),
      w.sit > 0 ? 1 : 0,
      ...knocked(w.lift, w.tilt),
    ])
    const h: HomeRow[] = homes
      .slice(1)
      .map((h, i) => [
        i + 1,
        round(h.p[0]),
        round(h.p[1]),
        round(h.yaw),
        round(h.stride),
        ...knocked(h.lift, h.tilt),
      ])
    return { w, h }
  }
  // Everyone else's side: put walkers and residents where the keeper has them. A walker the
  // keeper no longer sends is gone; one it starts sending is dressed by its id.
  function follow(rows: WalkerRow[], homeRows: HomeRow[]) {
    const ids = new Set(rows.map((r) => r[0]))
    for (let i = walkers.length - 1; i >= 0; i--) if (!ids.has(walkers[i].id)) drop(i)
    for (const [id, x, z, yaw, stride, sit, lift = 0, tilt = 0] of rows) {
      const pos: Point = [x, z]
      let w = walkers.find((w) => w.id === id)
      if (!w) {
        const k = pool.findIndex((m) => m.k === id)
        w = person(k < 0 ? dress(scene, id) : pool.splice(k, 1)[0], pos, yaw)
        made = Math.max(made, id + 1)
        walkers.push(w)
      }
      const moved = distance(w.pos, pos)
      if (moved > 0) w.floor = elevation(pos, w.floor)
      if (moved < 3) w.step += (moved * 3) / Math.max(0.45, stride || w.swing)
      Object.assign(w, { pos, yaw, stride, sit, lift, tilt })
    }
    for (const [i, x, z, yaw, stride, lift = 0, tilt = 0] of homeRows) {
      const h = homes[i]
      if (!h) continue
      const pos: Point = [x, z],
        moved = distance(h.p, pos)
      if (moved < 3) h.step += moved * (stride > 0.3 ? 3 : 5)
      Object.assign(h, { p: pos, yaw, stride, lift, tilt })
    }
  }
  // A speaker as the network names it, and back: walkers by id, named residents by index.
  const ref = (who: Speaker) => {
    const i = people.indexOf(who as (typeof people)[number])
    return i >= 0 ? 'r' + i : 'model' in who ? 'w' + (who as Walker).id : undefined
  }
  const speaker = (ref: string): Speaker | undefined =>
    ref[0] === 'r' ? people[Number(ref.slice(1))] : walkers.find((w) => 'w' + w.id === ref)

  return {
    update,
    // Walkers on a carriageway, for cars to yield to.
    road,
    crowd: () => walkers as Speaker[],
    pose: (i: number) => homes[i],
    // Lift and tip a named resident's model while knocked over.
    tip: (i: number, root: T.Object3D) => pose(root, homes[i]),
    knock,
    hits,
    snapshot,
    follow,
    ref,
    speaker,
    busy: (who: Speaker) => talking || partners.has(who),
  }
}

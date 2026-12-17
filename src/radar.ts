import { angle, distance, map, estateStart, start, heading, type Path, type Point } from './geo'
import { kamil } from './kamil'
import { komis } from './komis'
import { piotr } from './piotr'
import { people } from './actors'
import { foodStops } from './food'

export const destinations: { name: string; point: Point; yaw: number; pitch?: number }[] = [
  { name: 'Wysockiego', point: estateStart, yaw: 0 },
  { name: 'Prądzyńskiego', point: [1002, -1169], yaw: -1.25 },
  { name: 'Kościół MBNP', point: [971, -970], yaw: 2.825, pitch: 0.029 },
  { name: 'Parking i budki', point: [-197.6, -94], yaw: -1.12 },
  { name: 'Molo', point: start, yaw: heading, pitch: 0.207 },
  { name: 'Lelewela', point: [1226, -947], yaw: -2.13, pitch: -0.052 },
  { name: 'Komis', point: komis.door, yaw: angle(komis.door, komis.at(komis.length / 2, 0)) },
  // Piotr's bench is placed once the street is built, so where to stand is read when it is chosen.
  {
    name: 'Kurs dnia (Piotr)',
    get point() {
      return piotr.front()
    },
    get yaw() {
      return piotr.yaw + Math.PI
    },
  },
]
// Another player, for the radar and the map: drawn as an arrow in their jacket colour.
export type Marker = { pos: Point; yaw: number; name: string; color: string }

// A heading arrow at the origin, pointing up; the caller translates and rotates.
function arrow(c: CanvasRenderingContext2D, size: number, fill: string, stroke: string, width: number) {
  c.beginPath()
  c.moveTo(0, -size)
  c.lineTo(size * 0.72, size * 0.77)
  c.lineTo(0, size * 0.46)
  c.lineTo(-size * 0.72, size * 0.77)
  c.closePath()
  c.lineJoin = 'round'
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = stroke
  c.lineWidth = width
  c.stroke()
}

const views = [
  { x: -981, z: -1430, w: 2560 },
  { x: -984, z: -665, w: 1600 },
  { x: 550, z: -1400, w: 968 },
]
const atlasLabels = [
  [
    ['Lubianka', -383, 158],
    ['Osiedle Południe', 855, -1260],
    ['Żytnia', 476, -639],
    ['Moniuszki', -220, -867],
    ['Smugowa', 760, -331],
    ['Południowa', -490, -220],
    ['Molo', -387, 32],
  ],
  [
    ['Molo', -300, -4],
    ['Plaża główna', -26, 24],
    ['Kozi Ogon', 146, 165],
    ['Południowa', 78, -121],
    ['Harcówka', -247, 255],
    ['Kładka zachodnia', -706, 80],
    ['Kładka wschodnia', 320, 19],
    ['Parking', -285, -163],
    ['Beach Bar', -127, -153],
    ['Lody i gofry', 56, -48],
    ['Żytnia', 421, -392],
  ],
  [
    ['Osiedle Południe', 1014, -1357],
    ['Prądzyńskiego', 912, -1192],
    ['Wysockiego', 1128, -1129],
    ['Lelewela', 1255, -971],
    ['Dwernickiego', 1229, -1084],
    ['Hauke-Bosaka', 1108, -781],
    ['Kościół MBNP', 884, -884],
    ['Żytnia', 640, -970],
    ['Pastwiska', 789, -929],
    ['Hala sportowa', 967, -1050],
    ['Biedronka', 986, -1008],
    ['al. św. Jana Pawła II', 964, -955],
    ['Miodowa', 1400, -762],
    ['Galaktyka 2', 1024, -1150],
  ],
] as const

// Rasterize the map only once. The radar rotates the cached image with the camera.
export function radar() {
  const base = document.createElement('canvas')
  const scale = 1.5
  base.width = 4050
  base.height = 3300
  const pen = base.getContext('2d')!
  pen.scale(scale, scale)
  const ox = 1070,
    oz = 1520
  pen.translate(ox, oz)
  pen.lineCap = pen.lineJoin = 'round'
  pen.fillStyle = '#a3aa85'
  pen.fillRect(-ox, -oz, 2700, 2200)
  function draw(p: Path, c: string, width = 0) {
    pen.beginPath()
    for (const [x, y] of p) pen.lineTo(x, y)
    if (width) {
      pen.strokeStyle = c
      pen.lineWidth = width
      pen.stroke()
    } else {
      pen.fillStyle = c
      pen.fill()
    }
  }
  map.forest.forEach((p) => draw(p, '#657658'))
  map.beach.forEach((p) => draw(p, '#decda1'))
  map.parking.forEach((p) => draw(p, '#939185'))
  map.sports.forEach(({ p }) => draw(p, '#789565'))
  map.roads.forEach(({ p, width }) => draw(p, '#433e32', width + 1.45))
  map.roads.forEach(({ p, width }) => draw(p, '#f9ecd1', width))
  map.buildings.forEach((p) => draw(p, '#7e7268'))
  draw(map.lake, '#223b3c', 4)
  draw(map.lake, '#6494a0')
  for (const bridge of map.bridges) {
    draw(bridge, '#171818', 6)
    draw(bridge, '#fff1dd', 4)
  }
  for (const p of [...map.piers, map.lower, map.upper]) {
    draw(p, '#514938', p.length === 2 ? 3 : 1.2)
    draw(p, '#ffefd3', p.length === 2 ? 2 : 0)
  }
  function foodIcon(c: CanvasRenderingContext2D, [x, y]: Point, r: number, letter = 'G', fill = '#964a21') {
    c.save()
    c.translate(x, y)
    c.fillStyle = fill
    c.strokeStyle = '#241c12'
    c.lineWidth = r * 0.154
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.fillStyle = '#fff0c9'
    c.textAlign = 'center'
    c.font = `800 ${r * 1.36}px Barlow`
    c.fillText(letter, 0, r * 0.46)
    c.restore()
  }
  const ctx = document.querySelector<HTMLCanvasElement>('#map')!.getContext('2d')!
  const north = document.querySelector<HTMLElement>('#north')!
  const full = document.querySelector<HTMLCanvasElement>('#overview')!
  let region = 0
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-region]')
  let redraw = () => {}
  tabs.forEach(
    (tab, i) =>
      (tab.onclick = () => {
        region = i
        redraw()
      }),
  )
  function render(
    p: Point,
    yaw: number,
    goal: Point | null,
    stage: number,
    players: Marker[] = [],
    cab: Point | null = null,
  ) {
    ctx.clearRect(0, 0, 440, 440)
    ctx.save()
    ctx.translate(220, 220)
    ctx.rotate(yaw)
    // Only the 160 m round the player can show on the radar, so only that window of the big map is
    // drawn. Scaling the whole map every frame can fail on phones and leaves old frames behind.
    const reach = 160,
      span = reach * scale
    ctx.drawImage(
      base,
      (p[0] + ox) * scale - span,
      (p[1] + oz) * scale - span,
      span * 2,
      span * 2,
      -reach * 2,
      -reach * 2,
      reach * 4,
      reach * 4,
    )
    ctx.rotate(-yaw)
    for (const { pos } of foodStops) {
      const a = angle(p, pos) - yaw,
        d = distance(p, pos) * 2
      if (d < 201) foodIcon(ctx, [-Math.sin(a) * d, -Math.cos(a) * d], 16)
    }
    for (const [spot, letter] of [
      [cab, 'T'],
      [komis.centre, 'K'],
      [kamil.at, 'S'],
      [piotr.at, 'P'],
    ] as const) {
      if (!spot) continue
      const a = angle(p, spot) - yaw,
        d = distance(p, spot) * 2
      if (d < 201) foodIcon(ctx, [-Math.sin(a) * d, -Math.cos(a) * d], 16, letter, '#d9a206')
    }
    north.style.left = `${50 + 50 * Math.sin(yaw)}%`
    north.style.top = `${50 - 50 * Math.cos(yaw)}%`
    function dot(pt: Point, color: string, r: number, target = false) {
      const d = Math.min(Math.max(target ? 39 : 0, distance(p, pt) * 2), 194)
      if (d === 194 && !target) return
      const a = angle(p, pt) - yaw
      const x = -Math.sin(a) * d,
        y = -Math.cos(a) * d
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#16334a'
      ctx.lineWidth = 5
      ctx.stroke()
      if (target) {
        ctx.fillStyle = '#102336'
        ctx.font = '900 30px Barlow'
        ctx.textAlign = 'center'
        ctx.fillText('!', x, y + 11)
      }
    }
    people.forEach(({ pos }, i) => {
      if (i !== 0 || stage === -2) dot(pos, '#fffefa', 10)
    })
    // Players in range show where they face; the rest wait on the rim, so you always know which
    // way to go to meet them.
    for (const q of players) {
      const a = angle(p, q.pos) - yaw,
        far = distance(p, q.pos) * 2 > 186,
        d = Math.min(distance(p, q.pos) * 2, 194)
      ctx.save()
      ctx.translate(-Math.sin(a) * d, -Math.cos(a) * d)
      if (far) {
        ctx.beginPath()
        ctx.arc(0, 0, 11, 0, Math.PI * 2)
        ctx.fillStyle = q.color
        ctx.fill()
        ctx.strokeStyle = '#fffefa'
        ctx.lineWidth = 4
        ctx.stroke()
      } else {
        ctx.rotate(yaw - q.yaw)
        arrow(ctx, 17, q.color, '#fffefa', 4)
      }
      ctx.restore()
    }
    if (goal) dot(goal, '#ffcc12', 21, true)
    arrow(ctx, 26, '#ffffff', '#123451', 6)
    ctx.restore()
    if (document.getElementById('atlas')!.hidden) return
    redraw = () => render(p, yaw, goal, stage, players, cab)
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === region)))
    const c = full.getContext('2d')!
    const { x: left, z: top, w } = views[region]
    const s = full.width / w
    c.drawImage(
      base,
      (left + ox) * scale,
      (top + oz) * scale,
      w * scale,
      (full.height * scale) / s,
      0,
      0,
      full.width,
      full.height,
    )
    c.save()
    c.lineWidth = 6
    c.lineJoin = 'round'
    c.font = '800 29px Barlow'
    c.strokeStyle = '#161910'
    for (const [text, x, z] of [...atlasLabels[region], ['N ↑', left + 1510 / s, top + 48 / s] as const]) {
      c.strokeText(text, (x - left) * s, (z - top) * s)
      c.fillStyle = '#fef1d8'
      c.fillText(text, (x - left) * s, (z - top) * s)
    }
    function mark([x, z]: Point, color: string, r: number) {
      c.beginPath()
      c.arc((x - left) * s, (z - top) * s, r, 0, Math.PI * 2)
      c.fillStyle = color
      c.fill()
      c.stroke()
    }
    people.slice(1).forEach((n) => mark(n.pos, '#fbf8e7', 7))
    foodStops.forEach(({ pos: [x, z] }) => foodIcon(c, [(x - left) * s, (z - top) * s], 15))
    for (const [spot, letter, label] of [
      [cab, 'T', 'Taxi'],
      [komis.centre, 'K', 'Komis'],
      [kamil.at, 'S', 'Sklep'],
      [piotr.at, 'P', 'Kurs dnia'],
    ] as const) {
      if (!spot) continue
      foodIcon(c, [(spot[0] - left) * s, (spot[1] - top) * s], 15, letter, '#d9a206')
      c.font = '800 28px Barlow'
      c.lineWidth = 6
      c.strokeStyle = '#161910'
      c.fillStyle = '#fef1d8'
      c.strokeText(label, (spot[0] - left) * s + 20, (spot[1] - top) * s + 10)
      c.fillText(label, (spot[0] - left) * s + 20, (spot[1] - top) * s + 10)
    }
    c.font = '800 28px Barlow'
    for (const q of players) {
      const x = (q.pos[0] - left) * s,
        z = (q.pos[1] - top) * s
      c.save()
      c.translate(x, z)
      c.rotate(-q.yaw)
      arrow(c, 21, q.color, '#fffefa', 4)
      c.restore()
      c.lineWidth = 6
      c.strokeStyle = '#161910'
      c.strokeText(q.name, x + 24, z + 10)
      c.fillStyle = '#fef1d8'
      c.fillText(q.name, x + 24, z + 10)
    }
    c.strokeStyle = '#161910'
    if (goal) mark(goal, '#ffbc22', 13)
    c.translate((p[0] - left) * s, (p[1] - top) * s)
    c.scale(1.45, 1.45)
    c.rotate(-yaw)
    c.beginPath()
    c.moveTo(0, -16)
    c.lineTo(11, 12)
    c.lineTo(0, 8)
    c.lineTo(-11, 12)
    c.closePath()
    c.fillStyle = '#fff'
    c.fill()
    c.stroke()
    c.restore()
  }
  return render
}

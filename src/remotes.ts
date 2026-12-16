import * as T from 'three'
import { character, scooter } from './actors'
import { remoteCar, steering } from './car'
import { modelByName, models, type Model } from './carModels'
import { offset, type Point } from './geo'
import { cleanText, type Mode, type Wire } from './net'

// Other players. Each one gets the hero's body in a jacket of their own, a scooter or a car body
// depending on what they are doing, a name tag and, for a few seconds after they speak, a
// bubble in the style of the residents' ones. They are drawn from the poses they send, a
// fraction of a second late so that there is always a next pose to move towards.
const DELAY = 0.12,
  SHOW_NAME = 80,
  SHOW_BUBBLE = 40,
  BUBBLE_FOR = 5,
  SNAP = 60 // m/s: faster than anyone can travel, so it was a teleport (map travel)
const jackets = [0x2f6db5, 0xb5432f, 0xc79a2d, 0x7a3fa0, 0x2f9a8b, 0xd2708a, 0x5c7f2e, 0xe8e2cf]
const modes: Mode[] = ['walk', 'scooter', 'car']
const above: Record<Mode, number> = { walk: 2, scooter: 2.2, car: 1.95 }
const DPR = 2
const NAME_FONT = '700 22px Teko, "Barlow Condensed", sans-serif',
  BUBBLE_FONT = '600 15px Barlow, sans-serif'

type Sample = {
  vt: number // when it is due on screen, local seconds
  t: number // when it was sent, the sender's seconds
  x: number
  y: number
  z: number
  yaw: number
  mode: Mode
  airborne: boolean
  color: number
  model: Model
  taxi: boolean
}
// A text sprite: a canvas drawn once, kept at a fixed size on screen whatever the distance.
type Tag = { sprite: T.Sprite; w: number; h: number; dispose(): void }
type Remote = {
  id: string
  name: string
  color: string // jacket, as CSS, so the map can mark them in it
  muted: boolean
  samples: Sample[]
  avatar: ReturnType<typeof character>
  ride: T.Group
  tyres: T.Object3D[]
  car?: ReturnType<typeof remoteCar>
  carLook?: { model: Model; taxi: boolean; color: number }
  tag: Tag
  bubble?: { tag: Tag; until: number }
  started: boolean
  x: number
  z: number
  yaw: number
  step: number
  stride: number
  speed: number
  turn: number
  mode: Mode
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const scratch = document.createElement('canvas').getContext('2d')!

function tag(draw: (g: CanvasRenderingContext2D) => void, w: number, h: number): Tag {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * DPR)
  canvas.height = Math.ceil(h * DPR)
  const g = canvas.getContext('2d')!
  g.scale(DPR, DPR)
  draw(g)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.SpriteMaterial({
    map,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: false,
    fog: false,
  })
  const sprite = new T.Sprite(material)
  sprite.renderOrder = 20
  sprite.center.set(0.5, 0)
  return {
    sprite,
    w,
    h,
    dispose() {
      sprite.removeFromParent()
      map.dispose()
      material.dispose()
    },
  }
}

function nameTag(name: string) {
  scratch.font = NAME_FONT
  const w = Math.ceil(scratch.measureText(name).width) + 22,
    h = 30
  return tag(
    (g) => {
      g.beginPath()
      g.roundRect(0, 0, w, h, 5)
      g.fillStyle = '#0a0a08dd'
      g.fill()
      g.save()
      g.clip()
      g.fillStyle = '#efb552'
      g.fillRect(0, 0, 4, h)
      g.restore()
      g.font = NAME_FONT
      g.fillStyle = '#fff6dd'
      g.textAlign = 'center'
      g.fillText(name, w / 2 + 2, h * 0.77)
    },
    w,
    h,
  )
}

// Greedy word wrap that also breaks words longer than a line.
function lines(text: string, max: number) {
  const out: string[] = []
  let line = ''
  const fits = (s: string) => scratch.measureText(s).width <= max
  for (const word of text.split(' ')) {
    let rest = [...word]
    while (!fits(rest.join(''))) {
      let n = rest.length - 1
      while (n > 1 && !fits(rest.slice(0, n).join(''))) n--
      if (line) out.push(line)
      out.push(rest.slice(0, n).join(''))
      line = ''
      rest = rest.slice(n)
    }
    const next = line ? `${line} ${rest.join('')}` : rest.join('')
    if (line && !fits(next)) {
      out.push(line)
      line = rest.join('')
    } else line = next
  }
  if (line) out.push(line)
  return out.length > 7 ? [...out.slice(0, 6), out[6].slice(0, -1) + '…'] : out
}

// The same paper bubble, dark outline and tail the residents have (see .bubble in style.css).
function bubbleTag(text: string) {
  scratch.font = BUBBLE_FONT
  const rows = lines(text, 228),
    lh = 19,
    body = rows.length * lh + 13
  const w = Math.ceil(Math.max(...rows.map((r) => scratch.measureText(r).width))) + 22,
    h = body + 10
  return tag(
    (g) => {
      g.fillStyle = '#0c0b09'
      g.beginPath()
      g.roundRect(0, 3, w, body, 12)
      g.fill()
      g.fillStyle = '#fff6dd'
      g.beginPath()
      g.roundRect(0, 0, w, body, 12)
      g.moveTo(w / 2 - 7, body - 1)
      g.lineTo(w / 2, body + 7)
      g.lineTo(w / 2 + 7, body - 1)
      g.fill()
      g.font = BUBBLE_FONT
      g.fillStyle = '#1b1610'
      g.textAlign = 'center'
      rows.forEach((row, i) => g.fillText(row, w / 2, 19 + i * lh))
    },
    w,
    h,
  )
}

// Only the per-body contact shadows are ours in a scooter; the rest is shared primitives.
function free(root: T.Object3D) {
  root.removeFromParent()
  root.traverse((o) => o instanceof T.Mesh && o.geometry.type === 'PlaneGeometry' && o.geometry.dispose())
}

const finite = (n: unknown, limit: number): n is number => typeof n === 'number' && Math.abs(n) < limit

export function remotes(scene: T.Scene) {
  void document.fonts?.load(NAME_FONT, 'Aą')
  void document.fonts?.load(BUBBLE_FONT, 'Aą')
  const all = new Map<string, Remote>()
  let count = 0
  // Scratch result for at(); avoids a new object per player per frame.
  const view: Sample = {
    vt: 0,
    t: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    mode: 'walk',
    airborne: false,
    color: 0,
    model: models.sedan,
    taxi: false,
  }

  function at(r: Remote, due: number) {
    const s = r.samples,
      last = s[s.length - 1]
    if (due <= s[0].vt) return Object.assign(view, s[0])
    if (due >= last.vt) return Object.assign(view, last)
    let i = 0
    while (s[i + 1].vt < due) i++
    const a = s[i],
      b = s[i + 1],
      f = (due - a.vt) / (b.vt - a.vt),
      near = f < 0.5 ? a : b
    return Object.assign(view, {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
      yaw: a.yaw + wrap(b.yaw - a.yaw) * f,
      mode: near.mode,
      airborne: near.airborne,
      color: b.color,
      model: b.model,
      taxi: b.taxi,
    })
  }

  function add(id: string, name: string) {
    // Their own body, so that two players never share an idle sway, and their own jacket colour.
    const tint = jackets[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % jackets.length]
    const ride = scooter(scene)
    const r: Remote = {
      id,
      name,
      color: `#${tint.toString(16).padStart(6, '0')}`,
      muted: false,
      samples: [],
      avatar: character(scene, -2 - count++, { jacket: tint }),
      ride,
      tyres: ride.children.filter((m) => m.name === 'tyre-shadow'),
      tag: nameTag(name),
      started: false,
      x: 0,
      z: 0,
      yaw: 0,
      step: 0,
      stride: 0,
      speed: 0,
      turn: 0,
      mode: 'walk',
    }
    r.avatar.root.visible = ride.visible = false
    scene.add(r.tag.sprite)
    all.set(id, r)
    return r
  }

  function remove(id: string) {
    const r = all.get(id)
    if (!r) return
    all.delete(id)
    r.avatar.dispose()
    free(r.ride)
    r.car?.remove()
    r.tag.dispose()
    r.bubble?.tag.dispose()
  }

  return {
    // `who` is how the room knows them; called with the pose message of a known player.
    pose(who: { id: string; name: string }, m: Wire, now: number) {
      const { x, y, z, yaw, t, mode, airborne, carColor, carModel, taxi } = m
      if (!finite(x, 1e5) || !finite(z, 1e5) || !finite(y, 500) || !finite(yaw, 1e3) || !finite(t, 1e12))
        return
      if (!modes.includes(mode as Mode)) return
      const r = all.get(who.id) ?? add(who.id, who.name),
        last = r.samples[r.samples.length - 1]
      if (last && t <= last.t) return
      // Keep the sender's own rhythm between poses, but never run ahead of what has arrived
      // nor lag more than half a second behind it.
      let vt = now
      if (last) vt = Math.min(now, Math.max(now - 0.5, last.vt + (t - last.t)))
      if (last && Math.hypot(x - last.x, z - last.z) > SNAP * Math.max(0.05, vt - last.vt))
        r.samples.length = 0
      r.samples.push({
        vt,
        t,
        x,
        y,
        z,
        yaw,
        mode: mode as Mode,
        airborne: airborne === true,
        color: Number.isInteger(carColor) ? Math.min(0xffffff, Math.max(0, carColor as number)) : 0x497aa0,
        model: modelByName(carModel) ?? models.sedan,
        taxi: taxi === true,
      })
      while (r.samples.length > 2 && r.samples[1].vt < now - DELAY - 0.5) r.samples.shift()
    },
    remove,
    clear: () => [...all.keys()].forEach(remove),
    say(id: string, text: string, now: number) {
      const r = all.get(id),
        line = cleanText(text)
      if (!r || r.muted || !line) return
      r.bubble?.tag.dispose()
      const b = bubbleTag(line)
      b.sprite.center.y = -(r.tag.h + 4) / b.h
      scene.add(b.sprite)
      r.bubble = { tag: b, until: now + BUBBLE_FOR }
    },
    mute(id: string, on: boolean) {
      const r = all.get(id)
      if (!r) return
      r.muted = on
      if (on) {
        r.bubble?.tag.dispose()
        r.bubble = undefined
      }
    },
    // Where they are and what they are doing, for the player list and the map.
    list: () =>
      [...all.values()]
        .filter((r) => r.started)
        .map((r) => ({
          id: r.id,
          name: r.name,
          color: r.color,
          mode: r.mode,
          yaw: r.yaw,
          pos: [r.x, r.z] as Point,
          floor: r.avatar.root.position.y,
          speed: r.speed,
        })),
    update(elapsed: number, dt: number, camera: T.PerspectiveCamera, now: number) {
      // 1 css px in sprite units, so tags stay one size on screen.
      const px = (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2)) / innerHeight
      for (const r of all.values()) {
        if (!r.samples.length) continue
        const s = at(r, now - DELAY)
        if (!r.started) {
          ;[r.x, r.z, r.yaw, r.started] = [s.x, s.z, s.yaw, true]
          r.avatar.root.visible = true
        }
        const moved = Math.hypot(s.x - r.x, s.z - r.z),
          travelled = moved > 3 ? 0 : moved, // a jump is a teleport, not a run
          forward = offset([0, 0], s.yaw, 0, 1)
        const speed = dt > 0 && travelled ? ((s.x - r.x) * forward[0] + (s.z - r.z) * forward[1]) / dt : 0
        r.speed = T.MathUtils.damp(r.speed, speed, 12, dt)
        r.turn = T.MathUtils.damp(r.turn, dt > 0 && travelled ? wrap(s.yaw - r.yaw) / dt : 0, 10, dt)
        ;[r.x, r.z, r.yaw, r.mode] = [s.x, s.z, s.yaw, s.mode]

        // Walking cycle from how far they actually moved, as for the local player: longer strides
        // when sprinting, so the feet keep up with the ground.
        const sprint = Math.abs(r.speed) > 5
        r.step += travelled * (sprint ? 2.1 : 3)
        r.stride = T.MathUtils.damp(r.stride, travelled > 1e-4 ? (sprint ? 1.15 : 0.9) : 0, 10, dt)
        const body = r.avatar.root
        body.visible = s.mode !== 'car'
        body.position.set(s.x, s.y, s.z)
        body.rotation.y = s.yaw
        r.avatar.animate(elapsed, r.step, r.stride, s.mode === 'scooter', s.airborne)
        r.ride.visible = s.mode === 'scooter'
        r.ride.position.copy(body.position)
        r.ride.rotation.y = s.yaw
        r.tyres.forEach((m) => (m.visible = !s.airborne))
        if (s.mode === 'car') {
          const look = r.carLook
          if (look && (look.model !== s.model || look.taxi !== s.taxi || look.color !== s.color)) {
            r.car?.remove()
            r.car = undefined
          }
          if (!r.car) {
            r.car = remoteCar(scene, s.color, s.model, s.taxi)
            r.carLook = { model: s.model, taxi: s.taxi, color: s.color }
          }
          r.car.place([s.x, s.z], s.yaw, s.y, r.speed, steering(r.speed, r.turn), dt)
        } else if (r.car) {
          r.car.remove()
          r.car = undefined
        }

        const away = camera.position.distanceTo(body.position),
          top = s.y + above[s.mode]
        const label = r.tag
        label.sprite.visible = away < SHOW_NAME
        label.sprite.position.set(s.x, top, s.z)
        const size = away < 30 ? 1 : 1 - (0.25 * Math.min(away - 30, 50)) / 50
        label.sprite.scale.set(label.w * px * size, label.h * px * size, 1)
        const say = r.bubble
        if (say && now > say.until) {
          say.tag.dispose()
          r.bubble = undefined
        } else if (say) {
          say.tag.sprite.visible = away < SHOW_BUBBLE
          say.tag.sprite.position.set(s.x, top, s.z)
          say.tag.sprite.scale.set(say.tag.w * px, say.tag.h * px, 1)
        }
      }
    },
  }
}

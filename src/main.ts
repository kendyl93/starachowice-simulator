import './style.css'
import * as T from 'three'
import { character, people, scooter } from './actors'
import { group } from './art'
import { gameAudio } from './audio'
import { belfry } from './bells'
import { cars, fling, fly, gap, KNOCK, taxiSpot, type Fling } from './car'
import { modelName } from './carModels'
import { sunlight } from './environment'
import {
  angle,
  boundary,
  canMove,
  distance,
  district,
  elevation,
  estateStart,
  heading,
  land,
  local,
  lowerY,
  offset,
  route,
  seats,
  solid,
  start,
  upperY,
  woodenDeck,
  type Point,
} from './geo'
import { startCounter } from './counter'
import { kamil } from './kamil'
import { kamilShop } from './kamilShop'
import { kursMode } from './kursMode'
import { piotr, sit } from './piotr'
import { START } from './kurs'
import { komis } from './komis'
import { lobby, remembered } from './lobby'
import { multiplayer } from './multiplayer'
import { pedestrians } from './pedestrians'
import { pocketHud } from './pocket'
import { POCKET } from './boosts'
import { destinations, radar } from './radar'
import { save } from './save'
import { shop } from './shop'
import { taxis } from './taxis'
import { passersby, speech } from './speech'
import { taxi } from './taxi'
import { town } from './town'
import { traffic, type Pose } from './traffic'
import { world } from './world'

const el = (id: string) => document.getElementById(id)!
const canvas = el('game') as HTMLCanvasElement
const overlay = el('overlay')
const atlas = el('atlas')
const keys = new Set<string>()
const touch = matchMedia('(pointer: coarse)').matches
const audio = gameAudio(el('audio'))
const chatter = speech(audio, el('markers'))

function init() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(54, 1, 0.09, 1750)
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6, 2000 / innerWidth))
    renderer.setSize(innerWidth, innerHeight, false)
  }
  resize()
  window.addEventListener('resize', resize)
  scene.add(new T.HemisphereLight(0xfff4ee, 0xc8af91, 1.32))
  const sun = new T.DirectionalLight(0xffd59b, 2.48)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { top: 29, bottom: -29, left: -29, right: 29, near: 0.4, far: 130 })
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00018
  scene.add(sun, sun.target)
  const online = multiplayer(scene)
  const updateWorld = world(scene)
  // Piotr sits on the real bench, now that Lelewela is built.
  const piotrIndex = people.findIndex((p) => p.name === 'Piotr')
  if (sit(seats)) {
    people[piotrIndex].pos = piotr.at
    people[piotrIndex].floor = land(piotr.at)
  }
  const updateTraffic = traffic(scene)
  const car = cars(scene, audio)
  if (import.meta.env.DEV) Object.assign(window, { __car: car })
  const store = shop((id) => car.setCab(taxis[id].model, komis.parking))
  const kamilIndex = people.findIndex((p) => p.name === 'Kamil')
  const kamilStore = kamilShop((line) => audio.speak(line, kamilIndex))
  if (new URLSearchParams(location.search).has('tune'))
    void import('./tuning').then((m) => m.tuning(car.kind))
  const life = pedestrians(scene, chatter, updateTraffic, () => !overlay.hidden || !atlas.hidden)
  const remarks = passersby(chatter, life.crowd)
  const cab = taxi(scene, chatter)
  const shared = town(online, life, updateTraffic, chatter)
  const drawMap = radar()
  const player = character(scene),
    ride = scooter(scene)
  const tyreShadows = ride.children.filter((m) => m.name === 'tyre-shadow')
  let thrown: Fling | undefined
  function park(p: Point, yaw: number, y: number) {
    thrown = undefined
    ride.rotation.z = 0
    const parked = offset(p, yaw, 1.74, 1.54)
    ride.position.set(parked[0], elevation(parked, y), parked[1])
    ride.rotation.y = yaw + 0.83
  }
  let starting = true,
    frameDt = 0,
    peeking = 0
  const markers: HTMLElement[] = []
  function marker(name: string, quest = false) {
    const m = document.createElement('div')
    m.className = quest ? 'marker' : 'marker chat'
    m.innerHTML = `<i><span>${quest ? '!' : '•••'}</span></i><b>${name}</b>`
    el('markers').append(m)
    markers.push(m)
    return m
  }
  const npcs = people.map(({ name }, i) => {
    marker(name, i === 0 || i === piotrIndex)
    return character(scene, i)
  })
  const targetMarker = marker('', true)
  const cabMarker = marker('Taxi', true)
  const checkpoint = group(scene)
  const gold = new T.MeshBasicMaterial({
    color: 0xffcc13,
    transparent: true,
    opacity: 0.85,
    side: T.DoubleSide,
  })
  const ring = new T.Mesh(new T.RingGeometry(2.65, 2.99, 48), gold)
  ring.rotation.x = -Math.PI / 2
  checkpoint.add(ring)
  const wall = new T.Mesh(new T.CylinderGeometry(3, 3, 1.82, 48, 1, true), gold.clone())
  wall.material.opacity = 0.18
  wall.position.y = 0.91
  checkpoint.add(wall)

  const ready = -1,
    done = -2
  let stage = ready,
    elapsed = 0,
    raceStart = 0,
    finishTime = 0
  const initialPitch = 0.145
  let floor = land(estateStart),
    metres = 0,
    energy = 1,
    exhausted = false
  let position: Point = [...estateStart],
    yaw = 0,
    facing = 0,
    pitch = initialPitch
  let height = 0,
    vY = 0,
    riding = false,
    speed = 0,
    step = 0,
    stride = 0
  let warning = '',
    warnUntil = 0,
    dragging = false
  const visits = people.map(() => 0)
  park(position, yaw, floor)
  const racing = () => stage >= 0
  const goal = () =>
    cab.target() ?? kurs.target() ?? (racing() ? route[stage] : stage === ready ? people[0].pos : null)
  const nearest = () =>
    car.driving()
      ? -1
      : people.findIndex(
          ({ pos, floor: y }, i) =>
            (i !== 0 || !racing()) && Math.abs(y - floor) < 1.9 && distance(pos, position) < 3.25,
        )
  function notify(message: string, seconds = 1.8) {
    warning = message
    warnUntil = elapsed + seconds
  }
  // The panels that share the overlay with the dialog; one is open at a time.
  const panels = ['shop', 'kamil', 'piotr', 'kurs-result']
  function close() {
    audio.stopSpeech()
    overlay.hidden = true
    for (const id of panels) el(id).hidden = true
    el('dialog').hidden = false
    canvas.focus()
    keys.clear()
    kurs.closed()
  }
  // Everything that runs in the world goes quiet while a panel is open.
  function halt() {
    chatter.hush()
    online.closeChat()
    audio.drive(0)
    audio.cars([])
    keys.clear()
    dragging = false
  }
  function openShop() {
    halt()
    store.open()
    el('dialog').hidden = true
    el('shop').hidden = false
    overlay.hidden = false
    el('shop-close').focus()
  }
  el('shop-close').onclick = close
  function openKamil() {
    halt()
    kamilStore.open()
    el('dialog').hidden = true
    el('kamil').hidden = false
    overlay.hidden = false
    el('kamil-close').focus()
  }
  el('kamil-close').onclick = close
  function openPanel(id: string, focus: string) {
    halt()
    for (const p of panels) el(p).hidden = p !== id
    el('dialog').hidden = true
    overlay.hidden = false
    el(focus).focus()
  }
  const pocket = pocketHud(notify, () => !overlay.hidden || !atlas.hidden)
  // Kurs dnia: Piotr's offer, the run and the board. The taxi is put on the start line and entered here.
  const kurs = kursMode(scene, {
    say: (line) => audio.speak(line, piotrIndex),
    ping: (freq, volume) => audio.ping(freq, volume),
    place() {
      if (riding) {
        riding = false
        park(START, taxiSpot.yaw, land(START))
      }
      height = vY = speed = 0
      updateTraffic.clear(START, 16)
      car.enterCab(taxis[save.selected].model, { p: START, yaw: taxiSpot.yaw })
      position = car.at()
      floor = car.floor()
      yaw = facing = car.yaw()
      pitch = initialPitch
      lastMap = -1
      audio.radio(true)
    },
    leave() {
      const door = car.driving() ? car.exit(true) : undefined
      if (!door) return
      position = door
      floor = elevation(door, floor)
      speed = 0
      audio.radio(false)
    },
    open: openPanel,
    close,
    notify,
    car: () => save.selected,
    nick: remembered,
  })
  if (import.meta.env.DEV) Object.assign(window, { __kurs: kurs })
  function dialog(
    tag: string,
    title: string,
    text: string,
    action = 'Wróć do gry',
    accept?: () => void,
    back = 'Wróć',
  ) {
    halt()
    overlay.hidden = false
    el('tag').textContent = tag
    el('title').textContent = title
    el('text').textContent = text
    el('confirm').textContent = action
    el('confirm').onclick = () => {
      close()
      accept?.()
    }
    el('back').textContent = back
    el('back').hidden = !accept
    el('back').onclick = close
    el('confirm').focus()
  }
  function reset(again = false) {
    cab.stop()
    kurs.stop()
    car.exit(true)
    stage = ready
    position = again ? [...start] : [...estateStart]
    people[0].pos = local(-1.47, 9.7)
    people[0].floor = upperY
    floor = again ? upperY : land(position)
    metres = 0
    energy = 1
    exhausted = false
    lastMap = -1
    previousDistrict = ''
    yaw = facing = again ? heading : 0
    pitch = again ? 0.207 : initialPitch
    riding = false
    height = speed = vY = warnUntil = 0
    park(position, yaw, floor)
    el('mount').textContent = 'Hulajnoga'
    el('shift').textContent = 'Sprint'
    el('status').textContent = 'Misja poboczna'
    el('objective').textContent = 'Porozmawiaj z panią Krysią'
    markers[0].className = 'marker'
    markers[0].querySelector('span')!.textContent = '!'
  }
  function pause() {
    audio.silence()
    dialog(district(position), 'Pauza', 'Krysia też musi czasem odpocząć.', 'Wznów')
    el('back').hidden = false
    el('back').textContent = 'Od początku'
    el('back').onclick = () => {
      reset()
      close()
    }
  }
  const phoneHelp =
    'Drążek po lewej  —  chodzenie i hulajnoga\nPrzeciągnięcie palcem po ekranie  —  kamera\nSkok  —  skok\nWsiądź, Hulajnoga, Wejdź do Komisu, Rozmawiaj  —  przyciski pojawiają się, gdy jesteś przy celu\nMapa w rogu  —  mapa i szybka podróż\n\nW aucie drążek zmienia się w pasek: przesuń kciuk w bok, żeby skręcić, puść, żeby jechać prosto. Po prawej: Gaz, Hamulec (stojąc cofa) i Ręczny. Wysiądź jest u góry, z dala od pedałów. Gdy auto utknie, pojawia się „Ustaw na drodze”. Jeździ się wygodniej z telefonem obróconym poziomo.'
  function help() {
    audio.silence()
    dialog(
      district(position),
      'Sterowanie',
      touch
        ? phoneHelp
        : 'W A S D  —  poruszanie się\nMysz + przeciągnięcie  —  kamera\nStrzałki  —  obrót i nachylenie kamery\nShift  —  sprint lub turbo\nSpacja  —  skok\nE  —  wsiądź do auta lub na hulajnogę, wysiądź\nF  —  porozmawiaj\nT  —  czat z innymi graczami\nTab  —  lista graczy (kto jest online)\nM  —  mapa i szybka podróż\nEsc  —  pauza / powrót\n\nNa hulajnodze skręcaj klawiszami A i D. Czerwony pasek pokazuje zapas energii.\n\nPodejdź do zaparkowanego auta i naciśnij E. W  —  gaz, S  —  hamulec i wsteczny, A / D  —  kierownica, Spacja  —  ręczny, R  —  radio (kolejna stacja), a gdy auto utknie, R lub przycisk „Ustaw na drodze” stawia je na najbliższej drodze. Podczas wyścigu auta zostają na parkingu.',
    )
  }
  el('pause').onclick = pause
  el('help').onclick = help
  function toggleMap() {
    if (!overlay.hidden) return
    atlas.hidden = !atlas.hidden
    keys.clear()
    dragging = false
    if (!atlas.hidden) {
      online.closeChat()
      el('legend-players').hidden = !online.active()
      audio.silence()
      const travelLocked = racing() || kurs.busy()
      for (const b of el('destinations').querySelectorAll('button')) b.disabled = travelLocked
      el('guide').textContent = travelLocked
        ? 'Dokończ wyścig, aby skorzystać z szybkiej podróży.'
        : 'Jedź niebieską trasą przez Żytnią albo wybierz miejsce z listy. G oznacza gastronomię.'
      drawMap(position, yaw, goal(), stage, online.positions(), car.cab())
    } else canvas.focus()
  }
  el('radar').onclick = toggleMap
  el('return').onclick = toggleMap
  for (const d of destinations) {
    const b = document.createElement('button')
    b.textContent = d.name
    b.onclick = () => {
      if (racing() || kurs.busy()) return
      if (!canMove(d.point)) {
        el('guide').textContent = 'Miejsce niedostępne. Wybierz inny przystanek.'
        return
      }
      car.exit(true)
      position = [...d.point]
      yaw = facing = d.yaw
      pitch = d.pitch ?? initialPitch
      floor = d.point === start ? upperY : land(position)
      speed = height = vY = warnUntil = 0
      lastMap = -1
      if (!riding) park(position, yaw, floor)
      toggleMap()
    }
    el('destinations').appendChild(b)
  }
  function talk() {
    const i = nearest()
    if (i < 0) return
    const npc = people[i]
    if (i === piotrIndex) return kurs.open()
    if (i === 0 && stage === ready) {
      dialog(
        'Wyścig z panią Krysią',
        npc.name,
        npc.lines[0] +
          '\n\nPrzejdź przez 5 żółtych punktów. Przy drugim skręć w prawo i zejdź schodami na dolny pomost.',
        'Ścigamy się!',
        () => {
          stage = 0
          raceStart = elapsed
          yaw = facing = angle(position, route[0])
          el('status').textContent = 'Wyścig trwa'
          audio.ping(820)
        },
        'Może później',
      )
      audio.speak(npc.lines[0], i)
    } else {
      const text = i === 0 ? npc.lines[1] : npc.lines[visits[i]++ % npc.lines.length]
      if (i === 0) dialog(district(position), npc.name, text)
      else dialog(district(position), npc.name, text, 'Pogadaj dalej', talk, 'Na razie!')
      audio.speak(text, i)
      // Other players see the line over the resident. Krysia stays out: she races each one apart.
      if (i) shared.said(npc, text)
    }
  }
  function race() {
    if (!racing()) return
    if (distance(position, route[stage]) < 2.25 && Math.abs(floor - (stage < 2 ? upperY : lowerY)) < 1.7) {
      audio.ping(560 + stage * 120, 0.35)
      stage++
    }
    if (stage === route.length) {
      stage = done
      finishTime = elapsed
      speed = 0
      people[0].pos = [-155, 9.5]
      people[0].floor = lowerY
      markers[0].className = 'marker chat'
      markers[0].querySelector('span')!.textContent = '•••'
      const score = `Twój czas: ${(elapsed - raceStart).toFixed(1).replace('.', ',')} s`
      el('status').textContent = 'Misja ukończona'
      el('objective').textContent = score
      dialog('Meta  •  ' + score, 'Pani Krysia', people[0].lines[1], 'Zwiedzaj dalej')
      audio.speak(people[0].lines[1], 0)
      el('back').hidden = false
      el('back').textContent = 'Powtórz'
      el('back').onclick = () => {
        reset(true)
        close()
      }
    } else {
      el('objective').textContent =
        `Punkt ${stage + 1} z ${route.length}   •   ${(elapsed - raceStart).toFixed(1).replace('.', ',')} s`
    }
  }
  // E: leave the car, else get off the scooter, else take a car within reach, else summon the scooter.
  const enterable = () =>
    !riding && !racing() && !height && !car.driving() ? car.near(position, floor) : undefined
  const atKomis = () => !riding && !racing() && !height && !car.driving() && komis.near(position)
  const atKamil = () => !riding && !racing() && !height && !car.driving() && kamil.near(position, floor)
  const atPiotr = () =>
    !riding &&
    !racing() &&
    !height &&
    !car.driving() &&
    piotr.near(position) &&
    Math.abs(people[piotrIndex].floor - floor) < 1.9
  function use() {
    if (kurs.active())
      return notify(
        touch ? 'Kurs dnia: Od nowa lub Zakończ u góry' : 'Kurs dnia: Backspace – od nowa, Esc – przerwij',
      )
    if (car.driving()) {
      if (Math.abs(car.speed()) > 2.5) return notify('Zatrzymaj auto, żeby wysiąść')
      const door = car.exit()
      if (!door) return notify('Za ciasno, żeby otworzyć drzwi')
      position = door
      floor = elevation(door, floor)
      speed = 0
      audio.radio(false)
      return audio.ping(410)
    }
    const spot = enterable()
    if (!spot)
      return atKomis() ? openShop() : atKamil() ? openKamil() : atPiotr() ? kurs.open() : toggleRide()
    car.enter(spot)
    position = car.at()
    floor = car.floor()
    yaw = facing = car.yaw()
    speed = 0
    audio.radio(true) // Inside the tap: phones only start media from a gesture.
    audio.ping(520)
    notify(
      touch
        ? 'Za kółkiem!  •  Pasek – kierownica'
        : 'Za kółkiem!  •  W / S – gaz i hamulec, A / D – kierownica  •  R – radio',
      2.6,
    )
  }
  function unstick() {
    // A run is never moved by hand: the server would see the jump. The player restarts it instead.
    if (!car.driving() || kurs.active()) return
    if (!car.unstick())
      return notify(
        Math.abs(car.speed()) > 2 ? 'Zwolnij, żeby ustawić auto na drodze' : 'Brak wolnego miejsca na drodze',
      )
    position = car.at()
    floor = car.floor()
    facing = car.yaw()
    speed = 0
    audio.ping(480)
    notify('Auto ustawione na drodze')
  }
  function tune() {
    if (!car.driving()) return
    audio.tune()
    notify(`Radio • ${audio.station()}`)
  }
  // The car throws people and the parked scooter aside; at a crawl it just pushes the scooter.
  function kick(c: Pose) {
    const at: Point = [ride.position.x, ride.position.z],
      fast = Math.abs(c.speed) > KNOCK
    let flew = shared.knock(c)
    if (!riding && gap(c, at) < 0.55) {
      if (fast && !thrown) flew++
      thrown = fling(c, at, fast ? 0.55 : 0)
    }
    return flew
  }
  function toggleRide() {
    if (height > 0.01) return
    thrown = undefined
    ride.rotation.z = 0
    riding = !riding
    speed = 0
    if (!riding) {
      const spot =
        [1, -1, 1.8, -1.8]
          .map((x) => offset(position, yaw, x, 0))
          .find((p) => canMove(p, floor) && people.every(({ pos }) => distance(p, pos) > 0.9)) ?? position
      ride.position.set(spot[0], elevation(spot, floor), spot[1])
      ride.rotation.y = yaw + 0.4
    } else {
      facing = yaw
      notify('Tryb Kukiryniarza!  •  A / D – skręcaj')
    }
    el('mount').textContent = riding ? 'Zsiądź' : 'Hulajnoga'
    el('shift').textContent = riding ? 'Turbo' : 'Sprint'
    audio.ping(riding ? 640 : 410)
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' || (!atlas.hidden && e.code === 'Escape')) {
      if (!e.repeat) toggleMap()
      return
    }
    if (!atlas.hidden) return
    if (e.code === 'Escape') {
      // The start panel has to be answered; a list or the dialog closes before the pause does.
      if (!e.repeat && !starting) {
        if (!overlay.hidden) close()
        else if (!online.closePlayers()) pause()
      }
      return
    }
    if (!overlay.hidden || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Tab') {
      // Hold to peek at the list, tap to keep it open, tap again to close it.
      e.preventDefault()
      if (e.repeat) return
      if (online.playersOpen()) online.closePlayers()
      else if (online.togglePlayers()) peeking = performance.now()
      return
    }
    if (e.code === 'KeyT' && online.active()) {
      e.preventDefault()
      if (!e.repeat) {
        keys.clear()
        online.openChat()
      }
      return
    }
    if (e.code === 'Backspace' && kurs.active()) {
      e.preventDefault()
      if (!e.repeat) kurs.restart()
      return
    }
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    keys.add(e.code)
    if (e.repeat) return
    if (e.code === 'KeyH') help()
    if (e.code === 'KeyF') talk()
    if (e.code === 'KeyE') use()
    if (/^Digit[1-9]$/.test(e.code) && Number(e.code.slice(5)) <= POCKET)
      pocket.use(Number(e.code.slice(5)) - 1)
    if (e.code === 'KeyR') {
      if (kurs.active() && car.stuck()) notify('Kurs dnia: Backspace – od nowa')
      else car.stuck() ? unstick() : tune()
    }
    if (e.code === 'Space' && height === 0 && !car.driving()) {
      vY = 5.6
      audio.ping(350)
    }
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'Tab' && peeking && performance.now() - peeking > 350) online.closePlayers()
    if (e.code === 'Tab') peeking = 0
  })
  window.addEventListener('blur', () => {
    keys.clear()
    dragging = false
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && overlay.hidden && atlas.hidden) pause()
  })
  let chase = 0
  let lookX = 0,
    lookY = 0,
    lookedAt = -9
  canvas.onpointerdown = (e) => {
    dragging = true
    lookX = e.clientX
    lookY = e.clientY
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onlostpointercapture = () => {
    dragging = false
    lookedAt = elapsed
  }
  canvas.onpointermove = (e) => {
    const dx = e.clientX - lookX,
      dy = e.clientY - lookY
    lookX = e.clientX
    lookY = e.clientY
    if (!dragging || !overlay.hidden) return
    lookedAt = elapsed
    yaw -= dx * 0.0046
    pitch = T.MathUtils.clamp(pitch + dy * 0.003, -0.06, 1.04)
  }
  const stick = el('stick'),
    knob = stick.querySelector('i')!
  let stickPointer = -1,
    stickX = 0,
    stickY = 0
  function setStick(dx: number, dy: number) {
    const max = 40,
      len = Math.hypot(dx, dy),
      clamped = Math.min(len, max)
    knob.setAttribute(
      'style',
      len ? `transform:translate(${(dx / len) * clamped}px,${(dy / len) * clamped}px)` : '',
    )
    keys.delete('KeyW')
    keys.delete('KeyA')
    keys.delete('KeyS')
    keys.delete('KeyD')
    keys.delete('ShiftLeft')
    const dead = 10
    if (dy < -dead) keys.add('KeyW')
    if (dy > dead) keys.add('KeyS')
    if (dx < -dead) keys.add('KeyA')
    if (dx > dead) keys.add('KeyD')
    if (len > max * 0.72) keys.add('ShiftLeft')
  }
  stick.addEventListener('pointerdown', (e) => {
    stickPointer = e.pointerId
    stick.setPointerCapture(e.pointerId)
    const r = stick.getBoundingClientRect()
    stickX = r.left + r.width / 2
    stickY = r.top + r.height / 2
    setStick(e.clientX - stickX, e.clientY - stickY)
  })
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointer) setStick(e.clientX - stickX, e.clientY - stickY)
  })
  const releaseStick = (e: PointerEvent) => {
    if (e.pointerId === stickPointer) {
      stickPointer = -1
      setStick(0, 0)
    }
  }
  stick.addEventListener('pointerup', releaseStick)
  stick.addEventListener('pointercancel', releaseStick)
  stick.addEventListener('lostpointercapture', releaseStick)
  // In the car the stick gives way to a steering strip and held pedals, each on its own pointer so
  // both thumbs work at once. Steering eases in, so a small nudge holds a gentle curve and full lock
  // needs the rim; the strip keeps that curve and gas stays full while held, like W.
  const ease = (across: number) => Math.sign(across) * Math.max(0, (Math.abs(across) - 0.12) / 0.88) ** 2
  const strip = el('strip'),
    wheel = strip.querySelector('i')!
  let stripPointer = -1,
    wheelSteer = 0,
    stripBox = strip.getBoundingClientRect(),
    reach = 1
  function setStrip(clientX: number) {
    const across = T.MathUtils.clamp((clientX - stripBox.left - stripBox.width / 2) / reach, -1, 1)
    wheelSteer = ease(across)
    wheel.style.transform = `translateX(${across * reach}px)`
  }
  function releaseStrip() {
    stripPointer = -1
    wheelSteer = 0
    wheel.style.transform = ''
    strip.classList.remove('held')
  }
  strip.addEventListener('pointerdown', (e) => {
    if (!overlay.hidden || !atlas.hidden) return
    stripBox = strip.getBoundingClientRect()
    reach = (stripBox.width - wheel.offsetWidth) / 2
    stripPointer = e.pointerId
    strip.classList.add('held')
    strip.setPointerCapture(e.pointerId)
    setStrip(e.clientX)
  })
  strip.addEventListener('pointermove', (e) => {
    if (e.pointerId === stripPointer) setStrip(e.clientX)
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
    strip.addEventListener(end, (e) => {
      if ((e as PointerEvent).pointerId === stripPointer) releaseStrip()
    })
  // A thumb rolls between the pedals without lifting, so a pedal is whatever each finger is over now
  // (a finger between two pedals keeps its last one), and the brake beats the gas.
  const pedalKeys = [
    ['gasBtn', 'KeyW'],
    ['brakeBtn', 'KeyS'],
    ['handBtn', 'Space'],
  ] as const
  const fingers = new Map<number, string>(),
    pressed = new Set<string>()
  let pedalBoxes: [string, DOMRect][] = []
  function refreshPedals() {
    const over = new Set(fingers.values())
    for (const [id, code] of pedalKeys) {
      el(id).classList.toggle('on', over.has(code))
      if (over.has(code) && !(code === 'KeyW' && over.has('KeyS'))) {
        keys.add(code)
        pressed.add(code)
      } else if (pressed.delete(code)) keys.delete(code)
    }
  }
  function slide(e: PointerEvent) {
    const code = pedalBoxes.find(
      ([, r]) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom,
    )?.[0]
    if (code) fingers.set(e.pointerId, code)
    refreshPedals()
  }
  const pedalPad = el('pedals')
  pedalPad.addEventListener('pointerdown', (e) => {
    if (!overlay.hidden || !atlas.hidden) return
    const hit = (e.target as Element).closest('button')
    if (!hit) return
    pedalBoxes = pedalKeys.map(([id, code]) => [code, el(id).getBoundingClientRect()])
    hit.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, pedalKeys.find(([id]) => id === hit.id)![1])
    slide(e)
  })
  pedalPad.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) slide(e)
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'])
    pedalPad.addEventListener(end, (e) => {
      if (fingers.delete((e as PointerEvent).pointerId)) refreshPedals()
    })
  // If the browser loses a pointerup, no finger on the screen means nothing is held.
  const lastFingerUp = (e: TouchEvent) => {
    if (e.touches.length) return
    releaseStrip()
    if (fingers.size) {
      fingers.clear()
      refreshPedals()
    }
  }
  document.addEventListener('touchend', lastFingerUp)
  document.addEventListener('touchcancel', lastFingerUp)
  // Getting in or out swaps the layout; whatever a thumb was holding is let go.
  function releaseDriveTouch() {
    if (stickPointer >= 0) {
      stickPointer = -1
      setStick(0, 0)
    }
    releaseStrip()
    if (fingers.size) {
      fingers.clear()
      refreshPedals()
    }
  }
  if (touch) {
    // A held thumb must never start a text selection or the long-press menu.
    const typing = (e: Event) => e.target instanceof HTMLInputElement
    const noSelect = (e: Event) => {
      if (!typing(e)) e.preventDefault()
    }
    document.addEventListener('selectstart', noSelect)
    document.addEventListener('contextmenu', noSelect)
    el('touch').addEventListener('pointerdown', (e) => {
      e.preventDefault()
      getSelection()?.removeAllRanges()
    })
    canvas.addEventListener('pointerdown', () => getSelection()?.removeAllRanges())
  }
  el('jumpBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden || car.driving()) return
    if (height === 0) {
      vY = 5.6
      audio.ping(350)
    }
  })
  el('rideBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    use()
  })
  el('unstick').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    unstick()
  })
  el('radioBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    tune()
  })
  el('talkBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    talk()
  })
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  function move(dt: number) {
    elapsed += dt
    const x = axis('KeyD', 'KeyA'),
      z = axis('KeyW', 'KeyS')
    const boost = !exhausted && (keys.has('ShiftLeft') || keys.has('ShiftRight'))
    yaw -= (axis('ArrowRight', 'ArrowLeft') * 2.4 + (riding ? x * 1.97 : 0)) * dt
    pitch = T.MathUtils.clamp(pitch + axis('ArrowDown', 'ArrowUp') * dt, -0.06, 1.04)
    // A knocked scooter tumbles, slides and stays where it settles.
    if (thrown) {
      const p = fly(thrown, [ride.position.x, ride.position.z], dt),
        roll = Math.atan2(Math.sin(ride.rotation.z), Math.cos(ride.rotation.z))
      ride.position.set(p[0], elevation(p, ride.position.y - thrown.h) + thrown.h, p[1])
      ride.rotation.y += thrown.turn * dt * (thrown.h > 0 ? 1 : thrown.rest ? 0 : 0.4)
      ride.rotation.z = thrown.h > 0 ? thrown.spin : T.MathUtils.damp(roll, 0, 10, dt)
      if (thrown.rest && Math.abs(ride.rotation.z) < 0.01) thrown = undefined
    }
    if (car.driving()) {
      // On the line the car is held while the numbers count down.
      const held = kurs.frozen()
      const steer = held ? 0 : stripPointer >= 0 ? wheelSteer : x
      const travelled = car.drive(dt, held ? 0 : z, steer, held || keys.has('Space'), kick)
      position = car.at()
      floor = car.floor()
      speed = car.speed()
      facing = car.yaw()
      // Chase cam: swing back behind the car unless the player is looking around. On a phone it swings
      // faster in turns and waits about 2 s after the last swipe before it comes back.
      const lag = touch ? T.MathUtils.clamp((elapsed - lookedAt - 1.6) / 0.8, 0, 1) : 1
      const swing = touch ? 2.6 + 2.2 * Math.abs(steer) : 2.6
      if (!dragging)
        yaw += Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw)) * Math.min(1, dt * swing * lag)
      metres += travelled
      energy = Math.min(1, energy + dt * 0.175)
      exhausted = energy < 0.32 && exhausted
      height = vY = stride = 0
      audio.drive(0)
      audio.radio(true)
      audio.ring(distance(position, belfry))
      if (!audio.radioOn()) remarks(elapsed, position, floor, false, (who) => life.busy(who))
      return
    }
    const dir = riding ? yaw : yaw - Math.atan2(x, z)
    if (riding) {
      speed = T.MathUtils.damp(speed, z * (z < 0 ? 4 : boost ? 16 : 9), z ? 4 : 7, dt)
      facing = yaw
    } else {
      speed = x || z ? (boost ? 7 : 3.8) : 0
      if (speed) facing += Math.atan2(Math.sin(dir - facing), Math.cos(dir - facing)) * Math.min(1, dt * 16)
      // Walking on the touch stick, the camera drifts in behind the walker, so one thumb can steer.
      // The sine leaves a walk straight back at the camera alone instead of spinning it round.
      if (speed && stickPointer >= 0 && !dragging) yaw += Math.sin(facing - yaw) * 1.4 * dt
    }
    const before = position
    // Small steps prevent turbo from crossing the narrowest fence or wall.
    const n = Math.ceil(Math.abs(speed * dt) / 0.18)
    for (let j = 0; j < n; j++) {
      const next = offset(position, dir, 0, (speed * dt) / n)
      if (canMove(next, floor)) position = next
      else if (canMove([next[0], position[1]], floor)) position = [next[0], position[1]]
      else if (canMove([position[0], next[1]], floor)) position = [position[0], next[1]]
      floor = elevation(position, floor)
      if (boundary(next)) notify('Tu kończy się mapa. Zawróć nad zalew!', 1)
    }
    const travelled = distance(before, position)
    metres += travelled
    energy = T.MathUtils.clamp(energy + dt * (boost && travelled ? -0.061 : 0.175), 0, 1)
    if (energy === 0) exhausted = true
    if (energy > 0.32) exhausted = false
    if (travelled < 0.0001) speed = 0
    // Longer strides when sprinting, so the feet keep up with the ground.
    step += travelled * (speed > 5 ? 2.1 : 3)
    vY -= 16 * dt
    height = Math.max(0, height + dt * vY)
    if (!height) vY = 0
    stride = T.MathUtils.damp(stride, travelled ? (speed > 5 ? 1.15 : 0.9) : 0, 10, dt)
    // A wheel against a wall shouldn't sound like it's still doing 50 km/h.
    audio.drive(riding && dt > 0 ? travelled / dt : 0, z !== 0, height > 0, riding && woodenDeck(position))
    audio.radio(false)
    audio.ring(distance(position, belfry))
    race()
    remarks(elapsed, position, floor, riding, (who) => (who === people[0] && racing()) || life.busy(who))
  }
  function renderScene() {
    const [x, z] = position
    player.root.position.set(x, floor + 0.025 + height, z)
    online.pose({
      x,
      y: car.driving() ? floor : floor + 0.025 + height,
      z,
      yaw: facing,
      mode: car.driving() ? 'car' : riding ? 'scooter' : 'walk',
      stride,
      airborne: height > 0,
      carColor: car.color(),
      carModel: modelName(car.model()) ?? 'sedan',
      taxi: car.inCab(),
    })
    player.root.rotation.y = facing
    player.animate(elapsed, step, stride, riding, height > 0)
    tyreShadows.forEach((m) => (m.visible = !riding || !height))
    ride.visible = true
    if (riding) {
      ride.position.copy(player.root.position)
      ride.rotation.y = yaw
    }
    sun.target.position.set(x, floor, z)
    sun.position.copy(sun.target.position).addScaledVector(sunlight, 64)
    // On a phone the chase camera backs away with speed and aims higher above the car, so the car drops
    // on screen and more road shows ahead. Portrait keeps the car clear of the steering strip.
    chase = car.driving()
      ? T.MathUtils.damp(chase, T.MathUtils.clamp(Math.abs(speed) / 26, 0, 1), 2.4, frameDt)
      : 0
    const radius = car.driving() ? 7.6 + (touch ? 6 * chase : 0) : riding ? 5.6 : 4.52
    const lift = car.driving() ? 1.95 + (touch ? (innerWidth > innerHeight ? 2.4 : 0.7) * chase : 0) : 1.36
    let length = radius * Math.cos(pitch)
    for (let d = 0.35; d < length; d += 0.2) {
      const behind = offset(position, yaw, 0, -d)
      if (solid(behind, 0.14) || land(behind) > floor + lift - 0.39 + Math.tan(pitch) * d) {
        length = Math.max(0.18, d - 0.21)
        break
      }
    }
    const eye = offset(position, yaw, 0, -length)
    camera.position.set(eye[0], floor + lift + height * 0.65 + Math.tan(pitch) * length, eye[1])
    camera.rotation.set(-pitch, yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
    player.root.visible = length > 1.2 && !car.driving()
    if (riding) ride.visible = player.root.visible
    updateWorld(elapsed, camera)
    moveTown(frameDt)
    audio.cars(updateTraffic.nearby(position), [camera.position.x, camera.position.z], yaw)
    npcs.forEach(({ root, animate }, i) => {
      const { p, yaw, step, stride } = life.pose(i)
      root.visible = i !== 0 || !racing()
      root.position.set(p[0], people[i].floor + 0.03, p[1])
      root.rotation.y = yaw
      life.tip(i, root)
      animate(elapsed, step, stride, false, false, !!people[i].seated)
      label(
        markers[i],
        p,
        people[i].floor + 1.97,
        root.visible &&
          (i === 0
            ? stage === ready || distance(position, p) < 12
            : distance(position, p) < (i === piotrIndex ? 40 : 10)),
      )
    })
    // In a Kurs dnia run the taxi is only a car: no passenger, no fare.
    const job = car.inCab() && !kurs.busy()
    if (job !== cab.active()) {
      if (job) cab.start(position)
      else cab.stop()
    }
    pocket.update(cab.active())
    cab.update({ pos: position, floor, speed, yaw, carYaw: car.yaw(), camera, t: elapsed }, frameDt)
    kurs.update({ pos: position, yaw, carYaw: car.yaw(), camera, t: elapsed }, frameDt)
    const parkedCab = car.cab()
    if (parkedCab) label(cabMarker, parkedCab, land(parkedCab) + 2.9, distance(position, parkedCab) > 4)
    else cabMarker.hidden = true
    chatter.update(elapsed, camera, position)
    checkpoint.visible = racing()
    targetMarker.hidden = !racing()
    if (racing()) {
      const p = route[stage]
      const level = stage < 2 ? upperY : lowerY
      checkpoint.position.set(p[0], level + 0.08, p[1])
      targetMarker.querySelector('b')!.textContent =
        `${stage === 4 ? 'Meta' : stage === 2 ? 'Schodami w dół' : 'Punkt ' + (stage + 1)} • ${Math.round(distance(position, p))} m`
      label(targetMarker, p, level + 2.44, true)
    }
    online.update(elapsed, frameDt, camera)
    renderer.render(scene, camera)
  }
  // Pedestrians and traffic, on their own clock: in multiplayer the world keeper keeps them going
  // for everyone even while its own game is paused.
  let townClock = 0
  function moveTown(dt: number) {
    townClock += dt
    const s = shared.update(dt, {
      pos: position,
      floor,
      mode: car.driving() ? 'car' : riding ? 'scooter' : 'walk',
      scooter: [ride.position.x, ride.position.z],
      cars: car.bodies(),
    })
    life.update(townClock, s.bodies, s.keep)
    updateTraffic(townClock, s.centres, s.obstacles, life.road, s.cars, s.keep)
  }
  function label(m: HTMLElement, p: Point, h: number, show: boolean) {
    const v = new T.Vector3(p[0], h, p[1]).project(camera)
    m.hidden = !show || v.z > 1 || v.z < 0 || Math.abs(v.x) > 1 || distance(position, p) > 55
    if (m.hidden) return
    m.style.left = (1 + v.x) * 50 + '%'
    m.style.top = `calc(${(1 - v.y) * 50}% + ${Math.sin(elapsed * 2.4) * 3}px)`
  }
  let wasDriving = false,
    stuckShown = false
  function rotateHint() {
    if (!touch || !matchMedia('(orientation: portrait)').matches) return
    const key = `starachowice:rotate-hint:${import.meta.env.BASE_URL}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch {
      return
    }
    const hint = document.createElement('div')
    hint.className = 'toast long'
    hint.textContent = 'Obróć telefon poziomo, jeździ się wygodniej'
    el('toasts').append(hint)
    setTimeout(() => hint.remove(), 6000)
  }
  let lastMap = -1,
    lastQuarter = -1
  let previousDistrict = ''
  function hud() {
    const area = district(position)
    // The panel only shows the Krysia race: offered at the lake, running, or just finished.
    const finished = stage === done && elapsed - finishTime <= 6
    el('quest').hidden =
      cab.active() || kurs.busy() || !(racing() || finished || (stage === ready && area === 'Zalew Lubianka'))
    if (previousDistrict !== area) {
      document.querySelector('h1')!.textContent = area
      previousDistrict = area
      if (stage === ready) {
        const nearLake = area === 'Zalew Lubianka'
        el('status').textContent = nearLake ? 'Misja poboczna' : 'Eksploracja'
        el('quest').querySelector('h2')!.textContent = nearLake
          ? 'Wyścig z panią Krysią'
          : 'Trasa nad Lubiankę'
        el('objective').textContent = nearLake
          ? 'Porozmawiaj z panią Krysią'
          : touch
            ? 'Mapa i szybka podróż'
            : 'M — mapa i szybka podróż'
      }
    }
    if (elapsed - lastMap > 0.05) {
      drawMap(position, yaw, goal(), stage, online.positions(), car.cab())
      lastMap = elapsed
      const minutes = 16 * 60 + ((90 + Math.floor(elapsed / 10)) % 180)
      // MBNP bells: a short peal every quarter, a long one on the hour.
      const quarter = Math.floor(minutes / 15)
      if (lastQuarter >= 0 && quarter !== lastQuarter) audio.peal(minutes % 60 ? 9 : 26)
      lastQuarter = quarter
      el('metres').textContent = `${Math.floor(metres).toString().padStart(5, '0')} m`
      el('energy').firstElementChild!.setAttribute('style', `transform:scaleX(${energy})`)
      el('mode').classList.toggle('riding', riding && !car.driving())
      el('mode').classList.toggle('driving', car.driving())
      el('mode').setAttribute('aria-label', car.driving() ? 'Samochód' : riding ? 'Hulajnoga' : 'Pieszo')
      document.querySelector('time')!.textContent =
        `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    }
    kurs.near(position, !riding && !car.driving())
    const i = nearest(),
      spot = i < 0 && enterable(),
      shopDoor = i < 0 && !spot && atKomis(),
      kamilDoor = !spot && atKamil()
    const notice = el('notice')
    notice.hidden = i < 0 && !spot && !shopDoor && !kamilDoor && elapsed >= warnUntil
    if (kamilDoor)
      notice.innerHTML =
        '<span><kbd>E</kbd> Sklep u Kamila</span>' +
        (i >= 0 ? `<span class="alt"><kbd>F</kbd> Rozmawiaj • ${people[i].name}</span>` : '')
    else if (i === piotrIndex) notice.innerHTML = '<kbd>E</kbd> Kurs dnia • Piotr'
    else if (i >= 0) notice.innerHTML = `<kbd>F</kbd> Rozmawiaj • ${people[i].name}`
    else if (spot) notice.innerHTML = '<kbd>E</kbd> Wsiądź • samochód'
    else if (shopDoor) notice.innerHTML = '<kbd>E</kbd> Wejdź • Komis'
    else if (!notice.hidden) notice.textContent = warning
    const driving = car.driving()
    if (driving !== wasDriving) {
      wasDriving = driving
      document.body.classList.toggle('in-car', driving)
      releaseDriveTouch()
      if (driving) rotateHint()
    }
    el('speed').hidden = !riding && !driving
    el('speed').querySelector('div')!.textContent = driving ? audio.station() : 'Kukiryniarz'
    if (riding || driving)
      el('speed').querySelector('b')!.textContent = String(Math.round(Math.abs(speed) * 3.6))
    el('mount').textContent = driving
      ? 'Wysiądź'
      : riding
        ? 'Zsiądź'
        : spot
          ? 'Wsiądź'
          : shopDoor
            ? 'Komis'
            : kamilDoor
              ? 'Sklep'
              : 'Hulajnoga'
    el('shift').parentElement!.hidden = driving
    el('radioKey').hidden = el('radioBtn').hidden = !driving
    // Phone buttons carry words and show only when they can do something: jumping is for walking and the
    // scooter, talking needs a resident in reach, and the ride button names what it will do.
    el('jumpBtn').hidden = driving
    el('talkBtn').hidden = i < 0
    const ride = driving
      ? 'Wysiądź'
      : riding
        ? 'Zsiądź'
        : spot
          ? 'Wsiądź'
          : shopDoor
            ? 'Wejdź do Komisu'
            : kamilDoor
              ? 'Sklep u Kamila'
              : i === piotrIndex
                ? 'Kurs dnia'
                : 'Hulajnoga'
    if (el('rideBtn').textContent !== ride) el('rideBtn').textContent = ride
    // On a phone the button waits until the car has really jammed and stays until it moves again.
    if (car.stuck()) stuckShown = true
    if (!driving || Math.abs(speed) > 2) stuckShown = false
    el('unstick').hidden = kurs.busy() || (touch ? !stuckShown : !driving || Math.abs(speed) > 2)
    el('space').textContent = driving ? 'Ręczny' : 'Skok'
  }
  let last = performance.now()
  function frame(now: number) {
    const dt = T.MathUtils.clamp((now - last) / 1000, 0, 0.075)
    last = now
    if (!overlay.hidden || !atlas.hidden) {
      if (online.active() && !starting) moveTown(dt)
      return
    }
    frameDt = dt
    move(dt)
    renderScene()
    hud()
    el('loading').hidden = true
    el('hud').hidden = false
  }
  renderer.setAnimationLoop(frame)
  // Before play: alone or with others. The open overlay keeps the loop idle until they choose;
  // one frame is drawn first so the street shows behind the panel.
  overlay.hidden = false
  el('dialog').hidden = true
  el('loading').hidden = true
  renderScene()
  // A "Pobij mnie" link starts loading its run now, while the start panel is up.
  const beat = kurs.link(location.search)
  void lobby(online.join).then(({ joined, failed }) => {
    starting = false
    if (joined) {
      // Everyone starts on the same spot; spread newcomers a little so bodies do not overlap.
      const p = offset(estateStart, 0, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)
      if (canMove(p, floor)) {
        position = p
        floor = land(p)
        park(position, yaw, floor)
      }
    }
    el('dialog').hidden = false
    overlay.hidden = true
    canvas.focus()
    last = performance.now()
    if (failed) notify('Nie udało się połączyć z innymi graczami. Grasz sam.', 5)
    void beat?.start()
  })
}
startCounter()
document.fonts.ready.then(init).catch((error) => {
  el('loading').textContent = 'Nie udało się uruchomić gry. Sprawdź obsługę WebGL 2 w przeglądarce.'
  console.error(error)
})

import './style.css'
import * as T from 'three'
import { RenderPipeline, WebGPURenderer } from 'three/webgpu'
import { mrt, normalView, output, pass } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { character, people, scooter } from './actors'
import { group } from './art'
import { gameAudio } from './audio'
import { belfry } from './bells'
import { cars, fling, fly, gap, KNOCK, type Fling } from './car'
import { createCarCamera } from './camera'
import { loadCarModels } from './carModels'
import { captureSky, sunlight } from './environment'
import { createInput } from './input'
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
  solid,
  start,
  upperY,
  woodenDeck,
  type Point,
} from './geo'
import { lobby } from './lobby'
import { multiplayer } from './multiplayer'
import { pedestrians } from './pedestrians'
import { createDevOverlay, dynamicResolution, FrameStats } from './perf'
import { createReferenceShots, createFrameRateRun } from './measure'
import {
  benchmarkGPU,
  createSettingsControl,
  loadPreset,
  savePreset,
  PRESETS,
  type Preset,
  type PresetConfig,
} from './presets'
import { destinations, radar } from './radar'
import { passersby, speech } from './speech'
import { town } from './town'
import { traffic, type Pose } from './traffic'
import { world } from './world'

const el = (id: string) => document.getElementById(id)!
const canvas = el('game') as HTMLCanvasElement
const overlay = el('overlay')
const atlas = el('atlas')
const input = createInput()
const audio = gameAudio(el('audio'))
const chatter = speech(audio, el('markers'))
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

// Driving HUD elements, read and written every frame while driving (hud()'s updateDash()).
const dash = el('dash')
const dashGear = el('dashGear')
const dashKmh = el('dashKmh')
const dashRev = el('dashRev')
const dashRevFill = dashRev.querySelector('i')!

// Get-in/out dip-to-black: runs `action` once the screen is fully black, then lets it fade
// back. Skipped under reduced motion rather than shortened, since there's then nothing to ease.
const fade = el('fade')
let fading = false
function fadeThrough(action: () => void) {
  if (reducedMotion || fading) return action()
  fading = true
  fade.classList.add('show')
  setTimeout(() => {
    action()
    fade.classList.remove('show')
    setTimeout(() => (fading = false), 125)
  }, 125)
}

async function init() {
  const searchParams = new URLSearchParams(location.search)
  const forceWebGL = searchParams.has('webgl')
  const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: false, forceWebGL })
  await renderer.init()
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2'
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap // matches v1; this TSL renderer has no PCFSoft filter, and VSM washed shadows out across cascades
  renderer.toneMapping = T.AgXToneMapping
  renderer.toneMappingExposure = 1.6

  let preset: Preset = loadPreset() ?? (await benchmarkGPU(forceWebGL))
  savePreset(preset)
  let renderScale = 1
  const scene = new T.Scene()
  // A fixed golden-hour sky doesn't move, so one PMREM capture at load time
  // covers ambient light and reflections for the whole session (spec Q9/R2).
  scene.environment = captureSky(renderer)
  // Kept well below 1 so the sky's IBL ambient stays secondary to the sun (the key
  // light): at 0.6 the ambient fill was lifting shadowed surfaces enough to wash out
  // the sun's cast shadows (confirmed by dropping this to 0.15 and watching a crisp,
  // dark shadow reappear under parked cars on Lelewela — review round 2).
  scene.environmentIntensity = 0.4
  const BASE_FOV = 54
  const camera = new T.PerspectiveCamera(BASE_FOV, 1, 0.09, 1750)
  const carCam = createCarCamera()
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    const cap = Math.min(devicePixelRatio, PRESETS[preset].pixelRatioCap, 2000 / innerWidth)
    renderer.setPixelRatio(cap * renderScale)
    renderer.setSize(innerWidth, innerHeight, false)
  }
  // Toned down from v1/R1's flat ambient now that the sky env map carries real
  // ambient colour and reflections; the sun stays the main driver of exposure.
  const hemi = new T.HemisphereLight(0xfff4ee, 0xc8af91, 0.55)
  scene.add(hemi)
  const sun = new T.DirectionalLight(0xffd59b, 2.5)
  sun.castShadow = true
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00018
  scene.add(sun, sun.target)
  // CSMShadowNode (three's WebGPU/TSL cascade addon) never actually darkened
  // anything in this renderer across every cascade count, bias and near/far
  // tried; a single box sized per preset is the proven-working mechanism (R1's),
  // just reaching further out on Medium+ instead of splitting into cascades.
  function configureShadows(cfg: PresetConfig) {
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    sun.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize)
    const r = cfg.shadowRadius
    Object.assign(sun.shadow.camera, { top: r, bottom: -r, left: -r, right: r, near: 0.4, far: cfg.shadowFar })
    sun.shadow.camera.updateProjectionMatrix()
  }
  // `sunlight` is a fixed direction (the sky never moves), so a world-space right/up
  // basis for the shadow camera can be built once and reused every frame.
  const shadowUp = Math.abs(sunlight.y) > 0.999 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)
  const shadowRight = new T.Vector3().crossVectors(sunlight, shadowUp).normalize()
  shadowUp.crossVectors(shadowRight, sunlight).normalize()
  // The shadow box follows the player every frame; without snapping, sub-texel jitter in
  // its position makes the shadow map resample at a different offset each frame, so the
  // shadow visibly swims/shimmers as you walk. Rounding the target to whole texels (in the
  // shadow camera's own right/up axes, not world axes) keeps each texel mapped to the same
  // world spot between frames.
  function moveSunTo(x: number, y: number, z: number, texel: number) {
    const rightDist = x * shadowRight.x + y * shadowRight.y + z * shadowRight.z
    const upDist = x * shadowUp.x + y * shadowUp.y + z * shadowUp.z
    const forwardDist = x * sunlight.x + y * sunlight.y + z * sunlight.z
    const sr = Math.round(rightDist / texel) * texel
    const su = Math.round(upDist / texel) * texel
    sun.target.position.set(
      shadowRight.x * sr + shadowUp.x * su + sunlight.x * forwardDist,
      shadowRight.y * sr + shadowUp.y * su + sunlight.y * forwardDist,
      shadowRight.z * sr + shadowUp.z * su + sunlight.z * forwardDist,
    )
    sun.position.copy(sun.target.position).addScaledVector(sunlight, 64)
  }
  configureShadows(PRESETS[preset])
  let pipeline: RenderPipeline | undefined
  // GTAO (half-res, the low-end fallback is the vertex-AO bake in art.ts/ao.ts) and a
  // subtle bloom confined to the sun glow and bright highlights; both off on Low.
  // TSL's generic types don't track a graph built up like this (see environment.ts);
  // `any` keeps this function's own signature strict while not fighting the builder.
  function configurePipeline(cfg: PresetConfig) {
    pipeline?.dispose()
    pipeline = undefined
    if (!cfg.gtao && !cfg.bloom) return
    const scenePass = pass(scene, camera)
    scenePass.setMRT(mrt({ output, normal: normalView }))
    let color: any = scenePass.getTextureNode('output')
    if (cfg.gtao) {
      const aoPass = ao(scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera)
      aoPass.resolutionScale = 0.5
      aoPass.samples.value = cfg.gtaoSamples
      color = color.mul(aoPass.getTextureNode())
    }
    // Threshold is high and in linear HDR (bloom runs pre-tonemap): only the sun
    // disc/glow and true hotspots should bloom, not the sky or lit walls, or it
    // reads as a grey haze over the whole frame.
    if (cfg.bloom) color = color.add(bloom(color, 0.22, 0.25, 3.2))
    pipeline = new RenderPipeline(renderer, color)
  }
  configurePipeline(PRESETS[preset])
  resize()
  window.addEventListener('resize', resize)
  createSettingsControl(
    () => preset,
    (next) => {
      preset = next
      configureShadows(PRESETS[preset])
      configurePipeline(PRESETS[preset])
      resize()
    },
  )
  const frameStats = new FrameStats()
  const stepResolution = dynamicResolution()
  // Dev builds always carry the quality-check routes; a production build only does with
  // `VITE_MEASURE=1 npm run build`, so a plain build still strips them (street-view-playbook.md).
  const MEASURE = import.meta.env.DEV || !!import.meta.env.VITE_MEASURE
  const devOverlay = MEASURE ? createDevOverlay() : undefined
  const shots = MEASURE ? createReferenceShots() : undefined
  const benchRun = MEASURE ? createFrameRateRun() : undefined
  const online = multiplayer(scene)
  const updateWorld = await world(scene, () => PRESETS[preset].cellDrawDistance)
  await loadCarModels()
  const updateTraffic = traffic(scene)
  const car = cars(scene, audio, input.rumble, input.assists)
  const life = pedestrians(scene, chatter, updateTraffic, () => !overlay.hidden || !atlas.hidden)
  const remarks = passersby(chatter, life.crowd)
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
    marker(name, i === 0)
    return character(scene, i)
  })
  const targetMarker = marker('', true)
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
  // Driving HUD fade state: holds at full opacity on a shift, a hard change of speed, or just
  // getting in, then settles back to .steady once nothing has moved for a moment.
  let dashWasDriving = false,
    dashActiveUntil = 0,
    dashLastKmh = -1,
    dashLastGear = '',
    dashLastSpeedMs = 0,
    dashLastRpm = -1,
    dashLastRedline = false
  const visits = people.map(() => 0)
  park(position, yaw, floor)
  const racing = () => stage >= 0
  const goal = () => (racing() ? route[stage] : stage === ready ? people[0].pos : null)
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
  function close() {
    audio.stopSpeech()
    overlay.hidden = true
    canvas.focus()
    input.reset()
  }
  function dialog(
    tag: string,
    title: string,
    text: string,
    action = 'Wróć do gry',
    accept?: () => void,
    back = 'Wróć',
  ) {
    chatter.hush()
    online.closeChat()
    audio.drive(0)
    audio.cars([])
    input.reset()
    dragging = false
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
    el('assist-toggle').hidden = true
    el('confirm').focus()
  }
  function reset(again = false) {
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
    el('quest').hidden = false
    markers[0].className = 'marker'
    markers[0].querySelector('span')!.textContent = '!'
  }
  function pause() {
    audio.silence()
    dialog(
      district(position),
      'Pauza',
      'Krysia też musi czasem odpocząć.\n\n' +
        'Modele samochodów: Car i SUV — Quaternius (CC0) • Car Hatchback i Stationwagon — Kay Lousberg (CC0) • Generic Van — PuKkBuMXDD (CC-BY 3.0, poly.pizza/u/PuKkBuMXDD)',
      'Wznów',
    )
    el('back').hidden = false
    el('back').textContent = 'Od początku'
    el('back').onclick = () => {
      reset()
      close()
    }
    const toggle = el('assist-toggle')
    toggle.hidden = false
    const box = toggle.querySelector('input') as HTMLInputElement
    box.checked = input.assists.stability
    box.onchange = () => input.setStability(box.checked)
  }
  function help() {
    audio.silence()
    dialog(
      district(position),
      'Sterowanie',
      'W A S D  —  poruszanie się\nMysz + przeciągnięcie  —  kamera\nStrzałki  —  obrót i nachylenie kamery\nShift  —  sprint lub turbo\nSpacja  —  skok\nE  —  wsiądź do auta lub na hulajnogę, wysiądź\nF  —  porozmawiaj\nT  —  czat z innymi graczami\nTab  —  lista graczy (kto jest online)\nM  —  mapa i szybka podróż\nEsc  —  pauza / powrót\n\nNa hulajnodze skręcaj klawiszami A i D. Czerwony pasek pokazuje zapas energii.\n\nPodejdź do zaparkowanego auta i naciśnij E. W  —  gaz, S  —  hamulec i wsteczny, A / D  —  kierownica, Spacja  —  ręczny, R  —  radio (kolejna stacja). Podczas wyścigu auta zostają na parkingu.',
    )
  }
  el('pause').onclick = pause
  el('help').onclick = help
  function toggleMap() {
    if (!overlay.hidden) return
    atlas.hidden = !atlas.hidden
    input.reset()
    dragging = false
    if (!atlas.hidden) {
      online.closeChat()
      el('legend-players').hidden = !online.active()
      audio.silence()
      for (const b of el('destinations').querySelectorAll('button')) b.disabled = racing()
      el('guide').textContent = racing()
        ? 'Dokończ wyścig, aby skorzystać z szybkiej podróży.'
        : 'Jedź niebieską trasą przez Żytnią albo wybierz miejsce z listy. G oznacza gastronomię.'
      drawMap(position, yaw, goal(), stage, online.positions())
    } else canvas.focus()
  }
  el('radar').onclick = toggleMap
  el('return').onclick = toggleMap
  for (const d of destinations) {
    const b = document.createElement('button')
    b.textContent = d.name
    b.onclick = () => {
      if (racing()) return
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
  function use() {
    if (car.driving()) {
      if (Math.abs(car.speed()) > 2.5) return notify('Zatrzymaj auto, żeby wysiąść')
      return fadeThrough(() => {
        const door = car.exit()
        if (!door) return notify('Za ciasno, żeby otworzyć drzwi')
        position = door
        floor = elevation(door, floor)
        speed = 0
        audio.radio(false)
        audio.ping(410)
      })
    }
    const spot = enterable()
    if (!spot) return toggleRide()
    fadeThrough(() => {
      car.enter(spot)
      position = car.at()
      floor = car.floor()
      yaw = facing = car.yaw()
      speed = 0
      carCam.entered(facing) // snap the chase/bonnet rig to the car instead of lagging in
      dashRev.style.setProperty('--redline', `${Math.round((car.redlineRpm() / car.maxRpm()) * 100)}%`)
      audio.radio(true) // Inside the tap: phones only start media from a gesture.
      audio.ping(520)
      notify('Za kółkiem!  •  W / S – gaz i hamulec, A / D – kierownica  •  R – radio', 2.6)
    })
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
  function jump() {
    if (height === 0 && !car.driving()) {
      vY = 5.6
      audio.ping(350)
    }
  }
  let cinematic = false
  function toggleCinematic() {
    cinematic = !cinematic
    document.body.classList.toggle('cinematic', cinematic)
    el('cinematicBack').hidden = !cinematic
  }
  el('cinematicBack').onclick = toggleCinematic
  // Map and pause/escape work even behind a dialog or the atlas, exactly as before; everything
  // else is gated below, once the atlas and any dialog are out of the way.
  let wasPeekHeld = false
  function globalActions() {
    const heldNow = input.state.playerListHeld
    if (wasPeekHeld && !heldNow) {
      if (peeking && performance.now() - peeking > 350) online.closePlayers()
      peeking = 0
    }
    wasPeekHeld = heldNow
    const a = input.state.actions
    if (a.map || (!atlas.hidden && a.pause)) return toggleMap()
    if (!atlas.hidden) return
    if (a.pause && !starting) {
      if (!overlay.hidden) close()
      else if (!online.closePlayers()) pause()
    }
  }
  function gameplayActions() {
    const a = input.state.actions
    // Hold to peek at the list, tap to keep it open, tap again to close it.
    if (a.playerList) {
      if (online.playersOpen()) online.closePlayers()
      else if (online.togglePlayers()) peeking = performance.now()
    }
    if (a.chat && online.active()) {
      input.reset()
      online.openChat()
    }
    if (a.help) help()
    if (a.interact) talk()
    if (a.enterExit) use()
    if (a.tune) tune()
    if (a.jump) jump()
    if (a.cameraSwitch && car.driving()) carCam.switchMode()
    if (a.cinematic) toggleCinematic()
  }
  window.addEventListener('blur', () => {
    dragging = false
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && overlay.hidden && atlas.hidden) pause()
  })
  let lookX = 0,
    lookY = 0
  canvas.onpointerdown = (e) => {
    dragging = true
    lookX = e.clientX
    lookY = e.clientY
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onlostpointercapture = () => (dragging = false)
  canvas.onpointermove = (e) => {
    const dx = e.clientX - lookX,
      dy = e.clientY - lookY
    lookX = e.clientX
    lookY = e.clientY
    if (!dragging || !overlay.hidden) return
    yaw -= dx * 0.0046
    pitch = T.MathUtils.clamp(pitch + dy * 0.003, -0.06, 1.04)
  }
  // In the car the jump button is the handbrake while held.
  for (const end of ['pointerup', 'pointercancel', 'pointerleave'])
    el('jumpBtn').addEventListener(end, () => input.setTouchHandbrake(false))
  el('jumpBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    if (car.driving()) input.setTouchHandbrake(true)
    else jump()
  })
  el('rideBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    use()
  })
  el('radioBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    tune()
  })
  el('talkBtn').addEventListener('pointerdown', () => {
    if (!overlay.hidden || !atlas.hidden) return
    talk()
  })
  function move(dt: number) {
    elapsed += dt
    const { x, y: z } = input.state.move
    const boost = !exhausted && input.state.sprint
    yaw -= (input.state.look.x * 2.4 + (riding ? x * 1.97 : 0)) * dt
    pitch = T.MathUtils.clamp(pitch + input.state.look.y * dt, -0.06, 1.04)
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
      const gas = input.state.throttle - input.state.brake
      const travelled = car.drive(dt, gas, input.state.steer, input.state.handbrake, kick)
      position = car.at()
      floor = car.floor()
      speed = car.speed()
      facing = car.yaw()
      // Chase cam: swing back behind the car unless the player is looking around.
      if (!dragging) yaw += Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw)) * Math.min(1, dt * 2.6)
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
      if (speed && input.touchActive && !dragging) yaw += Math.sin(facing - yaw) * 1.4 * dt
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
      carType: car.type() ?? 'estate',
    })
    player.root.rotation.y = facing
    player.animate(elapsed, step, stride, riding, height > 0)
    tyreShadows.forEach((m) => (m.visible = !riding || !height))
    ride.visible = true
    if (riding) {
      ride.position.copy(player.root.position)
      ride.rotation.y = yaw
    }
    const shotSpot = shots?.spot()
    const cfg = PRESETS[preset]
    moveSunTo(
      shotSpot ? shotSpot[0] : x,
      floor,
      shotSpot ? shotSpot[1] : z,
      (2 * cfg.shadowRadius) / cfg.shadowMapSize,
    )
    // The car gets its own chase/bonnet rig (src/camera.ts); walking and the scooter keep the
    // plain behind-the-player cam they've always had.
    let length = 0
    if (car.driving()) {
      carCam.update(
        camera,
        BASE_FOV,
        {
          position,
          floor,
          facing,
          speed: car.speed(),
          yawRate: car.yawRate(),
          accelX: car.accelX(),
          accelY: car.accelY(),
          pitch: car.pitch(),
          roll: car.roll(),
          shiftPulse: car.shiftPulse(),
          impactPulse: car.impactPulse(),
          bumpPulse: car.bumpPulse(),
          bonnet: car.bonnetView(),
          lookYaw: yaw,
          lookPitch: pitch,
          dragging,
        },
        frameDt,
      )
    } else {
      if (camera.fov !== BASE_FOV) {
        camera.fov = BASE_FOV
        camera.updateProjectionMatrix()
      }
      const radius = riding ? 5.6 : 4.52,
        lift = 1.36
      length = radius * Math.cos(pitch)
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
    }
    camera.updateMatrixWorld()
    shots?.apply(camera, player.root, ride) // dev-only reference-shot override, before anything reads the camera
    player.root.visible = shots ? player.root.visible : length > 1.2 && !car.driving()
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
      animate(elapsed, step, stride)
      label(
        markers[i],
        p,
        people[i].floor + 1.97,
        root.visible &&
          (i === 0 ? stage === ready || distance(position, p) < 12 : distance(position, p) < 10),
      )
    })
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
    if (pipeline) pipeline.render()
    else renderer.render(scene, camera)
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
  // A hard change of pace: faster than real cars' typical cruising accel/decel, so easing on
  // and off the gas at a steady pace still lets the HUD fade; only a real stab doesn't.
  const HARD_ACCEL = 3.2
  const DASH_ACTIVE_FOR = 1.1
  function updateDash(driving: boolean) {
    if (driving !== dashWasDriving) {
      dash.hidden = !driving
      if (driving) {
        dashActiveUntil = elapsed + DASH_ACTIVE_FOR // just got in
        dashLastKmh = -1
        dashLastGear = ''
        dashLastSpeedMs = speed
      }
    }
    dashWasDriving = driving
    if (!driving) return

    // The physics substeps leave vx with a little real frame-to-frame noise (well under 1 km/h),
    // which is invisible on the car but flickers the last digit here every time it crosses a
    // rounding boundary. A small deadband against the last *displayed* value absorbs that noise
    // without adding any lag a driver would notice on a genuine speed change.
    const kmhRaw = Math.abs(speed) * 3.6
    const kmh = dashLastKmh >= 0 && Math.abs(kmhRaw - dashLastKmh) < 0.6 ? dashLastKmh : Math.round(kmhRaw)
    const gear = car.gear()
    const gearLabel = gear === 0 ? 'R' : Math.abs(speed) < 0.3 ? 'N' : String(gear)
    const accel = frameDt > 0 ? (speed - dashLastSpeedMs) / frameDt : 0
    if (gearLabel !== dashLastGear || car.shifting() || Math.abs(accel) > HARD_ACCEL)
      dashActiveUntil = elapsed + DASH_ACTIVE_FOR
    dash.classList.toggle('steady', elapsed > dashActiveUntil)

    if (kmh !== dashLastKmh) dashKmh.textContent = String(kmh)
    if (gearLabel !== dashLastGear) dashGear.textContent = gearLabel
    dashLastKmh = kmh
    dashLastGear = gearLabel
    dashLastSpeedMs = speed

    const rpm = Math.round(car.rpm())
    if (rpm !== dashLastRpm) {
      const pct = T.MathUtils.clamp((rpm - car.idleRpm()) / (car.maxRpm() - car.idleRpm()), 0, 1)
      dashRevFill.style.transform = `scaleX(${pct})`
      dashLastRpm = rpm
    }
    const redline = rpm >= car.redlineRpm()
    if (redline !== dashLastRedline) {
      dashRevFill.classList.toggle('redline', redline)
      dashLastRedline = redline
    }
  }
  let lastMap = -1,
    lastQuarter = -1
  let previousDistrict = ''
  function hud() {
    const area = district(position)
    if (previousDistrict !== area) {
      document.querySelector('h1')!.textContent = area
      previousDistrict = area
      if (stage === ready) {
        const nearLake = area === 'Zalew Lubianka'
        el('status').textContent = nearLake ? 'Misja poboczna' : 'Eksploracja'
        el('quest').querySelector('h2')!.textContent = nearLake
          ? 'Wyścig z panią Krysią'
          : 'Trasa nad Lubiankę'
        el('objective').textContent = nearLake ? 'Porozmawiaj z panią Krysią' : 'M — mapa i szybka podróż'
      }
    }
    if (elapsed - lastMap > 0.05) {
      drawMap(position, yaw, goal(), stage, online.positions())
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
    const i = nearest(),
      spot = i < 0 && enterable()
    const notice = el('notice')
    notice.hidden = i < 0 && !spot && elapsed >= warnUntil
    if (i >= 0) notice.innerHTML = `<kbd>F</kbd> Rozmawiaj • ${people[i].name}`
    else if (spot) notice.innerHTML = '<kbd>E</kbd> Wsiądź • samochód'
    else if (!notice.hidden) notice.textContent = warning
    const driving = car.driving()
    el('speed').hidden = !riding
    if (riding) el('speed').querySelector('b')!.textContent = String(Math.round(Math.abs(speed) * 3.6))
    updateDash(driving)
    el('mount').textContent = driving ? 'Wysiądź' : riding ? 'Zsiądź' : spot ? 'Wsiądź' : 'Hulajnoga'
    el('shift').parentElement!.hidden = driving
    el('radioKey').hidden = el('radioBtn').hidden = !driving
    el('space').textContent = driving ? 'Ręczny' : 'Skok'
    if (stage === done && elapsed - finishTime > 6) el('quest').hidden = true
  }
  let last = performance.now()
  function frame(now: number) {
    const dt = T.MathUtils.clamp((now - last) / 1000, 0, 0.075)
    last = now
    input.poll(dt)
    globalActions()
    if (!overlay.hidden || !atlas.hidden) {
      if (online.active() && !starting) moveTown(dt)
      return
    }
    gameplayActions()
    frameDt = dt
    move(dt)
    benchRun?.step(dt, (p, f, y) => {
      position = p
      floor = f
      yaw = facing = y
    })
    renderScene()
    hud()
    el('loading').hidden = true
    el('hud').hidden = false
    benchRun?.record(dt)
    frameStats.push(dt * 1000)
    const nextScale = stepResolution(frameStats, PRESETS[preset].targetFrameMs)
    if (nextScale !== renderScale) {
      renderScale = nextScale
      resize()
    }
    devOverlay?.(frameStats, renderer.info, backend, preset, renderScale, now / 1000)
  }
  renderer.setAnimationLoop(frame)
  // Before play: alone or with others. The open overlay keeps the loop idle until they choose;
  // one frame is drawn first so the street shows behind the panel.
  overlay.hidden = false
  el('dialog').hidden = true
  el('loading').hidden = true
  renderScene()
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
  })
}
document.fonts.ready.then(init).catch((error) => {
  el('loading').textContent = 'Nie udało się uruchomić gry. Sprawdź obsługę WebGL 2 w przeglądarce.'
  console.error(error)
})

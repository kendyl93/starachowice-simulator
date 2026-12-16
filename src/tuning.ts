import { modelName } from './carModels'
import { defaults, handling, type Handling } from './handling'
import { carKinds } from './traffic'

type Knob = { key: keyof Handling; label: string; hint: string; min: number; max: number; step: number }

const groups: { title: string; knobs: Knob[] }[] = [
  {
    title: 'Napęd',
    knobs: [
      {
        key: 'topSpeed',
        label: 'Prędkość maksymalna',
        hint: '× wartość auta',
        min: 0.5,
        max: 1.6,
        step: 0.01,
      },
      { key: 'pull', label: 'Przyspieszenie', hint: '× wartość auta', min: 0.3, max: 2, step: 0.01 },
      {
        key: 'airDrag',
        label: 'Opór powietrza',
        hint: 'więcej = niższa prędkość maks.',
        min: 0,
        max: 0.006,
        step: 0.0001,
      },
      {
        key: 'coastDrag',
        label: 'Toczenie bez gazu',
        hint: 'więcej = auto szybciej zwalnia',
        min: 0.05,
        max: 2,
        step: 0.01,
      },
      { key: 'reverseSpeed', label: 'Cofanie: prędkość', hint: 'm/s', min: 2, max: 12, step: 0.1 },
      { key: 'reversePull', label: 'Cofanie: przyspieszenie', hint: 'm/s²', min: 1, max: 8, step: 0.1 },
    ],
  },
  {
    title: 'Hamulce',
    knobs: [
      { key: 'brake', label: 'Hamowanie', hint: 'm/s²', min: 3, max: 25, step: 0.1 },
      { key: 'handbrake', label: 'Hamulec ręczny', hint: 'm/s²', min: 1, max: 20, step: 0.1 },
    ],
  },
  {
    title: 'Kierownica',
    knobs: [
      { key: 'lock', label: 'Kąt skrętu kół', hint: '× wartość auta', min: 0.4, max: 1.8, step: 0.01 },
      {
        key: 'steerRate',
        label: 'Szybkość kierownicy',
        hint: 'więcej = szybciej skręca',
        min: 0.6,
        max: 8,
        step: 0.1,
      },
      {
        key: 'steerFade',
        label: 'Skręt przy dużej prędkości',
        hint: 'mniej = twardsza kierownica',
        min: 15,
        max: 300,
        step: 1,
      },
    ],
  },
  {
    title: 'Przyczepność i poślizg',
    knobs: [
      { key: 'grip', label: 'Przyczepność', hint: '× wartość auta', min: 0.2, max: 2.5, step: 0.01 },
      {
        key: 'gripStanding',
        label: 'Przyczepność w miejscu',
        hint: 'mniej = więcej poślizgu',
        min: 3,
        max: 20,
        step: 0.1,
      },
      {
        key: 'gripLoss',
        label: 'Utrata przyczepności z prędkością',
        hint: 'więcej = auto ucieka na zakrętach',
        min: 0,
        max: 10,
        step: 0.1,
      },
      {
        key: 'gripHandbrake',
        label: 'Przyczepność z ręcznym',
        hint: 'mniej = większy uślizg tyłu',
        min: 0.2,
        max: 8,
        step: 0.1,
      },
      {
        key: 'slideScrub',
        label: 'Hamowanie w poślizgu',
        hint: 'mniej = auto zachowuje prędkość w drifcie',
        min: 0,
        max: 3,
        step: 0.05,
      },
    ],
  },
]

type CarKey = 'top' | 'pull' | 'lock' | 'grip'
// One car's own numbers; the shared sliders below multiply them.
const carKnobs: { key: CarKey; label: string; hint: string; min: number; max: number; step: number }[] = [
  {
    key: 'lock',
    label: 'Skręt kół auta',
    hint: 'więcej = łatwiej skręca, × suwak kąta niżej',
    min: 0.2,
    max: 1.4,
    step: 0.01,
  },
  {
    key: 'top',
    label: 'Prędkość maksymalna auta',
    hint: 'm/s, × suwak prędkości niżej',
    min: 12,
    max: 60,
    step: 0.5,
  },
  {
    key: 'pull',
    label: 'Przyspieszenie auta',
    hint: 'm/s², × suwak przyspieszenia niżej',
    min: 2,
    max: 14,
    step: 0.1,
  },
  {
    key: 'grip',
    label: 'Przyczepność auta',
    hint: '× suwak przyczepności niżej',
    min: 0.4,
    max: 2,
    step: 0.01,
  },
]
const carNames: Record<string, string> = {
  sedan: 'Sedan',
  pickup: 'Pickup',
  hatch: 'Miejski',
  coupe: 'Sportowy',
  suv: 'SUV',
}
const carName = (i: number) => carNames[modelName(carKinds[i].model) ?? ''] ?? `Auto ${i + 1}`

const presets: Record<string, Partial<Handling>> = {
  A: {
    grip: 1.5,
    gripStanding: 12,
    gripLoss: 3,
    gripHandbrake: 4,
    slideScrub: 1.4,
    steerFade: 40,
    steerRate: 1.8,
    lock: 0.95,
    brake: 13,
    handbrake: 9,
  },
  B: {
    grip: 0.45,
    gripStanding: 9,
    gripLoss: 4,
    gripHandbrake: 1.1,
    slideScrub: 0.3,
    steerFade: 90,
    steerRate: 4,
    lock: 1.1,
    pull: 1.25,
    handbrake: 3.5,
    topSpeed: 1.05,
  },
  C: {
    pull: 0.65,
    topSpeed: 0.85,
    brake: 6.5,
    handbrake: 4.5,
    coastDrag: 0.18,
    airDrag: 0.0012,
    steerRate: 1.1,
    lock: 0.8,
    steerFade: 55,
    grip: 0.8,
    gripStanding: 10,
    gripLoss: 5,
    slideScrub: 1,
    reversePull: 2.2,
    reverseSpeed: 4.5,
  },
}

const css = `
#tune-toggle, #tune { position: fixed; z-index: 60; font: 600 14px/1.25 system-ui, sans-serif; color: #f6eaca; }
#tune-toggle { left: 8px; top: 128px; padding: 10px 12px; border-radius: 10px; background: #10100ee0; border: 1px solid #f2b705; touch-action: manipulation; }
#tune { left: 8px; top: 176px; width: min(340px, calc(100vw - 16px)); max-height: min(44vh, calc(100vh - 196px)); overflow-y: auto; overscroll-behavior: contain; padding: 10px 12px 12px; border-radius: 12px; background: #10100ef0; border: 1px solid #f2b705; box-shadow: 0 6px 24px #000a; }
#tune[hidden] { display: none; }
@media (min-width: 701px) { #tune-toggle { top: 168px; } #tune { top: 216px; max-height: min(44vh, calc(100vh - 400px)); } }
#tune h3 { margin: 12px 0 2px; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #f2b705; }
#tune .row { display: grid; grid-template-columns: 1fr auto; column-gap: 8px; align-items: baseline; padding: 4px 0 0; }
#tune .row small { grid-column: 1 / -1; font-weight: 400; opacity: 0.6; font-size: 11px; }
#tune .row output { font-variant-numeric: tabular-nums; color: #f2b705; }
#tune input[type=range] { grid-column: 1 / -1; width: 100%; height: 30px; margin: 0; accent-color: #f2b705; touch-action: pan-y; }
#tune .bar { display: flex; gap: 8px; margin-top: 4px; }
#tune .bar button { flex: 1; min-height: 40px; border-radius: 8px; border: 1px solid #f6eaca66; background: #2a2820; color: inherit; font: inherit; touch-action: manipulation; }
#tune .bar button[aria-pressed=true] { background: #f2b705; color: #16130e; border-color: #f2b705; }
#tune .bar.presets button { font-size: 20px; font-weight: 800; }
#tune .bar.cars { flex-wrap: wrap; }
#tune .bar.cars button { flex: 1 1 30%; min-height: 36px; }
#tune textarea { width: 100%; height: 120px; margin-top: 8px; box-sizing: border-box; background: #000; color: #f6eaca; border: 1px solid #f6eaca66; font: 12px/1.3 ui-monospace, monospace; }
#tune .note { margin-top: 6px; font-weight: 400; font-size: 12px; opacity: 0.8; }
`

const snapshot = () => ({ ...handling })
const round = (key: keyof Handling, value: number) => Number(value.toFixed(key === 'airDrag' ? 4 : 3))

export function tuning(driven: () => number = () => -1) {
  const original = carKinds.map(({ top, pull, lock, grip }) => ({ top, pull, lock, grip }))
  const style = document.createElement('style')
  style.textContent = css
  const toggle = document.createElement('button')
  toggle.id = 'tune-toggle'
  toggle.textContent = '⚙ Strojenie'
  toggle.setAttribute('aria-expanded', 'false')
  const panel = document.createElement('section')
  panel.id = 'tune'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Strojenie jazdy')
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'keyup'])
    panel.addEventListener(type, (e) => e.stopPropagation())

  let active = 'default'
  const sliders = new Map<keyof Handling, { input: HTMLInputElement; out: HTMLOutputElement }>()
  const buttons = new Map<string, HTMLButtonElement>()
  const note = document.createElement('div')
  note.className = 'note'
  const box = document.createElement('textarea')
  box.readOnly = true
  box.hidden = true

  let car = 0
  const carSliders = new Map<CarKey, { input: HTMLInputElement; out: HTMLOutputElement }>()
  const carButtons: HTMLButtonElement[] = []

  function show() {
    for (const [key, { input, out }] of carSliders) {
      input.value = String(carKinds[car][key])
      out.textContent = String(Number(carKinds[car][key].toFixed(3)))
    }
    carButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === car)))
    for (const [key, { input, out }] of sliders) {
      input.value = String(handling[key])
      out.textContent = String(round(key, handling[key]))
    }
    for (const [name, b] of buttons) b.setAttribute('aria-pressed', String(name === active))
  }
  function load(name: string) {
    active = name
    Object.assign(handling, defaults, presets[name] ?? {})
    box.hidden = true
    carKinds.forEach((k, i) => Object.assign(k, original[i]))
    note.textContent = name === 'default' ? 'Ustawienia domyślne.' : `Ustawienie ${name}.`
    show()
  }

  const presetBar = document.createElement('div')
  presetBar.className = 'bar presets'
  for (const name of Object.keys(presets)) {
    const b = document.createElement('button')
    b.textContent = name
    b.setAttribute('aria-pressed', 'false')
    b.onclick = () => load(name)
    buttons.set(name, b)
    presetBar.append(b)
  }
  panel.append(presetBar)

  const carTitle = document.createElement('h3')
  carTitle.textContent = 'Auto: wybierz, które stroisz'
  const carBar = document.createElement('div')
  carBar.className = 'bar cars'
  carKinds.forEach((_, i) => {
    const b = document.createElement('button')
    b.textContent = carName(i)
    b.setAttribute('aria-pressed', 'false')
    b.onclick = () => {
      car = i
      show()
    }
    carButtons.push(b)
    carBar.append(b)
  })
  panel.append(carTitle, carBar)
  for (const k of carKnobs) {
    const row = document.createElement('div')
    row.className = 'row'
    const label = document.createElement('label')
    label.textContent = k.label
    const out = document.createElement('output')
    const hint = document.createElement('small')
    hint.textContent = k.hint
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(k.min)
    input.max = String(k.max)
    input.step = String(k.step)
    input.setAttribute('aria-label', k.label)
    input.oninput = () => {
      carKinds[car][k.key] = Number(input.value)
      active = 'custom'
      show()
    }
    input.onchange = () => input.blur()
    row.append(label, out, hint, input)
    panel.append(row)
    carSliders.set(k.key, { input, out })
  }

  for (const { title, knobs } of groups) {
    const h = document.createElement('h3')
    h.textContent = title
    panel.append(h)
    for (const k of knobs) {
      const row = document.createElement('div')
      row.className = 'row'
      const label = document.createElement('label')
      label.textContent = k.label
      const out = document.createElement('output')
      const hint = document.createElement('small')
      hint.textContent = k.hint
      const input = document.createElement('input')
      input.type = 'range'
      input.min = String(k.min)
      input.max = String(k.max)
      input.step = String(k.step)
      input.setAttribute('aria-label', k.label)
      input.oninput = () => {
        handling[k.key] = Number(input.value)
        handling.gripLoss = Math.min(handling.gripLoss, handling.gripStanding - 0.5)
        active = 'custom'
        show()
      }
      input.onchange = () => input.blur()
      row.append(label, out, hint, input)
      panel.append(row)
      sliders.set(k.key, { input, out })
    }
  }

  async function copy() {
    const json = JSON.stringify(
      {
        preset: active,
        handling: Object.fromEntries(
          Object.entries(snapshot()).map(([k, v]) => [k, round(k as keyof Handling, v)]),
        ),
        cars: Object.fromEntries(
          carKinds.map(({ top, pull, lock, grip }, i) => [
            carName(i),
            {
              top: Number(top.toFixed(3)),
              pull: Number(pull.toFixed(3)),
              lock: Number(lock.toFixed(3)),
              grip: Number(grip.toFixed(3)),
            },
          ]),
        ),
      },
      null,
      2,
    )
    box.value = json
    try {
      await navigator.clipboard.writeText(json)
      box.hidden = true
      note.textContent = 'Skopiowano. Wklej w wiadomości.'
    } catch {
      box.hidden = false
      box.focus()
      box.select()
      const done = document.execCommand?.('copy')
      note.textContent = done
        ? 'Skopiowano. Wklej w wiadomości.'
        : 'Nie udało się skopiować. Zaznacz tekst poniżej, skopiuj go i wklej w wiadomości.'
    }
  }

  const bar = document.createElement('div')
  bar.className = 'bar'
  const reset = document.createElement('button')
  reset.textContent = 'Reset'
  reset.onclick = () => load('default')
  const share = document.createElement('button')
  share.textContent = 'Kopiuj ustawienia'
  share.onclick = () => void copy()
  bar.append(reset, share)
  panel.append(bar, note, box)

  toggle.onclick = () => {
    panel.hidden = !panel.hidden
    // Opening it while driving starts on that car.
    if (!panel.hidden && driven() >= 0) {
      car = driven()
      show()
    }
    toggle.setAttribute('aria-expanded', String(!panel.hidden))
    toggle.blur()
  }
  document.head.append(style)
  document.body.append(toggle, panel)
  load('default')
  note.textContent =
    'A, B, C to gotowe ustawienia. Suwaki działają na żywo, jedź i zmieniaj. Suwaki auta zmieniają tylko wybrane auto.'
}

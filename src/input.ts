import { MathUtils } from 'three'

// Every discrete thing a button can do, across keyboard, touch and gamepad. `actions` is
// edge-triggered: an entry reads true for exactly the poll() after the press, then clears.
export type Action =
  | 'interact'
  | 'enterExit'
  | 'map'
  | 'playerList'
  | 'cameraSwitch' // reserved for D3's camera-switch control
  | 'jump'
  | 'tune'
  | 'help'
  | 'pause'
  | 'chat'
  | 'cinematic'
const ACTIONS: Action[] = [
  'interact',
  'enterExit',
  'map',
  'playerList',
  'cameraSwitch',
  'jump',
  'tune',
  'help',
  'pause',
  'chat',
  'cinematic',
]
const KEY_ACTIONS: Record<string, Action> = {
  KeyF: 'interact',
  KeyE: 'enterExit',
  KeyM: 'map',
  Tab: 'playerList',
  KeyC: 'cameraSwitch',
  Space: 'jump',
  KeyR: 'tune',
  KeyH: 'help',
  Escape: 'pause',
  KeyT: 'chat',
  KeyV: 'cinematic',
}
// No single free button is left for this, so it's a combo: both stick clicks together.
const CINEMATIC_COMBO = [10, 11]
// Standard gamepad mapping. Triggers and the handbrake and sprint buttons are read as levels
// below, not through this edge table.
const BUTTON_ACTIONS: Partial<Record<number, Action>> = {
  0: 'interact',
  1: 'enterExit',
  3: 'cameraSwitch',
  4: 'jump', // no bullet asks for this, but without it a pad can't jump at all
  8: 'playerList',
  9: 'map',
}
const HANDBRAKE_BUTTON = 2
const SPRINT_BUTTON = 5
const BUTTON_ENTRIES = Object.entries(BUTTON_ACTIONS).map(([i, a]) => [Number(i), a!] as const)

export type InputState = {
  move: { x: number; y: number } // -1..1, walking and scooter steering
  look: { x: number; y: number } // -1..1, camera turn and pitch rate
  throttle: number // 0..1, eased
  brake: number // 0..1, eased
  steer: number // -1..1, raw: car.ts owns the speed-sensitive ease and lock
  handbrake: boolean
  sprint: boolean
  playerListHeld: boolean // level, so main.ts can time the hold-to-peek gesture
  actions: Record<Action, boolean>
}

// D2 hangs ABS, traction control and more off this; today only `stability` does anything, and
// even that is just a switch D2 will read, since this PR has no tyre physics yet.
export type Assists = { stability: boolean }
const ASSISTS_KEY = 'starachowice:assists'
function loadAssists(): Assists {
  try {
    const raw = localStorage.getItem(ASSISTS_KEY)
    if (raw) return { stability: true, ...JSON.parse(raw) }
  } catch {
    // Private windows and file:// pages may refuse storage; the default still works.
  }
  return { stability: true }
}
function saveAssists(a: Assists) {
  try {
    localStorage.setItem(ASSISTS_KEY, JSON.stringify(a))
  } catch {
    // Nothing to do: the toggle just won't be remembered next time.
  }
}

// Deadzone, then a squared curve so small nudges stay gentle and full deflection still reaches
// the edge; triggers get their own shallower curve since they're already one-sided.
const DEADZONE = 0.14
function shapeStick(v: number) {
  const mag = Math.abs(v)
  if (mag < DEADZONE) return 0
  return Math.sign(v) * ((mag - DEADZONE) / (1 - DEADZONE)) ** 2
}
function shapeTrigger(v: number) {
  const dead = 0.05
  return v < dead ? 0 : ((v - dead) / (1 - dead)) ** 1.5
}

export function createInput() {
  const state: InputState = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    sprint: false,
    playerListHeld: false,
    actions: Object.fromEntries(ACTIONS.map((a) => [a, false])) as Record<Action, boolean>,
  }
  const assists = loadAssists()
  const heldKeys = new Set<string>()
  const pending = new Set<Action>()
  const buttonWasDown = new Map<number, boolean>()
  let comboWasDown = false

  // The touch stick: steers and pedals a car with the curve below, or, outside a car, buckets
  // into the same four directions WASD would give so walking feels identical either way.
  const stick = document.getElementById('stick')
  const knob = stick?.querySelector('i') ?? undefined
  let stickPointer = -1,
    stickX = 0,
    stickY = 0,
    touchActive = false,
    touchFast = false,
    touchHandbrake = false,
    touchX = 0,
    touchY = 0,
    touchSteer = 0,
    touchGas = 0

  function reset() {
    heldKeys.clear()
    pending.clear()
    // Not buttonWasDown: a reset mid-frame (toggleMap, a dialog) must not forget a gamepad
    // button is still held, or it reads as a fresh press next poll and retriggers in a loop.
    stickPointer = -1
    touchActive = touchFast = touchHandbrake = false
    touchX = touchY = touchSteer = touchGas = 0
    knob?.removeAttribute('style')
    state.move.x = state.move.y = state.look.x = state.look.y = 0
    state.throttle = state.brake = state.steer = 0
    state.handbrake = state.sprint = state.playerListHeld = false
    for (const a of ACTIONS) state.actions[a] = false
  }

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    heldKeys.add(e.code)
    const action = KEY_ACTIONS[e.code]
    if (action) pending.add(action)
  })
  window.addEventListener('keyup', (e) => heldKeys.delete(e.code))
  window.addEventListener('blur', reset)

  function setStick(dx: number, dy: number) {
    const max = 40,
      len = Math.hypot(dx, dy),
      clamped = Math.min(len, max)
    touchActive = len >= 10
    touchFast = len > max * 0.72
    const across = len ? (dx / len) * (clamped / max) : 0
    touchSteer = touchActive ? Math.sign(across) * Math.max(0, (Math.abs(across) - 0.12) / 0.88) ** 2 : 0
    touchGas = touchActive ? (-dy / len) * (clamped / max) : 0
    const dead = 10
    touchX = dx < -dead ? -1 : dx > dead ? 1 : 0
    touchY = dy < -dead ? 1 : dy > dead ? -1 : 0
    knob?.setAttribute(
      'style',
      len ? `transform:translate(${(dx / len) * clamped}px,${(dy / len) * clamped}px)` : '',
    )
  }
  stick?.addEventListener('pointerdown', (e) => {
    const event = e as PointerEvent
    stickPointer = event.pointerId
    ;(stick as HTMLElement).setPointerCapture(event.pointerId)
    const r = stick.getBoundingClientRect()
    stickX = r.left + r.width / 2
    stickY = r.top + r.height / 2
    setStick(event.clientX - stickX, event.clientY - stickY)
  })
  stick?.addEventListener('pointermove', (e) => {
    const event = e as PointerEvent
    if (event.pointerId === stickPointer) setStick(event.clientX - stickX, event.clientY - stickY)
  })
  const releaseStick = (e: Event) => {
    const event = e as PointerEvent
    if (event.pointerId === stickPointer) {
      stickPointer = -1
      setStick(0, 0)
    }
  }
  stick?.addEventListener('pointerup', releaseStick)
  stick?.addEventListener('pointercancel', releaseStick)
  stick?.addEventListener('lostpointercapture', releaseStick)

  function setTouchHandbrake(on: boolean) {
    touchHandbrake = on
  }

  function poll(dt: number) {
    const gp = navigator.getGamepads().find((g): g is Gamepad => !!g?.connected)
    const gpMoveX = gp ? shapeStick(gp.axes[0] ?? 0) : 0
    const gpMoveY = gp ? shapeStick(-(gp.axes[1] ?? 0)) : 0
    const gpLookX = gp ? shapeStick(gp.axes[2] ?? 0) : 0
    const gpLookY = gp ? shapeStick(gp.axes[3] ?? 0) : 0
    const gpThrottle = gp ? shapeTrigger(gp.buttons[7]?.value ?? 0) : 0
    const gpBrake = gp ? shapeTrigger(gp.buttons[6]?.value ?? 0) : 0
    const gpDriving = gpMoveX !== 0 || gpThrottle > 0 || gpBrake > 0

    const kx = (heldKeys.has('KeyD') ? 1 : 0) - (heldKeys.has('KeyA') ? 1 : 0)
    const ky = (heldKeys.has('KeyW') ? 1 : 0) - (heldKeys.has('KeyS') ? 1 : 0)
    const kLookX = (heldKeys.has('ArrowRight') ? 1 : 0) - (heldKeys.has('ArrowLeft') ? 1 : 0)
    const kLookY = (heldKeys.has('ArrowDown') ? 1 : 0) - (heldKeys.has('ArrowUp') ? 1 : 0)

    state.move.x = MathUtils.clamp(kx + gpMoveX + touchX, -1, 1)
    state.move.y = MathUtils.clamp(ky + gpMoveY + touchY, -1, 1)
    state.look.x = MathUtils.clamp(kLookX + gpLookX, -1, 1)
    state.look.y = MathUtils.clamp(kLookY + gpLookY, -1, 1)

    // Whichever device is actually being driven wins, so a gamepad resting on the table or a
    // lifted thumb doesn't fight the keyboard for the wheel.
    let rawSteer: number, rawThrottle: number, rawBrake: number, coarse: boolean
    if (gpDriving) {
      rawSteer = gpMoveX
      rawThrottle = gpThrottle
      rawBrake = gpBrake
      coarse = false
    } else if (touchActive) {
      rawSteer = touchSteer
      rawThrottle = Math.max(0, touchGas)
      rawBrake = Math.max(0, -touchGas)
      coarse = true
    } else {
      rawSteer = kx
      rawThrottle = ky > 0 ? 1 : 0
      rawBrake = ky < 0 ? 1 : 0
      coarse = true
    }
    // car.ts owns how fast steering reaches lock (speed-sensitive, so it stays the one place
    // that narrows it), so the raw value passes through unsmoothed; only the pedals ramp here,
    // lighter on a pad than on a key or the stick.
    state.steer = rawSteer
    const pedalRate = coarse ? 1 / 0.15 : 18
    state.throttle = MathUtils.damp(state.throttle, rawThrottle, pedalRate, dt)
    state.brake = MathUtils.damp(state.brake, rawBrake, pedalRate, dt)

    state.handbrake = heldKeys.has('Space') || touchHandbrake || !!gp?.buttons[HANDBRAKE_BUTTON]?.pressed
    state.sprint =
      heldKeys.has('ShiftLeft') ||
      heldKeys.has('ShiftRight') ||
      touchFast ||
      !!gp?.buttons[SPRINT_BUTTON]?.pressed
    state.playerListHeld = heldKeys.has('Tab') || !!gp?.buttons[8]?.pressed

    for (const [index, action] of BUTTON_ENTRIES) {
      const down = !!gp?.buttons[index]?.pressed
      if (down && !buttonWasDown.get(index)) pending.add(action)
      buttonWasDown.set(index, down)
    }
    const comboDown = !!gp && CINEMATIC_COMBO.every((i) => gp.buttons[i]?.pressed)
    if (comboDown && !comboWasDown) pending.add('cinematic')
    comboWasDown = comboDown
    for (const a of ACTIONS) state.actions[a] = pending.has(a)
    pending.clear()
  }

  function rumble(strength: number, ms: number) {
    const gp = navigator.getGamepads().find((g): g is Gamepad => !!g?.connected)
    const actuator = (gp as (Gamepad & { vibrationActuator?: GamepadHapticActuator }) | undefined)
      ?.vibrationActuator
    if (!actuator) return
    try {
      void actuator.playEffect?.('dual-rumble', {
        startDelay: 0,
        duration: ms,
        weakMagnitude: strength,
        strongMagnitude: strength,
      })
    } catch {
      // Rumble is a bonus; some pads advertise the actuator and still reject the effect.
    }
  }

  function setStability(on: boolean) {
    assists.stability = on
    saveAssists(assists)
  }

  return {
    state,
    assists,
    poll,
    reset,
    setTouchHandbrake,
    setStability,
    rumble,
    get touchActive() {
      return touchActive
    },
  }
}

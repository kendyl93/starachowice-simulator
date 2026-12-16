import { cleanName } from './net'

// The start panel: play alone, or pick a name and join the others. It lives inside #overlay, so
// everything that already stops the game while a dialog is up (pause, map, help) keeps doing so.
const KEY = 'starachowice:name'
const el = (id: string) => document.getElementById(id)!
// Private windows and file:// pages may refuse storage; the game works without it.
const remembered = () => {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}
const remember = (name: string) => {
  try {
    localStorage.setItem(KEY, name)
  } catch {
    // Nothing to do: the name is just not prefilled next time.
  }
}

export type Start = { joined: boolean; failed: boolean; taxi?: boolean }

// Resolves when play begins. `join` is given the name and a signal that fires if the player
// backs out while it is still connecting.
export function lobby(join: (name: string, signal: AbortSignal) => Promise<boolean>) {
  const panel = el('start'),
    choice = el('start-choice'),
    form = el('join') as HTMLFormElement,
    input = el('nick') as HTMLInputElement,
    message = el('join-msg'),
    go = el('go') as HTMLButtonElement
  const solo = el('solo')
  panel.hidden = false
  el('taxi-go').focus()
  return new Promise<Start>((resolve) => {
    let attempt: AbortController | undefined
    const busy = (on: boolean) => {
      input.disabled = go.disabled = on
      message.textContent = on ? 'Łączenie…' : ''
    }
    const finish = (result: Start) => {
      panel.hidden = true
      resolve(result)
    }
    solo.onclick = () => finish({ joined: false, failed: false })
    el('taxi-go').onclick = () => finish({ joined: false, failed: false, taxi: true })
    el('multi').onclick = () => {
      choice.hidden = true
      form.hidden = false
      input.value = remembered()
      input.focus()
      input.select()
    }
    el('cancel').onclick = () => {
      attempt?.abort()
      attempt = undefined
      busy(false)
      form.hidden = true
      choice.hidden = false
      el('taxi-go').focus()
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (attempt) return
      const name = cleanName(input.value)
      if (!name) {
        message.textContent = 'Wpisz imię (1–16 znaków).'
        input.focus()
        return
      }
      remember(name)
      const mine = (attempt = new AbortController())
      busy(true)
      const joined = await join(name, mine.signal).catch(() => false)
      if (mine.signal.aborted) return
      attempt = undefined
      finish({ joined, failed: !joined })
    }
  })
}

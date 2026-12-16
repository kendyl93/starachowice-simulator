import { people } from './actors'
import { boostIds, boostPrices, boosts, buyBoost, POCKET, type BoostId } from './boosts'
import { persist, save } from './save'

const el = (id: string) => document.getElementById(id)!
const lines = people.find((p) => p.name === 'Kamil')?.shop ?? []

export function kamilShop(speak: (line: string) => void) {
  let visits = 0
  const say = (text: string) => (el('kamil-msg').textContent = text)

  function row(id: BoostId) {
    const li = document.createElement('li'),
      info = document.createElement('div'),
      name = document.createElement('b'),
      price = document.createElement('em'),
      detail = document.createElement('small'),
      button = document.createElement('button'),
      missing = boostPrices[id] - save.cash,
      full = save.pocket.length >= POCKET
    name.textContent = boosts[id].name
    price.textContent = `${boostPrices[id]} zł`
    name.append(price)
    detail.textContent =
      boosts[id].blurb + (full ? ' Kieszeń pełna.' : missing > 0 ? ` Brakuje ${missing} zł.` : '')
    info.append(name, detail)
    button.type = 'button'
    button.textContent = 'Kup'
    button.disabled = full || missing > 0
    button.classList.add('primary')
    button.onclick = () => {
      if (buyBoost(save, id) !== 'ok') return
      persist()
      say(`Kupione: ${boosts[id].name}. Użyjesz jej w taksówce.`)
      render()
    }
    li.append(info, button)
    return li
  }

  function render() {
    el('kamil-cash').textContent = `${save.cash} zł`
    el('kamil-count').textContent = `${save.pocket.length} / ${POCKET}`
    el('kamil-items').replaceChildren(...boostIds.map(row))
  }

  return {
    open() {
      say('')
      render()
      const line = lines[visits++ % lines.length] ?? ''
      el('kamil-line').textContent = line
      if (line) speak(line)
    },
  }
}

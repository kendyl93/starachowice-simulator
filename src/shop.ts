import { buy, persist, prices, save, select, taxiIds, type TaxiId } from './save'
import { taxis } from './taxis'

const el = (id: string) => document.getElementById(id)!

// The Komis panel: taxis for sale with a Kup button, and the ones the player owns with Wybierz.
// `pick` puts the chosen body at the taxi spot; showing and hiding the panel is up to the caller.
export function shop(pick: (id: TaxiId) => void) {
  const say = (text: string) => (el('shop-msg').textContent = text)

  function row(id: TaxiId, note: string, label: string, enabled: boolean, act: () => void, forSale = false) {
    const li = document.createElement('li'),
      info = document.createElement('div'),
      name = document.createElement('b'),
      detail = document.createElement('small'),
      button = document.createElement('button')
    name.textContent = taxis[id].name
    if (forSale) {
      const price = document.createElement('em')
      price.textContent = `${prices[id]} zł`
      name.append(price)
    }
    detail.textContent = note
    info.append(name, detail)
    button.type = 'button'
    button.textContent = label
    button.disabled = !enabled
    button.classList.toggle('primary', forSale)
    button.onclick = act
    li.append(info, button)
    return li
  }

  function render() {
    el('shop-cash').textContent = `${save.cash} zł`
    const forSale = taxiIds.filter((id) => !save.owned.includes(id))
    el('shop-sale-title').hidden = !forSale.length
    el('shop-sale').replaceChildren(
      ...forSale.map((id) => {
        const missing = prices[id] - save.cash
        return row(
          id,
          missing > 0 ? `${taxis[id].blurb} Brakuje ${missing} zł.` : taxis[id].blurb,
          'Kup',
          missing <= 0,
          () => {
            if (!buy(save, id) || !select(save, id)) return
            persist()
            pick(id)
            say(`Kupione: ${taxis[id].lower}. Stoi przed komisem, wsiadaj.`)
            render()
          },
          true,
        )
      }),
    )
    el('shop-owned').replaceChildren(
      ...save.owned.map((id) => {
        const chosen = save.selected === id
        return row(id, taxis[id].blurb, chosen ? 'Wybrana' : 'Wybierz', !chosen, () => {
          if (!select(save, id)) return
          persist()
          pick(id)
          say(`Wybrana: ${taxis[id].lower}. Stoi przed komisem, wsiadaj.`)
          render()
        })
      }),
    )
  }

  return {
    open() {
      say('')
      render()
    },
  }
}

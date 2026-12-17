import { boosts, KAWA_RIDES, POCKET, useBoost } from './boosts'
import { persist, save } from './save'

const el = (id: string) => document.getElementById(id)!
const rides = (n: number) => `${n} ${n === 1 ? 'kurs' : 'kursy'}`

export function pocketHud(notify: (message: string) => void, blocked: () => boolean) {
  const box = el('pocket'),
    status = el('taxi-boost')
  let inCab = false,
    drawn = ''

  function use(slot: number) {
    if (!inCab) return notify('Kieszeń działa w taksówce')
    const { used, id } = useBoost(save, slot)
    if (!id) return
    if (!used) return notify(`${boosts[id].name} już działa`)
    persist()
    drawn = ''
    notify(
      id === 'kawa'
        ? `Kawa: podwójne napiwki przez ${KAWA_RIDES} kursy`
        : 'Drożdżówka: więcej czasu na napiwek',
    )
  }

  const slots = Array.from({ length: POCKET }, (_, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      if (!blocked()) use(i)
    })
    box.append(button)
    return button
  })

  function update(taxiOn: boolean) {
    inCab = taxiOn
    box.hidden = !taxiOn || !save.pocket.length
    status.hidden = !taxiOn
    const key = `${taxiOn}|${save.pocket}|${save.kawa}|${save.bun}`
    if (!taxiOn || key === drawn) return
    drawn = key
    slots.forEach((button, i) => {
      const id = save.pocket[i],
        icon = document.createElement('i'),
        label = document.createElement('small'),
        hint = document.createElement('kbd')
      icon.textContent = id ? boosts[id].icon : ''
      label.textContent = id ? boosts[id].name : ''
      hint.textContent = String(i + 1)
      button.replaceChildren(icon, label, hint)
      button.disabled = !id
      button.ariaLabel = id ? `Użyj: ${boosts[id].name}` : 'Pusty slot'
    })
    const lines = []
    if (save.kawa > 0) lines.push(`${boosts.kawa.icon} Kawa ×2: ${rides(save.kawa)}`)
    if (save.bun) lines.push(`${boosts.bun.icon} Drożdżówka: ten kurs`)
    status.replaceChildren(
      ...lines.map((text) => {
        const line = document.createElement('div')
        line.textContent = text
        return line
      }),
    )
    status.hidden = !lines.length
  }

  return { use, update }
}

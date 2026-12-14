import * as T from 'three'
import { people } from './actors'
import type { gameAudio } from './audio'
import { distance, type Point } from './geo'

export type Resident = (typeof people)[number]
const edge = 'min(130px, 30vw)'
type Line = { bubble: HTMLElement; until: number; voiced: boolean; done: () => void }

// Speech bubbles above residents, voiced through the game's single speech
// channel (recorded clip when the exact line has one, else the local Polish
// system voice, else text only). `say` resolves when the line is over, so
// residents can take turns: `await say(a, '…'); await say(b, '…')`.
export function speech(
  audio: Pick<ReturnType<typeof gameAudio>, 'speak' | 'stopSpeech'>,
  layer: HTMLElement,
) {
  const lines = new Map<Resident, Line>()
  const v = new T.Vector3()
  let now = 0
  function end(who: Resident) {
    const line = lines.get(who)
    if (!line) return
    lines.delete(who)
    line.bubble.remove()
    line.done()
  }
  function say(who: Resident, text: string, volume = 0.9) {
    end(who)
    const bubble = document.createElement('p')
    bubble.className = 'bubble'
    bubble.textContent = text
    bubble.hidden = true
    layer.append(bubble)
    return new Promise<void>((done) => {
      // Text stays up long enough to read; a slower voice keeps it up longer.
      const line: Line = { bubble, until: now + Math.min(9, 1.8 + text.length * 0.055), voiced: true, done }
      lines.set(who, line)
      void audio.speak(text, Math.max(0, people.indexOf(who)), volume, () => (line.voiced = false))
    })
  }
  const speaking = (who?: Resident) => (who ? lines.has(who) : lines.size > 0)
  // Drop every bubble and cut the voice, e.g. before a dialog opens.
  function hush() {
    if ([...lines.values()].some((l) => l.voiced)) audio.stopSpeech()
    for (const who of [...lines.keys()]) end(who)
  }
  // Per frame, with game time (pauses with the game) and the player's position.
  function update(t: number, camera: T.Camera, from: Point) {
    now = t
    for (const [who, line] of lines) {
      if (t > line.until && (!line.voiced || t > line.until + 12)) {
        end(who)
        continue
      }
      v.set(who.pos[0], who.floor + 1.97, who.pos[1]).project(camera)
      line.bubble.hidden = v.z > 1 || v.z < 0 || Math.abs(v.x) > 1.1 || distance(from, who.pos) > 40
      if (line.bubble.hidden) continue
      // Keep the whole bubble on screen when its resident is near the edge.
      line.bubble.style.left = `clamp(${edge}, ${(1 + v.x) * 50}%, calc(100% - ${edge}))`
      line.bubble.style.top = (1 - v.y) * 50 + '%'
    }
  }
  return { say, speaking, hush, update }
}

// Passing remarks: a resident within a few metres greets the player once per
// approach, at most every 20–40 s, and never over another line or a dialog.
const chat = [
  'Dzień dobry! Ładny dzień dziś mamy, co?',
  'Dzień dobry, dzień dobry. Na spacerek?',
  'O, sąsiad! Jak zdrowie?',
  'Kłaniam się! Pozdrowienia dla mamy.',
  'Miłego dnia życzę!',
  'Pogoda jak na zamówienie. Byle wieczorem nie lunęło.',
  'W radiu mówili, że jutro ma padać. Zobaczymy.',
  'Wiatr od zalewu idzie, zaraz się ochłodzi.',
  'Chleb znowu podrożał. Niedługo na raty będziemy brać.',
  'Pan widział ceny w warzywniaku? Pomidory jak złoto.',
  'Masło po ile teraz? Aż strach do sklepu iść.',
  'W naszym bloku wreszcie windę naprawili. Tydzień się po schodach chodziło!',
  'Pani z trzeciego piętra mówiła, że w spółdzielni nowy prezes.',
  'Słyszał pan? U Nowaków wnuczek się urodził. Trzy sześćset!',
  'Znowu ktoś pod klatką parkuje na trawniku. Ja tam nic nie mówię.',
  'Na działkę idę. Ogórki same się nie podleją.',
  'Nad Lubianką dzisiaj ludzi jak w Sopocie.',
  'Woda w zalewie ponoć ciepła. Ale ja tam nie sprawdzam.',
  'Gofry na molo pyszne, tylko kolejka do samego parkingu.',
  'Kaczki dziś jakieś głodne. Nie ma pan bułki?',
  'Ładnie tu teraz wyremontowali, prawda?',
  'Kiedyś tu same łąki były, a teraz proszę, port!',
]
const scooterChat = [
  'Tylko ostrożnie na tej hulajnodze!',
  'Ale pan śmiga! Kask by się przydał.',
  'Wolniej, wolniej, tu dzieci chodzą!',
  'O, elektryczna? Wnuczek też taką ma.',
  'Daleko pan zajedzie na jednej baterii?',
  'Hulajnogą do sklepu to wygoda. Tylko te krawężniki!',
]

export function passersby(talk: ReturnType<typeof speech>) {
  const next = people.map(() => 0),
    greeted = people.map(() => false),
    recent: string[] = []
  return (t: number, from: Point, floor: number, riding: boolean, skip: (i: number) => boolean) => {
    people.forEach((who, i) => {
      const d = distance(who.pos, from)
      if (d > 6.5) greeted[i] = false
      if (greeted[i] || d > 4.2 || t < next[i] || Math.abs(who.floor - floor) > 1.9) return
      if (skip(i) || talk.speaking()) return
      const pool = riding && Math.random() < 0.6 ? scooterChat : chat
      let text = pool[Math.floor(Math.random() * pool.length)]
      while (recent.includes(text)) text = pool[Math.floor(Math.random() * pool.length)]
      recent.push(text)
      if (recent.length > 4) recent.shift()
      greeted[i] = true
      next[i] = t + 20 + Math.random() * 20
      void talk.say(who, text)
    })
  }
}

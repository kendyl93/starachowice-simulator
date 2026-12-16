import * as T from 'three'
import { people } from './actors'
import type { gameAudio } from './audio'
import { distance, type Point } from './geo'

export type Resident = (typeof people)[number]
// Anyone with a bubble: a named resident (voiced by index) or a pedestrian with its own voice.
// `aboard`: sitting in the player's car, so the line is a caption, not a bubble over the road.
export type Speaker = { pos: Point; floor: number; voice?: number; aboard?: boolean }
const edge = 'min(130px, 30vw)'
type Line = { bubble: HTMLElement; until: number; voiced: boolean; far: boolean; done: () => void }
// Further than this from the player, a line is neither shown nor voiced. In multiplayer the world
// keeper runs conversations near every player, most of them out of its own earshot.
const HEAR = 40

// Speech bubbles above residents, voiced through the game's single speech
// channel (recorded clip when the exact line has one, else the local Polish
// system voice, else text only). `say` resolves when the line is over, so
// residents can take turns: `await say(a, '…'); await say(b, '…')`.
export function speech(
  audio: Pick<ReturnType<typeof gameAudio>, 'speak' | 'place' | 'stopSpeech'>,
  layer: HTMLElement,
) {
  const lines = new Map<Speaker, Line>()
  const listeners: ((who: Speaker, text: string) => void)[] = []
  const v = new T.Vector3()
  let now = 0,
    here: Point | undefined,
    voicing: Speaker | undefined
  function end(who: Speaker) {
    const line = lines.get(who)
    if (!line) return
    lines.delete(who)
    line.bubble.remove()
    line.done()
  }
  // Where a speaker is heard, -1 (left) … 1 (right) of the camera.
  let view: T.Camera | undefined
  function sideOf(who: Speaker) {
    if (!view) return 0
    v.set(who.pos[0], who.floor + 1.6, who.pos[1]).applyMatrix4(view.matrixWorldInverse)
    return (0.85 * v.x) / Math.max(1.5, Math.hypot(v.x, v.z))
  }
  // `heard` marks a line another player's window started, so it is not passed on again.
  function say(who: Speaker, text: string, volume = 0.9, heard = false) {
    end(who)
    if (!heard) listeners.forEach((cb) => cb(who, text))
    const far = !!here && distance(here, who.pos) > HEAR
    const side = sideOf(who)
    const bubble = document.createElement('p')
    bubble.className = 'bubble'
    bubble.textContent = text
    bubble.hidden = true
    layer.append(bubble)
    return new Promise<void>((done) => {
      // Text stays up long enough to read; a slower voice keeps it up longer.
      const until = now + Math.min(9, 1.8 + text.length * 0.055)
      const line: Line = { bubble, until, voiced: !far, far, done }
      lines.set(who, line)
      if (far) return
      const voice = who.voice ?? Math.max(0, people.indexOf(who as Resident))
      voicing = who
      void audio.speak(text, voice, volume, () => (line.voiced = false), side)
    })
  }
  // Without `who`: is anyone within earshot talking?
  const speaking = (who?: Speaker) => (who ? lines.has(who) : [...lines.values()].some((l) => !l.far))
  // Drop every bubble and cut the voice, e.g. before a dialog opens.
  function hush() {
    if ([...lines.values()].some((l) => l.voiced)) audio.stopSpeech()
    for (const who of [...lines.keys()]) end(who)
  }
  // Per frame, with game time (pauses with the game) and the player's position.
  function update(t: number, camera: T.Camera, from: Point) {
    now = t
    view = camera
    here = from
    if (voicing && lines.get(voicing)?.voiced) audio.place(sideOf(voicing))
    for (const [who, line] of lines) {
      if (t > line.until && (!line.voiced || t > line.until + 12)) {
        end(who)
        continue
      }
      v.set(who.pos[0], who.floor + 1.97, who.pos[1]).project(camera)
      line.bubble.classList.toggle('aboard', !!who.aboard)
      if (who.aboard) {
        line.bubble.hidden = false
        continue
      }
      line.bubble.hidden = v.z > 1 || v.z < 0 || Math.abs(v.x) > 1.1 || distance(from, who.pos) > HEAR
      if (line.bubble.hidden) continue
      // Keep the whole bubble on screen when its resident is near the edge.
      line.bubble.style.left = `clamp(${edge}, ${(1 + v.x) * 50}%, calc(100% - ${edge}))`
      line.bubble.style.top = (1 - v.y) * 50 + '%'
    }
  }
  return {
    say,
    speaking,
    hush,
    update,
    // Every line said in this window, for the other players to hear too.
    onSay: (cb: (who: Speaker, text: string) => void) => void listeners.push(cb),
  }
}

// Passing remarks: a resident within a few metres greets the player once per
// approach, at most every 20–40 s, and never over another line or a dialog.
// Pedestrians join in half as often, with a shared 15–30 s gap between them.
export const chat = [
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
  'Do roboty lecę. W strefie na szóstą trzeba być.',
  'Wnuk po technikum od razu robotę w fabryce MAN dostał!',
  'Zięć w Gerdzie pracuje, przy drzwiach. Roboty mają pełne ręce.',
  'Mój ojciec trzydzieści lat w Starze przepracował. Dobre to były ciężarówki.',
]
export const scooterChat = [
  'Tylko ostrożnie na tej hulajnodze!',
  'Ale pan śmiga! Kask by się przydał.',
  'Wolniej, wolniej, tu dzieci chodzą!',
  'O, elektryczna? Wnuczek też taką ma.',
  'Daleko pan zajedzie na jednej baterii?',
  'Hulajnogą do sklepu to wygoda. Tylko te krawężniki!',
]

export function passersby(talk: ReturnType<typeof speech>, crowd: () => Speaker[] = () => []) {
  const next = new WeakMap<Speaker, number>(),
    greeted = new WeakSet<Speaker>(),
    recent: string[] = []
  let calm = 0
  // A shouter (Kamil) calls out from further away and keeps going while the
  // player lingers, working through his own lines before repeating any.
  const unsaid = new WeakMap<Speaker, string[]>()
  function shout(who: Speaker, lines: string[]) {
    let left = unsaid.get(who)
    if (!left?.length) unsaid.set(who, (left = [...lines].sort(() => Math.random() - 0.5)))
    return left.pop()!
  }
  return (t: number, from: Point, floor: number, riding: boolean, skip: (who: Speaker) => boolean) => {
    for (const who of [...people, ...crowd()]) {
      const d = distance(who.pos, from),
        stranger = !people.includes(who as Resident),
        shouts = stranger ? undefined : (who as Resident).shouts
      if (d > (shouts ? 12 : 6.5)) {
        greeted.delete(who)
        if (shouts) next.delete(who)
      }
      if (
        (greeted.has(who) && !shouts) ||
        d > (shouts ? 8 : 4.2) ||
        t < (next.get(who) ?? 0) ||
        Math.abs(who.floor - floor) > 1.9
      )
        continue
      if (skip(who) || talk.speaking() || (stranger && t < calm)) continue
      // Fresh approach: shout at once. Lingering: again every 12–20 s.
      if (shouts) {
        next.set(who, t + 12 + Math.random() * 8)
        void talk.say(who, shout(who, shouts), 1)
        continue
      }
      greeted.add(who)
      next.set(who, t + 20 + Math.random() * 20)
      if (stranger && Math.random() < 0.5) continue
      if (stranger) calm = t + 15 + Math.random() * 15
      const pool = riding && Math.random() < 0.6 ? scooterChat : chat
      let text = pool[Math.floor(Math.random() * pool.length)]
      while (recent.includes(text)) text = pool[Math.floor(Math.random() * pool.length)]
      recent.push(text)
      if (recent.length > 4) recent.shift()
      void talk.say(who, text)
    }
  }
}

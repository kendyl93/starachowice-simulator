import * as T from 'three'
import { beam, box, cream, group, orange, rod } from './art'
import { texture } from './environment'
import { land, local, lowerY, upperY, type Point } from './geo'
import { kamilAt } from './kamil'
import { piotr } from './piotr'

export const people: {
  name: string
  pos: Point
  floor: number
  color: number
  look: Partial<Look>
  lines: string[]
  shouts?: string[]
  shop?: string[]
  // Piotr: sits on his bench and never walks off it (src/piotr.ts); his reactions to a Kurs dnia run.
  seated?: boolean
  kurs?: { record: string[]; slower: string[]; podium: string[] }
}[] = [
  {
    name: 'Pani Krysia',
    pos: local(-1.47, 9.7),
    floor: upperY,
    color: 0x954956,
    look: {
      female: true,
      old: true,
      hair: 'bun',
      hairColor: 0xb2a798,
      skin: 0xdcae92,
      pants: 0x4d454b,
      skirt: true,
      glasses: true,
      build: 0.4,
      height: 0.91,
      bags: [0x347380, 0xc88942],
    },
    lines: [
      'Panie, ja z tymi siatkami szybciej dojdę na koniec dolnego pomostu niż pan na tej hulajnodze. Ścigamy się?',
      'No, nareszcie! Zdążyłam jeszcze do Wąchocka po drobne. Co? Przecież mówiłam, że znam skrót.',
    ],
  },
  {
    name: 'Pan Mirek',
    pos: [-181, -38] as Point,
    floor: 0,
    color: 0x395859,
    look: { hair: 'short', hairColor: 0x3a2a20, build: 0.5, height: 0.99 },
    lines: [
      'Czemu w Wąchocku lody sprzedają na metry? Bo sołtys powiedział, że gałki to on ma w radiu.',
      'Waniliowe wyszły. Truskawkowe też. Ale jak pan poczeka, to może któreś wrócą.',
    ],
  },
  {
    name: 'Wędkarz Zbyszek',
    pos: [16, 97] as Point,
    floor: lowerY,
    color: 0x696643,
    look: {
      old: true,
      hair: 'bald',
      hairColor: 0x6b6058,
      skin: 0xc48e6c,
      pants: 0x4a4238,
      build: 0.7,
      height: 0.97,
    },
    lines: [
      'W Wąchocku ryby biorą na dowód. U nas, nad Lubianką, nawet na gotówkę nie chcą.',
      'Ciszej z tą hulajnogą, bo mi się spławik obudzi.',
    ],
  },
  {
    name: 'Ola',
    pos: [-63, 21] as Point,
    floor: 0,
    color: 0xbb6135,
    look: {
      female: true,
      hair: 'ponytail',
      hairColor: 0x6b4a2e,
      skin: 0xd9a888,
      pants: 0x1c1c22,
      shoes: 0xe8e4da,
      build: -0.6,
      height: 0.95,
    },
    lines: [
      'Nad Lubiankę przyszłam pobiegać. Na razie dwa razy obiegłam kolejkę po gofry.',
      'Jak ktoś ci powie, że to nad morzem, popatrz na rejestracje. Same TST.',
    ],
  },
  {
    name: 'Pan Heniek',
    pos: [-177, -35] as Point,
    floor: 0,
    color: 0x455869,
    look: { old: true, hair: 'bald', hairColor: 0xc0bab2, skin: 0xd8a98c, build: 0.2, height: 0.95 },
    lines: [
      'Kiedyś ze Starachowic wyjeżdżały Stary. Teraz patrz pan, stary wyjeżdża na hulajnodze.',
      'W porcie mówią, że z Wąchocka płynie prom. Tylko czekają, aż sołtys dokopie kanał.',
    ],
  },
  {
    name: 'Pani Basia',
    pos: [1166, -1048] as Point,
    floor: land([1166, -1048]),
    color: 0x664c91,
    look: {
      female: true,
      hair: 'bob',
      hairColor: 0x9a6a3a,
      skin: 0xe0b498,
      pants: 0x36445a,
      skirt: true,
      build: 0.3,
      height: 0.93,
    },
    lines: [
      'Nad Lubiankę? Jedź pan Żytnią. Jak pana wyprzedzi Krysia z siatkami, to za nią!',
      'Tu na Wysockiego to ja za nawigację robię. Tylko głosu się nie da wyłączyć.',
    ],
  },
  {
    name: 'Bartek',
    pos: [1007, -1171] as Point,
    floor: land([1007, -1171]),
    color: 0x305e97,
    look: {
      hair: 'short',
      hairColor: 0x1a1414,
      skin: 0xc99070,
      pants: 0x36445a,
      shoes: 0x4a3426,
      height: 1.01,
    },
    lines: [
      'Galaktyka 2? Tu, na Prądzyńskiego. Czujesz sos czosnkowy? To już jesteś na orbicie.',
      'Kazałem pokroić pizzę na sześć kawałków. Ośmiu to ja za nic nie zjem!',
    ],
  },
  {
    name: 'Pani Jadzia',
    pos: [-190, -99] as Point,
    floor: land([-190, -99]),
    color: 0xb44f38,
    look: { female: true, hair: 'long', hairColor: 0x4a3426, pants: 0x2a3440, build: 0.1, height: 0.94 },
    lines: [
      'Na bank zaparkowałam koło budki z frytkami. Tylko koło której, kurczę?',
      'Mąż woła z parkingu, żebym i jemu coś wzięła. No to wzięłam. Serwetki.',
    ],
  },
  {
    // Always in front of the shop at Lelewela 3a. Heroes III, black holes and
    // maps, whether anyone asked or not.
    name: 'Kamil',
    pos: kamilAt,
    floor: land(kamilAt),
    color: 0x5a6b3a,
    look: { hair: 'crop', glasses: true, skin: 0xe0b498, build: -0.4, height: 1 },
    lines: [
      'Dobra, słuchaj, bo to ważne. W Heroes trzecich Czarne Smoki są odporne na wszystkie czary. Na wszystkie! Rzucasz Armagedon, cała armia wroga płonie, a twoje smoki stoją i patrzą. To nie jest strategia. To jest fizyka.',
      'Wiesz, że czas na satelitach GPS płynie szybciej niż u nas, na Lelewela? Około trzydziestu ośmiu mikrosekund na dobę. Jakby tego nie poprawiali, telefon by cię po jednym dniu wysłał jakieś dziesięć kilometrów za Wąchock.',
      'Obeliski! Każdy odkrywa kawałek mapy do Graala. Ludzie biegają po całej mapie, a ja ci mówię: zbuduj Graala i masz pięć tysięcy złota dziennie i połowę jednostek więcej co tydzień. Policzyłem. Dwa razy.',
      'Gwiazda neutronowa. Łyżeczka tej materii waży kilka miliardów ton. Łyżeczka! Nawet Behemot by tego nie podniósł. Sprawdzałem statystyki, nie podniósłby.',
      'Archanioł i Arcydiabeł się nienawidzą. Plus pięćdziesiąt procent obrażeń, jak się spotkają. Ja to rozumiem, bo ja tak samo mam z ludźmi, co mówią, że Ziemia jest płaska.',
      'Mapa w szkole kłamie. Grenlandia wygląda jak Afryka, a Afryka jest od niej czternaście razy większa. To przez rzut Merkatora. Nikt o tym nie mówi! No, poza mną. Teraz.',
    ],
    // Shouted whenever the player passes within earshot.
    shouts: [
      'Ej! Byłeś kiedyś w Utopii Smoków? Cztery rodzaje smoków pilnują skarbu. Nie idź tam bez Archaniołów!',
      'Ej, ty! Wiesz, czemu Czarne Smoki i Armagedon to najlepsze combo w Heroes? Chodź, wytłumaczę!',
      'Czytałem wczoraj o czarnych dziurach! Jak tam wpadniesz, to cię rozciąga jak makaron. To się naprawdę nazywa spaghettyfikacja!',
      'Hej! Światło ze Słońca leci do nas osiem minut i dwadzieścia sekund. Czyli Słońce, które widzisz, to już przeszłość!',
      'Psst! Nekromancja na ekspercie plus wzmacniacz nekromancji. Każda bitwa i masz więcej szkieletów. Po paru miesiącach tysiące. Tysiące!',
      'Ej! Miesiąc Zarazy w Heroes zabiera połowę jednostek do kupienia. Połowę! Zawsze kupuj wszystko przed pierwszym dniem miesiąca!',
      'Słuchaj! Behemoty obniżają obronę wroga o czterdzieści procent, a Prastare Behemoty o osiemdziesiąt. Ludzie tego nie doceniają!',
      'Ej! Starachowice leżą na pięćdziesiątym pierwszym równoleżniku. Sprawdzałem na mapie. Tej prawdziwej, nie w Heroes!',
      'Hej! Wiesz, że Mutare piła smoczą krew i stała się pół-smokiem? Ja bym też chciał, ale tylko na weekendy.',
      'Ej! Jakbyś miał mrówkę wielkości Behemota, to by się udusiła. Prawo kwadratu i sześcianu! Biologia to matematyka!',
      'Hej! Solmyr ma specjalizację w łańcuchu błyskawic. Najlepszy bohater. Nie dyskutuj, policzyłem obrażenia!',
      'Psst! Jebus Cross w HotA to najlepszy szablon mapy. Środek jest najbogatszy, ale strażnicy tam są straszni!',
      'Ej! Zero absolutne to minus dwieście siedemdziesiąt trzy i piętnaście setnych stopnia. U nas w zimie na przystanku czasem blisko!',
      'Hej, ty! Problem Monty Halla! Trzy drzwi, zawsze zmieniaj wybór. Szansa rośnie z jednej trzeciej do dwóch trzecich. Nikt mi nie wierzy!',
    ],
    shop: [
      'Kawa! Kofeina blokuje w mózgu receptory adenozyny, czyli tej od zmęczenia. Mózg myśli, że jesteś wypoczęty. Naukowo oszukujesz własną głowę. Bierz!',
      'Drożdżówka to cukier, a cukier to paliwo dla mózgu. Mózg to dwa procent masy ciała, a zjada jakieś dwadzieścia procent energii. Dlatego ja tyle jem. Tłumaczę się.',
      'Trzy rzeczy w kieszeni, nie więcej. W Heroes trzecich armia ma siedem miejsc i też trzeba wybierać, kogo zostawić w domu.',
    ],
  },
  {
    // Invented, not a real person. On the bench in front of the building next to Kamil's shop; the only
    // way into Kurs dnia. Loves every car and knows how they work, but not what the parts are called.
    name: 'Piotr',
    pos: piotr.at,
    floor: land(piotr.at),
    color: 0xa8402c,
    look: {
      hair: 'short',
      hairColor: 0x3b2a1c,
      skin: 0xd9a888,
      pants: 0x2a2d35,
      shoes: 0xe8e4da,
      build: -0.1,
      height: 0.98,
    },
    seated: true,
    // What he says when you sit down with him, one after another.
    lines: [
      'Panie kochany, siadaj Pan. Dziś jest taka trasa, że… no, na chłopski rozum, kto szybszy, ten lepszy. Jedziesz?',
      'Siema, szefie! Ale bryka, no wypas, ekstra! Chcesz se pojeździć na czas? Gaz do dechy i jazda bez trzymanki!',
      'Faceta to musi być czuć, panie. Auto tak samo. Gaz w podłogę i słuchasz, jak ten, no, cylinder bulgocze. Pojedziesz trasę?',
      'A iiidź Pan! Nie wiesz, co to Kurs dnia? Jedna trasa, wszyscy jadą i… no, kto pierwszy, ten pierwszy.',
      'Ej, panie kochany, w Starachowicach to my kiedyś z Polonezem… no, z gablotą, po rynku, na gumie! Teraz ty. Kto z kopyta, ten wygrywa.',
      'Luzik, siadaj Pan, ławka ciepła. Trasa na dziś gotowa, jak w banku. Tylko nie na pałę, no, z głową. Jedziesz?',
      'O, taksiarz! Ty tam masz pod maską… no, ten wałek od kierownicy. Dobra, jest trasa na dziś. Pokaż Pan, co umiesz!',
      'Czołem, kolego! Jedna trasa na dzień, świeża jak bułka z rana. Ja trzymam stoper, ty trzymaj… no, ten, kierownicę. Jedziesz?',
      'Ja bym ci powiedział, co ci w tym aucie… ten, no, kondensator od zawieszenia pracuje. Ale ja tu siedzę. Ty jedź, ja trzymam czas.',
      'Fura, panie, to nie jest szpan. Fura to jest… no, to jest charakter. Pokaż Pan, jaki masz. Dziś trasa jest taka, że palce lizać.',
    ],
    // After a run: a new best, a slower run, and a place among the first three.
    kurs: {
      record: [
        'Panie kochany! Ale żeś pojechał! Na chłopski rozum, to jest rekord. Nawet tłumik by się wzruszył.',
        'Matko jedyna, ni to Fiat, ni to rakieta! Rekord, panie, rekord, pełen wypas!',
        'Z kopyta, z jajem, elegancko! Takiego czasu to ja w życiu nie widziałem, a ja… no, wiele widziałem. Rekord dnia, szefie!',
        'Faceta to musi być czuć, a ciebie czuć na całą tablicę! Nowy rekord dnia, no… no, wow.',
      ],
      slower: [
        'No, było dobrze. Tylko ci się ten, no, sprzęgło… nie, noga ugięła. Jeszcze raz, panie kochany!',
        'A iiidź Pan, to nie jest twój czas. Na chłopski rozum, ten zakręt trzeba było… no, ciąć!',
        'Szkoda gadać, panie. Wolno, jakbyś maluchem pod górkę, z babcią i… no, z arbuzem. Jeszcze raz, dasz radę!',
        'Lipa, ale luzik. Nie piłuj tak, tylko dociśnij… no, ten pedał z prawej. Gaz, nie hamulec! Jeszcze raz!',
      ],
      podium: [
        'Panie kochany, pierwsza trójka! Ja bym ci za to dał… no, ten, kluczyk. Szczęśliwy kluczyk.',
        'Na pudle, szefie! Ja bym ci postawił… no, ten, oranżadę. Zimną, z bąbelkiem!',
        'Pierwsza trójka, no no! Faceta to musi być czuć, a ciebie czuć aż tu, na ławce. Bomba, panie kochany!',
      ],
    },
  },
]
const black = 0x191b1a,
  denim = 0x36445a,
  skin = 0xd2a07f
const fabric = texture(128, (c) => {
  c.fillStyle = '#eee'
  c.fillRect(0, 0, 128, 128)
  c.fillStyle = '#14120d22'
  for (let i = 0; i < 4200; i++) c.fillRect(Math.random() * 128, Math.random() * 128, 1, 1.5)
})
const paints = new Map<string, T.MeshStandardMaterial>()
const shadow = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  map: texture(64, (c) => {
    const shade = c.createRadialGradient(32, 32, 3, 32, 32, 32)
    shade.addColorStop(0, '#1c130ad9')
    shade.addColorStop(1, '#1c130a00')
    c.fillStyle = shade
    c.fillRect(0, 0, 64, 64)
  }),
})
function contact(g: T.Group, w: number, d: number) {
  const m = new T.Mesh(new T.PlaneGeometry(w, d), shadow)
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.01
  g.add(m)
  return m
}
// Elliptical cross sections with independent width, depth and forward offset.
// Each piece is modelled around its joint, including the fabric folds.
function form(g: T.Group, c: number, rings: [number, number, number, number?][], x = 0, bare = false) {
  const v: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const n = 14
  rings.forEach(([y, w, d, z = 0], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2
      v.push(x + w * Math.sin(a), y, z + d * Math.cos(a))
      uv.push(w * Math.sin(a) * 4, y * 3)
      if (i) {
        const a = i * n + j,
          b = i * n + ((j + 1) % n)
        indices.push(a - n, b - n, a, b - n, b, a)
      }
    }
  })
  const end = v.length / 3 - n
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const key = `${c}${bare ? 'b' : ''}`
  if (!paints.has(key))
    paints.set(
      key,
      new T.MeshStandardMaterial({ color: c, roughness: bare ? 0.7 : 0.94, map: bare ? null : fabric }),
    )
  const m = new T.Mesh(geo, paints.get(key)!)
  m.castShadow = m.receiveShadow = true
  g.add(m)
  return m
}

function clubPrint(body: T.Group, trunk: [number, number, number, number?][]) {
  const logo = texture(512, (c) => {
    c.fillStyle = '#f0e7ca'
    c.textAlign = 'center'
    c.font = 'italic 1000 201px "Barlow Condensed", sans-serif'
    c.fillText('STAR', 256, 247, 470)
    c.font = '800 54px Barlow, sans-serif'
    c.fillText('STARACHOWICE', 256, 327, 474)
    for (const y of [73, 360]) c.fillRect(41, y, 430, 10)
  })
  const [, w, d, z = 0] = trunk[4]
  const geo = new T.PlaneGeometry(0.3, 0.268, 16, 1)
  const pos = geo.getAttribute('position')
  for (let j = 0; j < pos.count; j++)
    pos.setZ(j, z + d * Math.sqrt(Math.max(0, 1 - (pos.getX(j) / w) ** 2)) + 0.006)
  const patch = new T.Mesh(geo, new T.MeshStandardMaterial({ map: logo, alphaTest: 0.3 }))
  // Unlike the shared paints, this material and its texture belong to one body.
  patch.material.userData.own = true
  patch.position.y = 1.28
  body.add(patch)
}

export type Hair = 'short' | 'crop' | 'bald' | 'long' | 'bob' | 'ponytail' | 'bun'
// Everything that tells one resident from another. `build` runs from -1 (slim)
// to 1 (heavy); `height` scales the 1.80 m base figure.
export type Look = {
  female: boolean
  old: boolean
  hair: Hair
  hairColor: number
  skin: number
  jacket: number
  pants: number
  shoes: number
  skirt: boolean
  build: number
  height: number
  glasses: boolean
  bags?: [number, number]
}
type Ring = [number, number, number, number?]
const widen = (rings: Ring[], kx: number, kz = kx): Ring[] =>
  rings.map(([y, w, d, z = 0]) => [y, w * kx, d * kz, z * kz])
// Front surface of an elliptical ring at sideways offset x.
const front = ([, w, d, z = 0]: Ring, x: number) => z - d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2))
// Skull from chin (0) to crown (0.236): 0.15 wide, 0.2 deep, jaw narrower than the brow.
const skull: Ring[] = [
  [0, 0.022, 0.022, -0.07],
  [0.018, 0.048, 0.044, -0.056],
  [0.045, 0.063, 0.072, -0.028],
  [0.075, 0.066, 0.088, -0.01],
  [0.105, 0.072, 0.098, 0],
  [0.135, 0.075, 0.101, 0.004],
  [0.165, 0.076, 0.1, 0.007],
  [0.19, 0.071, 0.093, 0.009],
  [0.212, 0.058, 0.078, 0.012],
  [0.228, 0.036, 0.05, 0.014],
  [0.236, 0.008, 0.012, 0.014],
]
// Close-cut hair over the crown; the hairline sits about 0.17 up the face.
const cap: Ring[] = [
  [0.088, 0.077, 0.07, 0.036],
  [0.15, 0.081, 0.094, 0.02],
  [0.185, 0.08, 0.102, 0.008],
  [0.21, 0.075, 0.097, 0.008],
  [0.23, 0.062, 0.082, 0.011],
  [0.246, 0.036, 0.05, 0.013],
  [0.252, 0.006, 0.008, 0.013],
]
const hairdos: Record<Hair, Ring[][]> = {
  short: [cap],
  crop: [widen(cap, 0.975, 0.985)],
  bald: [
    [
      [0.08, 0.076, 0.07, 0.034],
      [0.15, 0.08, 0.088, 0.024],
      [0.162, 0.078, 0.084, 0.024],
    ],
  ],
  long: [
    cap,
    [
      [-0.1, 0.07, 0.042, 0.058],
      [-0.02, 0.083, 0.058, 0.048],
      [0.06, 0.087, 0.07, 0.04],
      [0.13, 0.085, 0.085, 0.03],
      [0.17, 0.08, 0.09, 0.025],
    ],
  ],
  bob: [
    cap,
    [
      [0.005, 0.08, 0.064, 0.042],
      [0.06, 0.088, 0.075, 0.035],
      [0.13, 0.086, 0.088, 0.028],
      [0.17, 0.081, 0.093, 0.022],
    ],
  ],
  ponytail: [
    cap,
    [
      [-0.05, 0.008, 0.008, 0.128],
      [0.02, 0.022, 0.02, 0.124],
      [0.1, 0.028, 0.026, 0.116],
      [0.18, 0.024, 0.022, 0.1],
    ],
  ],
  bun: [
    widen(cap, 1.03, 1.02),
    [
      [0.17, 0.03, 0.03, 0.105],
      [0.2, 0.046, 0.045, 0.11],
      [0.24, 0.036, 0.035, 0.106],
      [0.258, 0.01, 0.01, 0.102],
    ],
  ],
}
// The vertical skeleton is shared: hip joints at 0.92, knees 0.44 below, soles
// 0.48 below the knee, shoulder joints at 1.405, chin at 1.522.
const HIP = 0.92,
  THIGH = 0.44,
  SHIN = 0.48,
  ANKLE = 0.4,
  SHOULDER = 1.405,
  UPPER = 0.3
const torsos = {
  male: [
    [0.93, 0.172, 0.118],
    [0.96, 0.17, 0.116],
    [1.06, 0.158, 0.11],
    [1.16, 0.163, 0.114],
    [1.27, 0.176, 0.122, -0.006],
    [1.36, 0.184, 0.12, -0.004],
    [1.43, 0.19, 0.108],
    [1.465, 0.166, 0.088, 0.004],
    [1.496, 0.12, 0.072, 0.006],
    [1.514, 0.074, 0.063, 0.006],
  ] as Ring[],
  female: [
    [0.94, 0.17, 0.114],
    [1.0, 0.156, 0.106],
    [1.09, 0.136, 0.097],
    [1.18, 0.146, 0.104, -0.002],
    [1.26, 0.158, 0.122, -0.016],
    [1.33, 0.162, 0.116, -0.01],
    [1.42, 0.168, 0.1],
    [1.458, 0.148, 0.082, 0.004],
    [1.489, 0.106, 0.066, 0.006],
    [1.505, 0.066, 0.057, 0.006],
  ] as Ring[],
}
const pelvises = {
  male: [
    [0.79, 0.06, 0.05],
    [0.83, 0.148, 0.104],
    [0.9, 0.168, 0.114],
    [0.98, 0.164, 0.111],
  ] as Ring[],
  female: [
    [0.79, 0.06, 0.05],
    [0.83, 0.164, 0.11],
    [0.9, 0.184, 0.12, 0.004],
    [0.98, 0.16, 0.108],
  ] as Ring[],
}

export function character(scene: T.Scene, id = -1, wear: Partial<Look> = {}) {
  const hero = id < 0
  const look: Look = {
    female: false,
    old: false,
    hair: 'short',
    hairColor: 0x251d1a,
    skin,
    jacket: hero ? 0x164b3c : people[id].color,
    pants: hero ? denim : 0x322f31,
    shoes: hero ? cream : black,
    skirt: false,
    build: 0,
    height: hero ? 1 : 0.975,
    glasses: false,
    ...(hero ? {} : people[id].look),
    ...wear,
  }
  const { female, build, jacket, pants } = look
  // Heavier builds widen the trunk more than the limbs and push the belly out.
  const kw = 1 + 0.1 * build,
    kd = 1 + 0.13 * build,
    belly = Math.max(0, build) * (female ? 0.012 : 0.034),
    limb = (female ? 0.9 : 1) * (1 + 0.08 * build),
    shoulderX = (female ? 0.158 : 0.178) * (1 + 0.05 * build),
    hipX = female ? 0.09 : 0.092
  const root = group(scene),
    body = group(root)
  const torso = group(body, [0, 0], 0, 0)
  const trunk = widen(torsos[female ? 'female' : 'male'], kw, kd).map(([y, w, d, z = 0]): Ring => {
    const b = belly * Math.max(0, 1 - Math.abs(y - 1.08) / 0.17)
    return [y, w, d + b, z - b * 0.8]
  })
  form(torso, jacket, trunk)
  form(body, pants, widen(pelvises[female ? 'female' : 'male'], kw, kd))
  form(
    torso,
    look.skin,
    [
      [1.45, 0.057 * limb, 0.058 * limb, 0.01],
      [1.6, 0.052 * limb, 0.054 * limb, 0.006],
    ],
    0,
    true,
  )
  if (hero) {
    const hem = trunk[0]
    form(torso, 0x112f29, [
      [hem[0] - 0.006, hem[1] + 0.003, hem[2] + 0.003],
      [hem[0] + 0.035, hem[1] + 0.002, hem[2] + 0.002],
    ])
    form(torso, cream, [
      [1.507, 0.08, 0.068, 0.006],
      [1.517, 0.078, 0.067, 0.006],
    ])
    for (let i = 1; i < trunk.length - 2; i++)
      beam(
        torso,
        0xa69773,
        [0, trunk[i - 1][0], front(trunk[i - 1], 0) - 0.002],
        [0, trunk[i][0], front(trunk[i], 0) - 0.002],
        0.005,
      )
    clubPrint(torso, trunk)
  }
  if (look.skirt)
    form(body, pants, [
      [0.46, 0.2 * kw, 0.172 * kd],
      [0.6, 0.192 * kw, 0.158 * kd],
      [0.8, 0.18 * kw, 0.136 * kd],
      [0.95, 0.164 * kw, 0.112 * kd],
      [1.02, 0.15 * kw, 0.104 * kd],
    ])

  const head = group(torso, [0, look.old ? -0.032 : -0.014], 0, female ? 1.514 : 1.522)
  head.scale.setScalar(female ? 0.95 : 1)
  form(head, look.skin, skull, 0, true)
  for (const rings of hairdos[look.hair]) form(head, look.hairColor, rings)
  form(
    head,
    look.skin,
    [
      [0.076, 0.01, 0.01, -0.097],
      [0.088, 0.014, 0.016, -0.1],
      [0.13, 0.007, 0.01, -0.094],
    ],
    0,
    true,
  )
  const at = (y: number, x: number) => {
    const i = skull.findIndex(([r]) => r >= y),
      a = skull[i - 1],
      b = skull[i],
      t = (y - a[0]) / (b[0] - a[0])
    return front(a, x) * (1 - t) + front(b, x) * t
  }
  box(head, 0x9a5a4c, 0, 0.05, at(0.05, 0) + 0.002, 0.034, 0.007, 0.006)
  const joints = [-1, 1].map((s) => {
    const shade = contact(root, 0.3, 0.5)
    form(
      head,
      look.skin,
      [
        [0.075, 0.006, 0.01, 0.012],
        [0.1, 0.012, 0.021, 0.014],
        [0.14, 0.01, 0.018, 0.016],
        [0.155, 0.004, 0.008, 0.016],
      ],
      s * 0.073,
      true,
    )
    const eye = at(0.125, 0.03)
    box(head, 0xf1ebe3, s * 0.03, 0.125, eye + 0.001, 0.022, 0.011, 0.004)
    box(head, 0x2b2420, s * 0.03, 0.125, eye - 0.001, 0.011, 0.011, 0.004)
    box(head, look.hairColor, s * 0.031, 0.143, at(0.143, 0.031) - 0.001, 0.03, 0.007, 0.006).rotation.z =
      s * -0.08
    if (look.glasses) {
      const z = eye - 0.012
      for (const y of [0.112, 0.138]) box(head, black, s * 0.032, y, z, 0.036, 0.004, 0.004)
      for (const x of [0.014, 0.05]) box(head, black, s * x, 0.125, z, 0.004, 0.03, 0.004)
      box(head, black, 0, 0.13, z, 0.028, 0.004, 0.004)
      beam(head, black, [s * 0.05, 0.132, z], [s * 0.078, 0.122, 0.012], 0.002)
    }

    const leg = group(body, [s * hipX, 0], 0, HIP)
    const shin = group(leg, [0, 0], 0, -THIGH)
    const k = limb * (look.skirt ? 0.95 : 1)
    form(
      leg,
      pants,
      widen(
        [
          [-0.47, 0.054, 0.058],
          [-0.44, 0.058, 0.064],
          [-0.36, 0.064, 0.072, 0.004],
          [-0.24, 0.072, 0.08, 0.002],
          [-0.1, 0.08, 0.087],
          [0, 0.084, 0.09],
          [0.05, 0.08, 0.085],
          [0.08, 0.05, 0.06],
        ],
        k,
      ),
    )
    form(
      shin,
      look.skirt ? 0x4a3c38 : pants,
      widen(
        [
          [-0.43, 0.052, 0.058],
          [-0.4, 0.054, 0.059],
          [-0.3, 0.053, 0.057],
          [-0.18, 0.058, 0.064, 0.008],
          [-0.06, 0.056, 0.062, 0.004],
          [0, 0.056, 0.062],
          [0.04, 0.05, 0.055],
        ],
        k * (look.skirt ? 0.85 : 1),
      ),
    )
    // The foot pivots at the ankle so it can stay flat on the ground.
    const foot = group(shin, [0, 0], 0, -ANKLE)
    form(foot, look.shoes, [
      [-0.074, 0.044, 0.124, -0.058],
      [-0.062, 0.048, 0.134, -0.062],
      [-0.03, 0.047, 0.128, -0.058],
      [0, 0.042, 0.098, -0.035],
      [0.03, 0.04, 0.06, -0.005],
    ])
    form(foot, look.shoes === black ? 0x2a2624 : black, [
      [-0.08, 0.045, 0.126, -0.058],
      [-0.062, 0.0485, 0.1355, -0.062],
    ])
    if (hero) {
      box(leg, 0x2c3747, 0, -0.05, 0.088, 0.1, 0.11, 0.01)
      box(leg, 0x86745a, 0, 0.0, 0.092, 0.095, 0.005, 0.007)
    }

    const arm = group(torso, [s * shoulderX, 0], 0, SHOULDER)
    const elbow = group(arm, [0, 0], 0, -UPPER)
    form(
      arm,
      jacket,
      widen(
        [
          [-0.33, 0.04, 0.041],
          [-0.3, 0.046, 0.048],
          [-0.22, 0.05, 0.052],
          [-0.12, 0.055, 0.056],
          [-0.03, 0.06, 0.061],
          [0.005, 0.053, 0.057],
          [0.028, 0.032, 0.042],
          [0.038, 0.01, 0.015],
        ],
        limb,
      ),
    )
    form(
      elbow,
      jacket,
      widen(
        [
          [-0.255, 0.03, 0.03],
          [-0.245, 0.036, 0.034],
          [-0.18, 0.04, 0.038],
          [-0.08, 0.047, 0.046],
          [-0.02, 0.046, 0.048],
          [0.03, 0.042, 0.044],
        ],
        limb,
      ),
    )
    if (hero)
      for (const z of [-0.022, 0.022]) {
        beam(arm, cream, [s * 0.03, 0.03, z], [s * 0.057, -0.03, z], 0.01)
        beam(arm, cream, [s * 0.058, -0.03, z], [s * 0.04, -0.3, z], 0.01)
        beam(elbow, cream, [s * 0.041, 0.02, z], [s * 0.029, -0.235, z], 0.01)
      }
    // Hand hangs palm-in: thin across x, a palm's width along z, fingers curled
    // slightly forward, thumb in front.
    const hand = limb * (female ? 0.94 : 1)
    form(
      elbow,
      look.skin,
      widen(
        [
          [-0.425, 0.006, 0.012, -0.01],
          [-0.408, 0.012, 0.029, -0.007],
          [-0.365, 0.015, 0.037, -0.003],
          [-0.325, 0.017, 0.039],
          [-0.27, 0.017, 0.036],
          [-0.235, 0.021, 0.026],
        ],
        hand,
      ),
      0,
      true,
    )
    form(
      elbow,
      look.skin,
      widen(
        [
          [-0.325, 0.006, 0.007, -0.042],
          [-0.3, 0.01, 0.011, -0.04],
          [-0.26, 0.011, 0.013, -0.031],
        ],
        hand,
      ),
      -s * 0.004,
      true,
    )
    if (look.bags) {
      for (const z of [-0.06, 0.06]) beam(elbow, cream, [0, -0.35, 0], [0, -0.49, z], 0.011)
      form(elbow, look.bags[s === 1 ? 0 : 1], [
        [-0.765, 0.104, 0.133],
        [-0.511, 0.092, 0.127],
        [-0.445, 0.032, 0.084],
      ])
    }
    return { leg, shin, foot, arm, elbow, s, shade }
  })
  root.scale.setScalar(look.height)
  return {
    root,
    look,
    // Frees what this body owns. Shared paints, boxes and rods stay.
    dispose() {
      root.removeFromParent()
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        if (o.geometry.type === 'BufferGeometry' || o.geometry.type === 'PlaneGeometry') o.geometry.dispose()
        if (o.material.userData.own) {
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
    },
    // `phase` is the gait cycle in radians (one stride per 2π, right foot
    // forward at π/2); `amount` scales it from standing (0) through walking
    // (about 0.5) to running (above 0.75).
    animate(
      t: number,
      phase = 0,
      amount = 0,
      riding = false,
      airborne = false,
      sitting = false,
      waving = false,
    ) {
      if (riding || sitting) {
        body.position.set(0, 0.004 * Math.sin(t * 2 + id) + (riding ? 0.187 : -0.33), 0)
        body.rotation.y = torso.rotation.y = torso.rotation.x = 0
        torso.position.set(0, 0, 0)
        head.rotation.set(0, Math.sin(t * 0.81 + id) * 0.073, 0)
        for (const { leg, shin, foot, arm, elbow, s, shade } of joints) {
          leg.rotation.set(sitting ? 1.35 : s * 0.187 + 0.082, 0, 0)
          leg.position.x = s * (riding ? 0.06 : hipX + 0.006)
          shin.rotation.x = sitting ? -1.35 : -0.12
          foot.rotation.x = sitting ? 0 : 0.04
          shade.visible = false
          arm.rotation.x = sitting ? 0.4 : 0.87
          arm.rotation.z = s * (riding ? 0.2 : 0.075)
          elbow.rotation.x = sitting ? 0.9 : 0.65
        }
        return
      }
      const run = T.MathUtils.clamp((amount - 0.75) / 0.35, 0, 1),
        // A jump holds one knee up, mid-stride.
        a = airborne ? 0.5 : amount * 0.6,
        cycle = airborne ? 1.2 : phase,
        still = 1 - Math.min(1, a * 4)
      // Hips turn with the leading leg, shoulders against it, and the body
      // rides over the planted foot.
      const lean = 0.03 + run * 0.13 + (look.old ? 0.08 : 0)
      const pelvis = a * 0.2 * Math.sin(cycle)
      body.rotation.y = pelvis
      torso.rotation.y = -a * 0.45 * Math.sin(cycle - 0.2)
      torso.rotation.x = -lean
      torso.position.set(
        0,
        0.95 * (1 - Math.cos(lean)) + 0.003 * Math.sin(t * 1.7 + id),
        0.95 * Math.sin(lean),
      )
      head.rotation.set(
        lean * 0.8,
        -(pelvis + torso.rotation.y) * 0.9 + Math.sin(t * 0.81 + id) * 0.073 * (0.4 + still * 0.6),
        0,
      )
      let reach = 0
      for (const { leg, shin, foot, arm, elbow, s, shade } of joints) {
        const turn = cycle + (s > 0 ? 0 : Math.PI)
        // Swing: the foot leaves the ground just before the leg passes behind
        // the hip, the knee folds, then straightens for the heel strike.
        const swing = airborne ? 0.4 + s * 0.3 : Math.max(0, Math.cos(turn + 0.35)) ** 1.5
        const hip = a * Math.sin(turn) + 0.04 + run * 0.12 + s * 0.03 * still
        // Runners land on a bent knee, under the body rather than out in front.
        const knee =
          0.06 + Math.min(1.9, a * 2.6 * (1 + 0.4 * run)) * swing + run * 0.55 * Math.max(0, Math.sin(turn))
        leg.rotation.set(hip, 0, s * 0.03)
        leg.position.x = s * (hipX + 0.006)
        shin.rotation.x = -knee
        foot.rotation.x = -(hip - knee) * (1 - swing)
        reach = Math.max(reach, THIGH * Math.cos(hip) + ANKLE * Math.cos(hip - knee) + SHIN - ANKLE)
        shade.visible = !airborne
        shade.position.x = s * (hipX + 0.03)
        shade.position.z = -(THIGH * Math.sin(hip) + ANKLE * Math.sin(hip - knee)) - 0.05
        // Arms trail the opposite leg slightly and bend more as they come forward.
        const sway = Math.sin(turn - 0.25)
        arm.rotation.x = -Math.min(a, 0.4) * (0.8 + 0.4 * run) * sway + lean + 0.03
        arm.rotation.z = s * (0.07 + 0.08 * run + 0.015 * Math.cos(t * 1.42))
        elbow.rotation.x = 0.2 + run * 1.2 + a * 0.6 * (1 - run) * Math.max(0, -sway)
        if (waving && s > 0) {
          arm.rotation.x = 2.7
          arm.rotation.z = 0.25 + 0.3 * Math.sin(t * 9)
          elbow.rotation.x = 0.35
        }
      }
      body.position.set(
        -Math.min(a, 0.4) * 0.05 * (1 - run * 0.7) * (female ? 1.3 : 1) * Math.cos(cycle),
        (airborne ? 0 : (reach - HIP) * (1 - run * 0.6)) +
          run * 0.025 * (1 - Math.cos(2 * cycle)) +
          0.004 * Math.sin(t * 2 + id),
        0,
      )
    },
  }
}

export function scooter(scene: T.Scene) {
  const g = group(scene)
  for (const z of [-0.584, 0.584]) {
    const shade = contact(g, 0.325, 0.42)
    shade.position.z = z
    shade.name = 'tyre-shadow'
    for (const [c, r, w] of [
      [black, 0.153, 0.112],
      [0x736e65, 0.103, 0.122],
      [orange, 0.081, 0.136],
      [black, 0.058, 0.144],
    ])
      rod(g, c, 0, 0.156, z, r, w).rotation.z = Math.PI / 2
    beam(g, black, [0, 0.151, z], [0, 0.13, z * 0.61], 0.04)
  }
  box(g, black, 0, 0.135, 0, 0.224, 0.097, 0.934)
  box(g, orange, 0, 0.145, 0, 0.23, 0.023, 0.924)
  beam(g, black, [0, 0.143, -0.58], [0, 1.389, -0.49], 0.039)
  beam(g, orange, [0, 0.321, -0.565], [0, 0.77, -0.535], 0.044)
  box(g, black, 0, 1.381, -0.49, 0.762, 0.046, 0.049)
  box(g, cream, 0, 1.31, -0.533, 0.083, 0.076, 0.019)
  for (const i of [-1, 1]) box(g, black, i * 0.309, 1.382, -0.49, 0.184, 0.058, 0.072)
  return g
}

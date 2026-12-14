import * as T from 'three'
import { beam, box, cream, group, orange, rod } from './art'
import { texture } from './environment'
import { land, local, lowerY, upperY, type Point } from './geo'

export const people = [
  {
    name: 'Pani Krysia',
    pos: local(-1.47, 9.7),
    floor: upperY,
    color: 0x954956,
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
    lines: [
      'Na bank zaparkowałam koło budki z frytkami. Tylko koło której, kurczę?',
      'Mąż woła z parkingu, żebym i jemu coś wzięła. No to wzięłam. Serwetki.',
    ],
  },
  {
    // Always in front of the shop at Lelewela 3a. Heroes III, black holes and
    // maps, whether anyone asked or not.
    name: 'Kamil',
    pos: [1264.2, -931.2] as Point,
    floor: land([1264.2, -931.2]),
    color: 0x5a6b3a,
    glasses: true,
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
  },
]
const black = 0x191b1a,
  denim = 0x36445a,
  skin = 0xbc815d
const fabric = texture(128, (c) => {
  c.fillStyle = '#eee'
  c.fillRect(0, 0, 128, 128)
  c.fillStyle = '#14120d22'
  for (let i = 0; i < 4200; i++) c.fillRect(Math.random() * 128, Math.random() * 128, 1, 1.5)
})
const paints = new Map<number, T.MeshStandardMaterial>()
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
function form(g: T.Group, c: number, rings: [number, number, number, number?][], x = 0) {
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
  if (!paints.has(c))
    paints.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.94, map: c === skin ? null : fabric }))
  const m = new T.Mesh(geo, paints.get(c)!)
  m.castShadow = m.receiveShadow = true
  g.add(m)
  return m
}

function clubPrint(body: T.Group) {
  const logo = texture(512, (c) => {
    c.fillStyle = '#f0e7ca'
    c.textAlign = 'center'
    c.font = 'italic 1000 201px "Barlow Condensed", sans-serif'
    c.fillText('STAR', 256, 247, 470)
    c.font = '800 54px Barlow, sans-serif'
    c.fillText('STARACHOWICE', 256, 327, 474)
    for (const y of [73, 360]) c.fillRect(41, y, 430, 10)
  })
  const geo = new T.PlaneGeometry(0.346, 0.308, 16, 1)
  const pos = geo.getAttribute('position')
  for (let j = 0; j < pos.count; j++) {
    const x = pos.getX(j)
    pos.setZ(j, 0.149 * Math.sqrt(1 - (x / 0.238) ** 2) + 0.01)
  }
  const patch = new T.Mesh(geo, new T.MeshStandardMaterial({ map: logo, alphaTest: 0.3 }))
  patch.position.y = 1.316
  body.add(patch)
}

export function character(scene: T.Scene, id = -1) {
  const hero = id < 0,
    granny = id === 0,
    specs = granny || (!hero && !!people[id].glasses)
  const jacket = hero ? 0x164b3c : people[id].color,
    hair = granny ? 0xb2a798 : 0x251d1a
  const root = group(scene),
    body = group(root)
  const torso = group(body, [0, 0], 0, 0)
  form(torso, jacket, [
    [0.864, 0.184, 0.139],
    [0.922, 0.212, 0.148],
    [0.952, 0.197, 0.134],
    [0.967, 0.212, 0.14],
    [1.03, 0.194, 0.137],
    [1.08, 0.201, 0.142],
    [1.1, 0.188, 0.139],
    [1.235, 0.214, 0.144],
    [1.355, 0.238, 0.148],
    [1.435, 0.239, 0.128],
    [1.486, 0.149, 0.103],
    [1.5, 0.085, 0.076],
  ])
  form(torso, hero ? 0x112f29 : jacket, [
    [0.858, 0.184, 0.14],
    [0.909, 0.201, 0.146],
  ])
  form(torso, skin, [
    [1.43, 0.087, 0.083],
    [1.612, 0.07, 0.075, -0.019],
  ])
  form(torso, jacket, [
    [1.466, 0.125, 0.099],
    [1.54, 0.109, 0.104],
  ])
  if (hero) {
    form(torso, cream, [
      [1.508, 0.117, 0.108],
      [1.517, 0.116, 0.107],
    ])
    clubPrint(torso)
    box(torso, 0xa69773, 0, 1.186, -0.144, 0.009, 0.548, 0.01)
  }
  const head = group(torso, [0, -0.024], 0, 1.548)
  form(head, skin, [
    [0, 0.045, 0.045, -0.056],
    [0.036, 0.081, 0.088, -0.026],
    [0.104, 0.107, 0.112, -0.003],
    [0.174, 0.101, 0.116],
    [0.239, 0.076, 0.101],
    [0.263, 0.038, 0.042],
  ])
  form(head, hair, [
    [0.058, 0.078, 0.056, 0.065],
    [0.132, 0.108, 0.093, 0.037],
    [0.189, 0.109, 0.122, 0.006],
    [0.244, 0.098, 0.106, 0.012],
    [0.275, 0.058, 0.06, 0.016],
    [0.282, 0.015, 0.018],
  ])
  form(head, skin, [
    [0.082, 0.023, 0.023, -0.118],
    [0.149, 0.012, 0.012, -0.106],
  ])
  box(head, 0x693f34, 0, 0.055, -0.115, 0.048, 0.006, 0.008)
  if (granny) {
    form(head, hair, [
      [0.143, 0.099, 0.127],
      [0.203, 0.131, 0.14],
      [0.282, 0.111, 0.105],
      [0.303, 0.039, 0.045],
    ])
    form(head, hair, [
      [0.21, 0.034, 0.057, 0.12],
      [0.266, 0.069, 0.068, 0.125],
      [0.325, 0.05, 0.05, 0.118],
    ])
    form(body, 0x4d454b, [
      [0.372, 0.236, 0.213],
      [0.69, 0.213, 0.176],
      [0.919, 0.18, 0.135],
    ])
  }
  const joints = [-1, 1].map((s) => {
    const shade = contact(root, 0.38, 0.57)
    form(
      head,
      skin,
      [
        [0.078, 0.011, 0.012],
        [0.112, 0.019, 0.027],
        [0.141, 0.009, 0.017],
      ],
      s * 0.106,
    )
    box(head, black, s * 0.042, 0.125, -0.107, specs ? 0.079 : 0.025, specs ? 0.049 : 0.01, 0.008)
    box(head, hair, s * 0.042, 0.147, -0.107, 0.049, 0.009, 0.008)
    const leg = group(body, [s * 0.103, 0], 0, 0.865)
    const shin = group(leg, [0, 0], 0, -0.406)
    const pants = hero ? denim : 0x322f31
    form(leg, pants, [
      [-0.462, 0.075, 0.081],
      [-0.4, 0.087, 0.098],
      [-0.338, 0.085, 0.098, -0.012],
      [-0.209, 0.099, 0.116],
      [-0.095, 0.109, 0.135, 0.009],
      [0.071, 0.101, 0.117, 0.006],
    ])
    form(shin, pants, [
      [-0.368, 0.093, 0.117],
      [-0.303, 0.086, 0.103],
      [-0.29, 0.097, 0.107],
      [-0.252, 0.087, 0.095],
      [-0.141, 0.084, 0.1, 0.014],
      [-0.066, 0.081, 0.087, 0.013],
      [-0.044, 0.089, 0.099],
      [0.039, 0.08, 0.093],
    ])
    form(shin, hero ? cream : black, [
      [-0.458, 0.086, 0.158, -0.056],
      [-0.426, 0.09, 0.16, -0.056],
      [-0.388, 0.084, 0.149, -0.055],
      [-0.33, 0.077, 0.09],
    ])
    form(shin, black, [
      [-0.426, 0.091, 0.161, -0.056],
      [-0.402, 0.088, 0.154, -0.056],
    ])
    if (hero) {
      box(leg, 0x2c3747, 0, -0.08, 0.14, 0.134, 0.135, 0.011)
      box(leg, 0x86745a, 0, -0.025, 0.148, 0.129, 0.005, 0.007)
    }
    const arm = group(torso, [s * 0.232, 0], 0, 1.421)
    const elbow = group(arm, [0, 0], 0, -0.318)
    form(arm, jacket, [
      [-0.358, 0.067, 0.067],
      [-0.31, 0.077, 0.076],
      [-0.24, 0.073, 0.084],
      [-0.147, 0.087, 0.089],
      [-0.032, 0.091, 0.103],
      [0.018, 0.078, 0.081],
      [0.052, 0.027, 0.039],
    ])
    form(elbow, jacket, [
      [-0.296, 0.052, 0.051],
      [-0.259, 0.057, 0.053],
      [-0.231, 0.069, 0.072],
      [-0.184, 0.061, 0.064],
      [-0.107, 0.074, 0.077],
      [-0.063, 0.069, 0.075],
      [-0.036, 0.082, 0.079],
      [0.021, 0.071, 0.069],
    ])
    if (hero)
      for (const k of [-1, 1]) {
        const z = k * 0.027
        beam(arm, cream, [s * 0.045, 0.023, z], [s * 0.088, -0.078, z], 0.011)
        beam(arm, cream, [s * 0.088, -0.078, z], [s * 0.068, -0.32, z], 0.011)
        beam(elbow, cream, [s * 0.069, 0, z], [s * 0.057, -0.253, z], 0.011)
      }
    form(elbow, skin, [
      [-0.421, 0.024, 0.038],
      [-0.374, 0.042, 0.056],
      [-0.328, 0.037, 0.056],
      [-0.283, 0.033, 0.041],
    ])
    if (granny) {
      for (const z of [-0.061, 0.061]) beam(elbow, cream, [0, -0.37, 0], [0, -0.512, z], 0.011)
      form(elbow, s === 1 ? 0x347380 : 0xc88942, [
        [-0.795, 0.104, 0.133],
        [-0.541, 0.092, 0.127],
        [-0.475, 0.032, 0.084],
      ])
    }
    return { leg, shin, arm, elbow, s, shade }
  })
  if (!hero) root.scale.setScalar(granny ? 0.91 : 0.975)
  return {
    root,
    animate(t: number, stride = 0, riding = false, airborne = false, sitting = false) {
      body.position.y =
        0.004 * Math.sin(t * 2 + id) + Math.abs(stride) * 0.035 + (riding ? 0.187 : sitting ? -0.27 : 0)
      torso.rotation.y = stride * 0.113
      head.rotation.y = -stride * 0.1 + Math.sin(t * 0.81 + id) * 0.073
      for (const { leg, shin, arm, elbow, s, shade } of joints) {
        const phase = s * stride
        leg.rotation.x = sitting ? 1.35 : riding ? s * 0.187 + 0.082 : phase * 0.64 + 0.055 + s * 0.071
        leg.position.x = s * (riding ? 0.047 : 0.113)
        leg.rotation.z = riding ? 0 : s * 0.04
        shade.visible = !riding && !airborne && !sitting
        shade.position.x = s * 0.142
        shade.position.z = -0.056 - leg.rotation.x * 0.7
        shin.rotation.x = sitting ? -1.35 : riding ? -0.12 : -0.072 - Math.max(0, -phase) * 0.53
        arm.rotation.x = sitting ? 0.4 : riding ? 0.87 : -phase * 0.52 - 0.104 + s * 0.046
        arm.rotation.z = s * (riding ? 0.21 : 0.123 + 0.031 * Math.cos(t * 1.42))
        elbow.rotation.x = sitting ? 0.9 : riding ? 0.65 : 0.234 + Math.abs(phase) * 0.31
      }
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

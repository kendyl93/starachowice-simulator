import * as T from 'three'
import { beam, box, group, mesh, oval, rod, sign, surface } from './art'
import { block, land, offset, type Building, type Point } from './geo'

// ul. Piotra Wysockiego, remodelled from Street View (Sept 2024). The blocks are
// stepped rows of 4-storey flats on a brown garage storey: cream plaster, a dark
// brown fascia under a low pitched roof, stacked balconies on white columns and
// stairwells reached by steel-railed steps. Each block is a list of rectangular
// `runs` (the OSM footprints are axis-aligned), so a new block is one more table entry.

type Face = 'e' | 'w' | 'n' | 's'
type Run = {
  // World metres. z0 is the northern edge (more negative z).
  x0: number
  x1: number
  z0: number
  z1: number
  // Faces dressed as street fronts (stairwells, balconies, garages). The other long faces get plain
  // windows, and the end walls where the next run steps back get a blank wall.
  fronts: Face[]
  // Paint of each stairwell bay along the long axis, north to south (or west to east).
  tones: number[]
  // Direction of the ridge; by default along the longer side.
  ridge?: 'x' | 'z'
  // Set false where the block site draws its own paving instead of the lawn and garage tracks.
  lawn?: boolean
  floors?: number
  base?: number
  baseTone?: number
  roof?: 'flat'
  roofTone?: number
  chimneys?: number
  endTone?: number
  win?: [number, number]
  skip?: Face[]
  doors?: { face: Face; at: number; tone?: number; bare?: boolean; open?: boolean }[]
  stacks?: { face: Face; at: number; board?: number }[]
  garages?: { face: Face; at: number[] }[]
  blank?: { face: Face; tone: number; wedge?: number }[]
  gaps?: { face: Face; from: number; to: number }[]
  towers?: { face: Face; at: number[]; tone: number; door?: boolean }[]
  ledge?: Face[]
}
type Turn = { at: Point; yaw: number }
type Block = { id: number; number: string; runs: Run[]; site?: (g: T.Group, y: number) => void; turn?: Turn }

const buff = 0xdbd0b2,
  ivory = 0xe6e0cc,
  sand = 0xd2c4a0,
  ash = 0xb7b2a6,
  frame = 0xeeebe0,
  plinth = 0x6a4034,
  garageDoor = 0x70432f,
  fascia = 0x48322a,
  tile = 0x6d3c33,
  concrete = 0xe6e2d6,
  rail = 0x5c3b2e,
  stone = 0xa9a59a,
  steel = 0x6b7074,
  lawn = 0x649038,
  brick = 0xa59e90,
  redPaver = 0xb4806a,
  mustard = 0xecdc8c,
  lime = 0xdbe3ae,
  green = 0xa9cc82,
  tan = 0xe9d3a2,
  cream = 0xf2ecc8,
  peach = 0xeedcba,
  grey = 0xc0bbad,
  clinker = 0xb0583e,
  white = 0xf6f2e6,
  umber = 0x4b3832,
  redTile = 0xa4523f,
  podium = 0x66493d,
  timber = 0x86593f,
  apricot = 0xf8bc72,
  yolk = 0xf8f0a8,
  lemon = 0xf2f6c0,
  butter = 0xf8f0c0,
  umberTan = 0xcf9060,
  brickRed = 0xc0644a,
  brickBrown = 0x9a7566,
  awning = 0x5b3a2c,
  curb = 0xe2a88c,
  railCream = 0xe9e2b6
const glass = [0x6a7f91, 0x8493a0, 0x93a0a8, 0x586b7b, 0x75858f]

const floors = 4,
  floorH = 2.65,
  plinthH = 2.5,
  proud = 0.12
// Inner edge of the OSM footway that runs along the west side of the street.
const footway = 1164.4

// North stretch, west side. Runs are read off the OSM footprints and Street View.
export const wysockiego: Block[] = [
  {
    id: 488408430,
    number: '1',
    runs: [
      {
        x0: 1122.3,
        x1: 1134.6,
        z0: -994.5,
        z1: -983.8,
        fronts: ['e'],
        tones: [ivory],
        ridge: 'z',
        lawn: false,
        floors: 7,
      },
      {
        x0: 1120.7,
        x1: 1139.4,
        z0: -983.8,
        z1: -970.5,
        fronts: ['e'],
        tones: [buff],
        lawn: false,
        floors: 7,
      },
    ],
    site(g, y) {
      // Private parking in front of number 1, with the big tree and the willow beside it.
      box(g, 0x8d887d, 1148.2, y + 0.03, -985.2, 26.4, 0.06, 18.4)
      const notice = group(g, [1145, -976.4], 0.1, y)
      for (const x of [-0.8, 0.8]) rod(notice, steel, x, 1.1, 0, 0.04, 2.2)
      box(notice, 0x1b45a0, 0, 1.9, 0, 2.0, 1.2, 0.06)
      sign(notice, 'TEREN PRYWATNY', '#1b45a0', '#f4f1e6', 1.8, 0.4, 2.2, 0.04)
      sign(notice, 'PARKING DLA MIESZKAŃCÓW', '#1b45a0', '#f4f1e6', 1.8, 0.22, 1.7, 0.04)
      bigTree(g, [1160, -989])
      willow(g, [1161, -997])
      noStopping(g, [1164.8, -999])
    },
  },
  {
    id: 233565405,
    number: '3',
    runs: [
      { x0: 1129.1, x1: 1141, z0: -1014.6, z1: -994.4, fronts: ['e'], tones: [buff] },
      { x0: 1135.8, x1: 1147.5, z0: -1054.4, z1: -1014.6, fronts: ['e'], tones: [ivory, buff, sand] },
      { x0: 1140.5, x1: 1152.3, z0: -1080.1, z1: -1054.4, fronts: ['e'], tones: [buff, ivory] },
      { x0: 1135.8, x1: 1147.2, z0: -1108.7, z1: -1080.1, fronts: ['e'], tones: [sand, buff] },
      { x0: 1131.1, x1: 1142.4, z0: -1137.4, z1: -1108.7, fronts: ['e'], tones: [ivory, buff] },
      { x0: 1126, x1: 1137.5, z0: -1165.6, z1: -1137.4, fronts: ['e'], tones: [buff, sand] },
    ],
    // Weeping willows and a big shade tree on the lawn, placed from Street View.
    site(g) {
      for (const p of [
        [1157, -1064],
        [1158.6, -1105],
        [1158.6, -1118],
      ] as Point[])
        willow(g, p)
      bigTree(g, [1159, -1052])
      for (const z of [-1050, -1112]) noStopping(g, [1164.8, z])
    },
  },
  {
    id: 233566205,
    number: '5',
    runs: [
      {
        x0: 1091.5,
        x1: 1103.5,
        z0: -1206.4,
        z1: -1196.2,
        fronts: [],
        tones: [mustard],
        floors: 6,
        baseTone: podium,
        roof: 'flat',
        endTone: white,
        win: [1.4, 1.25],
        stacks: [{ face: 'e', at: 6.8 }],
        garages: [{ face: 'e', at: [6.8] }],
      },
      {
        x0: 1091.4,
        x1: 1110.2,
        z0: -1196.2,
        z1: -1187.8,
        fronts: [],
        tones: [mustard],
        floors: 6,
        baseTone: podium,
        roof: 'flat',
        endTone: white,
        win: [1.4, 1.25],
        stacks: [{ face: 'e', at: 5.2 }],
      },
      {
        x0: 1089.6,
        x1: 1106.9,
        z0: -1187.8,
        z1: -1182.4,
        fronts: [],
        tones: [mustard],
        floors: 6,
        baseTone: podium,
        roof: 'flat',
        endTone: white,
        win: [1.4, 1.25],
        stacks: [{ face: 'e', at: 2.7 }],
      },
    ],
    site(g) {
      willow(g, [1114.5, -1204])
    },
  },
  {
    id: 242889769,
    number: '7',
    runs: [
      {
        x0: 1098.2,
        x1: 1108.1,
        z0: -1224.7,
        z1: -1213.5,
        fronts: [],
        tones: [cream],
        baseTone: podium,
        roofTone: umber,
        win: [1.4, 1.25],
        gaps: [{ face: 'e', from: 3.9, to: 7.8 }],
        garages: [{ face: 'e', at: [1.9, 9.6] }],
      },
      {
        x0: 1108.1,
        x1: 1111.9,
        z0: -1221.3,
        z1: -1217.4,
        fronts: [],
        tones: [tan],
        base: 0.9,
        baseTone: podium,
        roofTone: umber,
        ridge: 'x',
        chimneys: 0,
        skip: ['w'],
        doors: [{ face: 'e', at: 1.95, tone: tan }],
      },
    ],
  },
  {
    id: 488408447,
    number: '9',
    runs: [
      {
        x0: 1133.6,
        x1: 1137.1,
        z0: -1217.8,
        z1: -1212.1,
        fronts: [],
        tones: [tan],
        base: 0.9,
        baseTone: podium,
        roofTone: redTile,
        ridge: 'x',
        chimneys: 0,
        doors: [{ face: 'n', at: 1.75, tone: tan }],
      },
      {
        x0: 1130.1,
        x1: 1143,
        z0: -1212.1,
        z1: -1202.3,
        fronts: [],
        tones: [green],
        base: 2.3,
        baseTone: podium,
        roofTone: redTile,
        win: [1.4, 1.25],
        stacks: [
          { face: 's', at: 3.3 },
          { face: 's', at: 9.6 },
        ],
      },
    ],
  },
  {
    id: 488408448,
    number: '11',
    runs: [
      {
        x0: 1147.3,
        x1: 1151,
        z0: -1211.1,
        z1: -1207.2,
        fronts: [],
        tones: [tan],
        base: 0.9,
        baseTone: podium,
        roofTone: umber,
        ridge: 'x',
        chimneys: 0,
        doors: [{ face: 'n', at: 1.85, tone: tan }],
      },
      {
        x0: 1143.4,
        x1: 1155.9,
        z0: -1207.2,
        z1: -1197.3,
        fronts: [],
        tones: [lime],
        base: 2.3,
        baseTone: podium,
        roofTone: umber,
        win: [1.4, 1.25],
        stacks: [
          { face: 's', at: 3.2 },
          { face: 's', at: 9.2 },
        ],
        garages: [{ face: 'n', at: [2.9] }],
      },
    ],
    site(g) {
      rowan(g, [1150, -1191.5])
      rowan(g, [1154, -1190.5])
      willow(g, [1140, -1192])
    },
  },
  {
    id: 233565086,
    number: '13',
    runs: [
      {
        x0: 1160.3,
        x1: 1164,
        z0: -1206.3,
        z1: -1202.5,
        fronts: [],
        tones: [clinker],
        base: 0.9,
        baseTone: podium,
        roofTone: umber,
        ridge: 'x',
        chimneys: 0,
        doors: [{ face: 'n', at: 1.85, tone: clinker }],
      },
      {
        x0: 1156.6,
        x1: 1168.6,
        z0: -1202.5,
        z1: -1192.7,
        fronts: [],
        tones: [lime],
        base: 2.3,
        baseTone: podium,
        roofTone: umber,
        win: [1.4, 1.25],
        stacks: [
          { face: 's', at: 3 },
          { face: 's', at: 9 },
        ],
        garages: [{ face: 'n', at: [10.8] }],
      },
    ],
  },
  {
    id: 233565084,
    number: '15',
    turn: { at: [1174.3, -1186.7], yaw: -0.8345 },
    runs: [
      {
        x0: 2.5,
        x1: 6.2,
        z0: -13.8,
        z1: -10,
        fronts: [],
        tones: [clinker],
        base: 0.9,
        baseTone: podium,
        roofTone: umber,
        ridge: 'x',
        chimneys: 0,
        doors: [{ face: 'n', at: 1.85, tone: clinker }],
      },
      {
        x0: 0,
        x1: 12.9,
        z0: -10,
        z1: 0,
        fronts: [],
        tones: [clinker],
        base: 1.2,
        baseTone: podium,
        roofTone: umber,
        endTone: clinker,
        win: [1.5, 1.2],
      },
    ],
  },
  {
    id: 488408449,
    number: '17',
    runs: [
      {
        x0: 1195.3,
        x1: 1204.9,
        z0: -1177.5,
        z1: -1165,
        fronts: [],
        tones: [peach],
        base: 2.3,
        baseTone: podium,
        roofTone: 0x8a4636,
        win: [1.4, 1.25],
        gaps: [{ face: 'e', from: 3.7, to: 8 }],
        stacks: [
          { face: 'w', at: 3 },
          { face: 'w', at: 9.2 },
        ],
      },
      {
        x0: 1204.9,
        x1: 1208.8,
        z0: -1172.1,
        z1: -1168.5,
        fronts: [],
        tones: [tan],
        base: 0.9,
        baseTone: podium,
        roofTone: 0x8a4636,
        ridge: 'x',
        chimneys: 0,
        skip: ['w'],
        doors: [{ face: 'e', at: 1.8, tone: tan, open: true }],
      },
    ],
    site(g) {
      const road: Point[] = [
        [1204, -1188],
        [1196, -1196],
        [1184, -1204],
        [1179, -1207],
        [1177, -1208],
        [1147, -1223],
      ]
      fence(g, road, 7.6)
      for (const p of [
        [1200, -1204],
        [1190, -1211],
        [1176, -1217],
      ] as Point[])
        bigTree(g, p)
    },
  },
  {
    id: 233565082,
    number: '19',
    runs: [
      {
        x0: 1199,
        x1: 1211.2,
        z0: -1164.8,
        z1: -1154.6,
        fronts: [],
        tones: [grey],
        floors: 7,
        base: 0.6,
        baseTone: podium,
        roof: 'flat',
        endTone: grey,
        win: [1.4, 1.2],
        blank: [{ face: 'n', tone: 0xd2cdc0 }],
        stacks: [{ face: 'w', at: 5.1 }],
      },
      {
        x0: 1198.7,
        x1: 1217.9,
        z0: -1154.6,
        z1: -1146.2,
        fronts: [],
        tones: [grey],
        floors: 7,
        base: 0.6,
        baseTone: podium,
        roof: 'flat',
        endTone: grey,
        win: [1.4, 1.2],
        doors: [{ face: 'w', at: 4.2, tone: grey, bare: true }],
        stacks: [{ face: 'w', at: 4.2 }],
      },
      {
        x0: 1197,
        x1: 1218.2,
        z0: -1146.2,
        z1: -1139.4,
        fronts: [],
        tones: [grey],
        floors: 7,
        base: 0.6,
        baseTone: podium,
        roof: 'flat',
        endTone: grey,
        win: [1.4, 1.2],
        blank: [{ face: 'w', tone: 0xd9d5c8, wedge: 0xd6bf7a }],
        stacks: [{ face: 's', at: 2.2 }],
      },
    ],
    site(g) {
      thuja(g, [1203.5, -1131.3])
      thuja(g, [1206.3, -1131])
    },
  },
  {
    id: 234050686,
    number: '2',
    runs: [
      {
        x0: 972.4,
        x1: 978.3,
        z0: -1371.8,
        z1: -1369.1,
        fronts: [],
        tones: [yolk],
        floors: 5,
        baseTone: brickRed,
        roof: 'flat',
        roofTone: umber,
        endTone: yolk,
      },
      {
        x0: 967.2,
        x1: 978.3,
        z0: -1369.1,
        z1: -1353.5,
        fronts: [],
        tones: [yolk],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: yolk,
        win: [1.3, 1.15],
        ledge: ['e'],
        towers: [{ face: 'e', at: [7.8], tone: apricot }],
        garages: [{ face: 'e', at: [2.6, 13] }],
      },
      {
        x0: 973.6,
        x1: 984,
        z0: -1353.5,
        z1: -1327.3,
        fronts: [],
        tones: [yolk],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: yolk,
        win: [1.3, 1.15],
        ledge: ['e'],
        towers: [{ face: 'e', at: [6.1, 19.9], tone: apricot }],
        garages: [{ face: 'e', at: [2.2, 9.9, 16.2, 23.6] }],
      },
    ],
    site(g) {
      birch(g, [989.5, -1341.5])
    },
  },
  {
    id: 234050687,
    number: '4',
    turn: { at: [1004, -1294.5], yaw: 0.7924 },
    runs: [
      {
        x0: 3.8,
        x1: 15,
        z0: -29.9,
        z1: -16.7,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        garages: [{ face: 'e', at: [3.5, 9.5] }],
      },
      {
        x0: -1.9,
        x1: 9.4,
        z0: -16.7,
        z1: 2,
        fronts: [],
        tones: [yolk],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        towers: [{ face: 'e', at: [9.4], tone: lemon }],
        garages: [{ face: 'e', at: [5.4, 13.3] }],
      },
      {
        x0: 4.6,
        x1: 15,
        z0: 2,
        z1: 17.7,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        garages: [{ face: 'e', at: [3.5, 12] }],
      },
      {
        x0: 9,
        x1: 14.9,
        z0: 17.7,
        z1: 20.2,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roof: 'flat',
        roofTone: umber,
        endTone: apricot,
      },
    ],
    site(g) {
      thuja(g, [1005.2, -1313])
    },
  },
  {
    id: 234050683,
    number: '6',
    turn: { at: [1040, -1240], yaw: 0.7924 },
    runs: [
      {
        x0: 22.6,
        x1: 28.4,
        z0: -40.2,
        z1: -37.8,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roof: 'flat',
        roofTone: umber,
        endTone: apricot,
      },
      {
        x0: 16.9,
        x1: 28.3,
        z0: -37.8,
        z1: -22,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        garages: [{ face: 'e', at: [3, 12.6] }],
      },
      {
        x0: 16.8,
        x1: 22.9,
        z0: -22,
        z1: -19.2,
        fronts: [],
        tones: [lemon],
        floors: 5,
        baseTone: brickRed,
        roof: 'flat',
        roofTone: umber,
        endTone: lemon,
      },
      {
        x0: 11.5,
        x1: 22.9,
        z0: -19.2,
        z1: -3.4,
        fronts: [],
        tones: [lemon],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        towers: [{ face: 'e', at: [12], tone: yolk }],
        garages: [{ face: 'e', at: [4, 8] }],
      },
      {
        x0: 6,
        x1: 17.5,
        z0: -3.4,
        z1: 9.7,
        fronts: [],
        tones: [apricot],
        floors: 5,
        baseTone: brickRed,
        roofTone: umber,
        endTone: apricot,
        win: [1.3, 1.15],
        ledge: ['e'],
        garages: [{ face: 'e', at: [3.2, 9.8] }],
      },
    ],
    site(g) {
      spruce(g, [1057.3, -1269.2])
    },
  },
  {
    id: 237824842,
    number: '8',
    runs: [
      {
        x0: 1054.7,
        x1: 1061,
        z0: -1238.4,
        z1: -1235.1,
        fronts: [],
        tones: [butter],
        floors: 7,
        base: 0.9,
        baseTone: brickBrown,
        roof: 'flat',
        endTone: butter,
      },
      {
        x0: 1054.7,
        x1: 1068.1,
        z0: -1235.1,
        z1: -1211,
        fronts: [],
        tones: [butter],
        floors: 7,
        base: 0.9,
        baseTone: brickBrown,
        roof: 'flat',
        endTone: butter,
        win: [1.4, 1.2],
        towers: [{ face: 'e', at: [2.4], tone: umberTan, door: false }],
        stacks: [
          { face: 'e', at: 8 },
          { face: 'e', at: 13.5 },
          { face: 'e', at: 19 },
        ],
      },
      {
        x0: 1054.9,
        x1: 1075.3,
        z0: -1211,
        z1: -1200.1,
        fronts: [],
        tones: [butter],
        floors: 7,
        base: 0.9,
        baseTone: brickBrown,
        roof: 'flat',
        endTone: butter,
        win: [1.4, 1.2],
        stacks: [
          { face: 'e', at: 2.8 },
          { face: 'e', at: 8 },
        ],
      },
      {
        x0: 1052.8,
        x1: 1077.4,
        z0: -1200.1,
        z1: -1194.2,
        fronts: [],
        tones: [butter],
        floors: 7,
        base: 0.9,
        baseTone: brickBrown,
        roof: 'flat',
        endTone: butter,
        win: [1.4, 1.2],
        stacks: [{ face: 'e', at: 3 }],
      },
    ],
  },
]

function window(g: T.Object3D, x: number, y: number, w: number, h: number, i: number, z = 0) {
  box(g, frame, x, y, z + 0.05, w + 0.16, h + 0.16, 0.1)
  box(g, glass[i % 5], x, y, z + 0.1, w, h, 0.05)
  box(g, 0xcfcabc, x, y - h / 2 - 0.1, z + 0.12, w + 0.3, 0.06, 0.2)
}

// Local frame of a face: x along the wall, y up, z out of the wall.
function frameOf(g: T.Group, run: Run, face: Face, y: number) {
  const { x0, x1, z0, z1 } = run
  if (face === 'e') return { f: group(g, [x1, z1], Math.PI / 2, y), d: z1 - z0 }
  if (face === 'w') return { f: group(g, [x0, z0], -Math.PI / 2, y), d: z1 - z0 }
  if (face === 'n') return { f: group(g, [x1, z0], -Math.PI, y), d: x1 - x0 }
  return { f: group(g, [x0, z1], 0, y), d: x1 - x0 }
}

const bayCount = (d: number) => Math.max(1, Math.round(d / 13.5))

function balconyStack(f: T.Object3D, x: number, i: number, n = floors, base = plinthH, board = rail) {
  const w = 2.4,
    top = base + n * floorH
  for (let k = 0; k < n; k++) {
    const level = base + k * floorH
    box(f, concrete, x, level + 0.09, 0.75, w + 0.3, 0.18, 1.5)
    // Dark brown boards across the front and sides.
    box(f, board, x, level + 0.62, 1.46, w + 0.3, 0.9, 0.06)
    for (const s of [-1, 1]) box(f, board, x + s * (w / 2 + 0.12), level + 0.62, 0.78, 0.06, 0.9, 1.4)
    box(f, 0x2f3a40, x - 0.55, level + 1.25, 0.06, 0.95, 2.1, 0.06)
    box(f, 0x8a98a0, x - 0.55, level + 1.3, 0.1, 0.8, 1.9, 0.03)
    window(f, x + 0.62, level + 1.5, 0.85, 1.2, i + k)
  }
  for (const s of [-1, 1]) box(f, concrete, x + s * (w / 2 + 0.12), top / 2, 1.42, 0.28, top, 0.28)
}

// Two-leaf brown garage door in the plinth, under each balcony stack.
function garage(f: T.Object3D, x: number) {
  box(f, 0x2a1c18, x, 1.15, proud + 0.03, 2.5, 2.3, 0.06)
  for (const s of [-1, 1]) {
    box(f, garageDoor, x + s * 0.58, 1.1, proud + 0.08, 1.12, 2.1, 0.06)
    for (const h of [0.5, 1.1, 1.7]) box(f, 0x2b1b16, x + s * 0.58, h, proud + 0.12, 1.04, 0.05, 0.02)
  }
}

// Stairwell: lighter tower strip with slit windows, a raised door and a steel-railed flight of steps.
function stairwell(
  f: T.Group,
  cx: number,
  i: number,
  wx: (x: number, z: number) => Point,
  yaw: number,
  levels = floors,
) {
  const top = 1.32,
    roofline = plinthH + levels * floorH
  box(f, ivory, cx, plinthH + (roofline - plinthH) / 2, 0.08, 2.7, roofline - plinthH, 0.16)
  for (let k = 0; k < levels; k++) window(f, cx, plinthH + 1.7 + k * floorH, 0.85, 0.95, i + k, 0.16)
  box(f, ivory, cx, 2.3, 0.14, 2.6, 2.6, 0.12)
  box(f, stone, cx, top / 2, 0.75, 2.5, top, 1.3)
  box(f, 0x4a2c25, cx, top + 1.05, 0.26, 1.15, 2.1, 0.08)
  box(f, 0x7d8a8e, cx, top + 1.2, 0.31, 0.85, 1.6, 0.04)
  box(f, rail, cx, top + 2.45, 1.0, 3.0, 0.14, 2.0).rotation.x = -0.1
  for (let k = 0; k < 8; k++) {
    const h = (8 - k) * 0.165
    box(f, k % 2 ? 0xb6b2a8 : stone, cx, h / 2, 1.45 + k * 0.3, 2.3, h, 0.3)
  }
  for (const s of [-1, 1]) {
    const x = cx + s * 1.18
    beam(f, steel, [x, top + 0.95, 1.4], [x, top + 0.95, 0.15], 0.03)
    beam(f, steel, [x, top + 0.95, 1.4], [x, 0.95, 3.9], 0.03)
    beam(f, steel, [x, top + 0.45, 1.4], [x, 0.45, 3.9], 0.02)
  }
  block(wx(cx, 2.0), 2.6, 3.9, yaw)
}

// Round blue no-stopping sign on a pole, as at the lawn corners in Street View.
function noStopping(g: T.Group, p: Point) {
  const pole = group(g, p, Math.PI / 2, land(p))
  rod(pole, steel, 0, 1.2, 0, 0.04, 2.4)
  rod(pole, 0x2a5aa8, 0, 2.3, 0.05, 0.3, 0.04).rotation.x = Math.PI / 2
  box(pole, 0xc23a30, 0, 2.3, 0.09, 0.42, 0.06, 0.02).rotation.z = Math.PI / 4
  box(pole, 0xc23a30, 0, 2.3, 0.09, 0.42, 0.06, 0.02).rotation.z = -Math.PI / 4
}

function bench(g: T.Group, p: Point, yaw: number) {
  const seat = group(g, p, yaw, land(p))
  for (const s of [-1, 1]) box(seat, 0x2a2420, s * 0.7, 0.24, 0, 0.07, 0.48, 0.5)
  for (let k = 0; k < 4; k++) box(seat, 0x7a4a2f, 0, 0.48, 0.123 * k - 0.19, 1.7, 0.07, 0.1)
  for (let k = 0; k < 3; k++) box(seat, 0x7a4a2f, 0, 0.62 + k * 0.13, 0.2, 1.7, 0.1, 0.05)
  block(p, 1.7, 0.55, yaw)
}

function front(g: T.Group, run: Run, face: Face, y: number, n: number, seed: number) {
  const { f, d } = frameOf(g, run, face, y)
  const yaw = f.rotation.y
  const origin: Point = [f.position.x, f.position.z]
  const wx = (x: number, z: number) => offset(origin, yaw, x, -z)
  const W = d / n,
    half = W / 2,
    off = half - 2.0,
    levels = run.floors ?? floors,
    roofline = plinthH + levels * floorH
  for (let i = 0; i <= n; i++) rod(f, rail, i * W, roofline / 2, 0.22, 0.04, roofline)
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * W
    stairwell(f, cx, seed + i, wx, yaw, levels)
    for (const s of [-1, 1]) {
      const sx = cx + s * off
      balconyStack(f, sx, seed + i + s, levels)
      garage(f, sx)
      // Plain windows between the tower and the balcony stack.
      const lo = 2.2,
        hi = off - 2.3
      const count = hi >= lo ? Math.floor((hi - lo) / 1.9) + 1 : 0
      for (let j = 0; j < count; j++) {
        const x = cx + s * (count === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * j) / (count - 1))
        for (let k = 0; k < levels; k++)
          window(f, x, plinthH + 1.55 + k * floorH, 1.25, 1.3, seed + i + j + k)
      }
    }
    // A bench beside the path to every other stairwell.
    if ((i + seed) % 2 === 0) bench(g, wx(cx + 3.7, 5.4), yaw + Math.PI / 2)
  }
}

// A blank end wall (where the next run steps back) and/or plain windows between `from` and `to`.
function plain(
  g: T.Group,
  run: Run,
  face: Face,
  y: number,
  from: number,
  to: number,
  seed: number,
  wall: boolean,
  gaps: [number, number][] = [],
  steps: [number, number][] = [],
) {
  const { f } = frameOf(g, run, face, y)
  const n = run.floors ?? floors,
    base = run.base ?? plinthH,
    [ww, wh] = run.win ?? [0.9, 1.1]
  if (wall)
    box(f, run.endTone ?? ash, (from + to) / 2, base + (n * floorH) / 2, 0.06, to - from, n * floorH, 0.12)
  const count = Math.floor((to - from) / (run.win ? ww + 1.7 : 3.2))
  const near = ([a, c]: [number, number], x: number) => x > a - ww / 2 - 0.3 && x < c + ww / 2 + 0.3
  for (let j = 0; j < count; j++) {
    const x = from + ((to - from) * (j + 0.5)) / count
    if (gaps.some((r) => near(r, x))) continue
    for (let k = 0; k < n; k++) {
      if (k === 0 && steps.some((r) => near(r, x))) continue
      window(f, x, base + 1.55 + k * floorH, ww, wh, seed + j + k, wall ? 0.06 : 0)
    }
  }
}

function door(g: T.Group, run: Run, d: NonNullable<Run['doors']>[number], y: number, turn?: Turn) {
  const { f } = frameOf(g, run, d.face, y)
  const x = d.at,
    tone = d.tone ?? ivory,
    land = run.base && run.base < 1.5 ? run.base : 0.9
  box(f, stone, x, land / 2, 0.8, 2.6, land, 1.4)
  box(f, 0xb6b2a8, x, 0.3, 1.75, 2.4, 0.6, 0.5)
  box(f, stone, x, 0.15, 2.25, 2.4, 0.3, 0.5)
  box(f, 0x4a2c25, x, land + 1.05, 0.14, 1.7, 2.1, 0.08)
  box(f, 0x7d8a8e, x, land + 1.3, 0.19, 1.2, 1.4, 0.04)
  if (!d.bare) {
    for (let k = 1; k < (run.floors ?? floors); k++) window(f, x, land + 1.55 + k * floorH + 0.3, 0.9, 1.1, k)
    for (const s of [-1, 1]) {
      box(f, tone, x + s * 1.25, land + 1.5, 1.3, 0.45, 3, 0.45)
      beam(f, steel, [x + s * 1.1, land + 0.95, 1.4], [x + s * 1.1, 0.45, 2.5], 0.03)
    }
    box(f, fascia, x, land + 3.1, 0.8, 3.2, 0.22, 1.7)
  }
  const origin: Point = [f.position.x, f.position.z]
  const yaw = f.rotation.y
  const at = offset(origin, yaw, x, -1.4)
  if (!d.open) block(turn ? offset(turn.at, turn.yaw, at[0], -at[1]) : at, 2.6, 2.8, yaw + (turn?.yaw ?? 0))
}

function tower(f: T.Group, run: Run, tone: number, x: number, door: boolean, seed: number) {
  const base = run.base ?? plinthH,
    n = run.floors ?? floors,
    top = base + n * floorH
  box(f, tone, x, (base + top) / 2 + 0.2, 0.14, 3.6, top - base + 0.4, 0.28)
  box(f, fascia, x, top + 0.5, 0.3, 3.9, 0.3, 0.7)
  for (let k = door ? 1 : 0; k < n; k++) window(f, x, base + 1.55 + k * floorH, 1.4, 0.95, seed + k, 0.28)
  if (!door) return
  const h = 1.32
  box(f, white, x, h + 1.4, 0.34, 2.6, 2.8, 0.12)
  box(f, 0x3d2a23, x - 0.45, h + 1.05, 0.42, 1.0, 2.1, 0.06)
  box(f, 0x7d8a8e, x + 0.72, h + 1.6, 0.42, 0.85, 1.0, 0.05)
  box(f, awning, x, h + 2.95, 0.9, 3.2, 0.14, 1.3).rotation.x = -0.14
  box(f, white, x, h + 2.78, 0.85, 3, 0.1, 1.1)
  box(f, stone, x, h / 2, 1.0, 2.6, h, 1.4)
  for (let k = 0; k < 6; k++) {
    const hh = (6 - k) * 0.2
    box(f, k % 2 ? 0xb6b2a8 : stone, x, hh / 2, 1.85 + k * 0.3, 2.3, hh, 0.3)
  }
  for (const s of [-1, 1]) {
    const rx = x + s * 1.2
    beam(f, railCream, [rx, h + 0.95, 1.6], [rx, 1, 3.7], 0.03)
    beam(f, railCream, [rx, h + 0.45, 1.6], [rx, 0.5, 3.7], 0.02)
    box(f, curb, x + s * 1.55, 0.45, 2.7, 0.32, 0.9, 5.4)
  }
}

function birch(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0xd9d4c6, 0, 1.5, 0, 0.1, 3)
  oval(tree, 0x6f8f3e, 0, 4.4, 0, 1.4, 1.5, 1.4)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    oval(tree, i % 2 ? 0x7da046 : 0x6a8a3a, Math.cos(a) * 1.3, 3, Math.sin(a) * 1.3, 0.35, 1.3, 0.35)
  }
  block(p, 0.4)
}

function spruce(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x4f3f33, 0, 0.8, 0, 0.14, 1.6)
  for (const [y, r] of [
    [2.2, 1.3],
    [3.6, 1],
    [4.9, 0.7],
    [6, 0.4],
  ])
    oval(tree, 0x2c5846, 0, y, 0, r, 1.1, r)
  block(p, 0.5)
}

function blank(g: T.Group, run: Run, b: NonNullable<Run['blank']>[number], y: number) {
  const { f, d } = frameOf(g, run, b.face, y)
  const n = run.floors ?? floors,
    base = run.base ?? plinthH,
    h = n * floorH
  box(f, b.tone, d / 2, base + h / 2, 0.06, d, h, 0.12)
  if (b.wedge) {
    const shape = new T.Shape([
      new T.Vector2(0, base),
      new T.Vector2(d, base),
      new T.Vector2(0, base + h * 0.5),
    ])
    mesh(f, new T.ShapeGeometry(shape), b.wedge, 0, 0, 0.13)
  }
}

function flatRoof(g: T.Group, run: Run, y: number, top: number) {
  const { x0, x1, z0, z1 } = run
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  box(g, fascia, cx, y + top + 0.25, cz, x1 - x0 + 0.7, 0.5, z1 - z0 + 0.7)
  box(g, 0x77736b, cx, y + top + 0.56, cz, x1 - x0 + 0.2, 0.12, z1 - z0 + 0.2)
}

function gable(g: T.Group, run: Run, y: number, tone: number) {
  const { x0, x1, z0, z1 } = run
  const eaves = (run.base ?? plinthH) + (run.floors ?? floors) * floorH
  const alongZ = run.ridge ? run.ridge === 'z' : z1 - z0 >= x1 - x0
  const w = alongZ ? x1 - x0 : z1 - z0,
    len = alongZ ? z1 - z0 : x1 - x0
  const rise = w * 0.24
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  const slope = new T.Shape([
    new T.Vector2(-w / 2 - 0.5, 0),
    new T.Vector2(w / 2 + 0.5, 0),
    new T.Vector2(0, rise + 0.12),
  ])
  const geo = new T.ExtrudeGeometry(slope, { depth: len + 0.7, bevelEnabled: false }).translate(
    0,
    0,
    -(len + 0.7) / 2,
  )
  mesh(g, alongZ ? geo : geo.rotateY(Math.PI / 2), run.roofTone ?? tile, cx, y + eaves, cz)
  // Plaster gable triangles just proud of the roof ends.
  const cap = new T.Shape([new T.Vector2(-w / 2, 0), new T.Vector2(w / 2, 0), new T.Vector2(0, rise)])
  for (const s of [-1, 1]) {
    const end = new T.ExtrudeGeometry(cap, { depth: 0.08, bevelEnabled: false }).translate(
      0,
      0,
      s > 0 ? len / 2 + 0.4 : -len / 2 - 0.48,
    )
    mesh(g, alongZ ? end : end.rotateY(Math.PI / 2), tone, cx, y + eaves, cz)
  }
  // Deep dark fascia under the eaves along both long sides.
  for (const s of [-1, 1]) {
    if (alongZ) box(g, fascia, cx + s * (w / 2 + 0.3), y + eaves - 0.18, cz, 0.28, 0.9, len + 0.6)
    else box(g, fascia, cx, y + eaves - 0.18, cz + s * (w / 2 + 0.3), len + 0.6, 0.9, 0.28)
  }
  for (const t of [0.3, 0.7].slice(0, run.chimneys ?? 2)) {
    const [px, pz] = alongZ ? [cx + 0.8, cz - len / 2 + len * t] : [cx - len / 2 + len * t, cz + 0.8]
    box(g, 0xcdb98f, px, y + eaves + rise + 0.2, pz, 0.9, 1.7, 0.9)
    box(g, 0x34302c, px, y + eaves + rise + 1.1, pz, 1.1, 0.14, 1.1)
  }
}

function dress(g: T.Group, b: Block) {
  const y = land(b.turn?.at ?? [b.runs[0].x0, b.runs[0].z0])
  const root = b.turn ? group(g, b.turn.at, b.turn.yaw, 0) : g
  b.runs.forEach((run, ri) => {
    const { x0, x1, z0, z1 } = run
    const long = z1 - z0 >= x1 - x0
    const span = long ? z1 - z0 : x1 - x0
    const bays = bayCount(span)
    const seed = b.id + ri * 3
    const n = run.floors ?? floors,
      base = run.base ?? plinthH,
      top = base + n * floorH
    const spans = (face: Face) => ({
      gaps: [
        ...(run.stacks ?? []).filter((s) => s.face === face).map((s) => [s.at - 0.4, s.at + 0.4]),
        ...(run.gaps ?? []).filter((s) => s.face === face).map((s) => [s.from, s.to]),
        ...(run.towers ?? [])
          .filter((s) => s.face === face)
          .flatMap((s) => s.at.map((a) => [a - 1.9, a + 1.9])),
      ] as [number, number][],
      steps: (run.doors ?? []).filter((s) => s.face === face).map((s) => [s.at - 0.6, s.at + 0.6]) as [
        number,
        number,
      ][],
    })
    if (base > 0)
      box(
        root,
        run.baseTone ?? plinth,
        (x0 + x1) / 2,
        y + base / 2 - 0.09,
        (z0 + z1) / 2,
        x1 - x0 + 2 * proud,
        base + 0.18,
        z1 - z0 + 2 * proud,
      )
    for (let k = 0; k < bays; k++) {
      const tone = run.tones[k % run.tones.length]
      const a = (long ? z0 : x0) + (span * k) / bays,
        len = span / bays
      const mid = a + len / 2
      const hh = top - base
      if (long) box(root, tone, (x0 + x1) / 2, y + base + hh / 2, mid, x1 - x0, hh, len)
      else box(root, tone, mid, y + base + hh / 2, (z0 + z1) / 2, len, hh, z1 - z0)
    }
    if (run.roof === 'flat') flatRoof(root, run, y, top)
    else gable(root, run, y, run.tones[0])
    for (const face of ['e', 'w', 'n', 's'] as const) {
      const d = face === 'e' || face === 'w' ? z1 - z0 : x1 - x0
      const wall = run.blank?.find((w) => w.face === face)
      if (run.fronts.includes(face)) front(root, run, face, y, bayCount(d), seed)
      else if (wall) blank(root, run, wall, y)
      else if ((face === 'e' || face === 'w') && !run.skip?.includes(face)) {
        const { gaps, steps } = spans(face)
        plain(root, run, face, y, 0.8, d - 0.8, seed, false, gaps, steps)
      }
    }
    // End walls where the neighbouring run steps back.
    for (const [face, other] of [
      ['n', b.runs[ri - 1]],
      ['s', b.runs[ri + 1]],
    ] as const) {
      if (run.skip?.includes(face) || run.blank?.some((w) => w.face === face)) continue
      const free: [number, number][] = []
      if (!other) free.push([x0, x1])
      else {
        if (other.x0 > x0) free.push([x0, Math.min(other.x0, x1)])
        if (other.x1 < x1) free.push([Math.max(other.x1, x0), x1])
      }
      const { gaps, steps } = spans(face)
      for (const [a, c] of free) {
        if (c - a < 0.4) continue
        if (face === 'n') plain(root, run, face, y, x1 - c, x1 - a, seed, true, gaps, steps)
        else plain(root, run, face, y, a - x0, c - x0, seed, true, gaps, steps)
      }
    }
    run.stacks?.forEach((s, i) =>
      balconyStack(frameOf(root, run, s.face, y).f, s.at, seed + i, n, base, s.board ?? timber),
    )
    run.garages?.forEach(({ face, at }) => {
      const { f } = frameOf(root, run, face, y)
      for (const x of at) garage(f, x)
    })
    run.doors?.forEach((d) => door(root, run, d, y, b.turn))
    run.ledge?.forEach((face) => {
      const { f, d } = frameOf(root, run, face, y)
      box(f, fascia, d / 2, base + (n - 1) * floorH + 0.1, 0.3, d, 0.7, 0.6)
    })
    run.towers?.forEach((t, ti) => {
      const { f } = frameOf(root, run, t.face, y)
      t.at.forEach((x, i) => tower(f, run, t.tone, x, t.door !== false, seed + ti + i))
      if (ti === 0)
        run.garages
          ?.filter((s) => s.face === t.face)
          .forEach((s) => s.at.forEach((x) => box(f, redPaver, x, 0.03, 2.2, 3, 0.06, 4.4)))
    })
    // Lawn with brick tracks to each garage and a paved path from the steps to the footway.
    if (run.fronts.includes('e') && run.lawn !== false && x1 < footway) {
      const len = footway - x1
      box(g, lawn, x1 + len / 2, y + 0.03, (z0 + z1) / 2, len, 0.06, z1 - z0)
      const n = bayCount(z1 - z0),
        W = (z1 - z0) / n
      for (let i = 0; i < n; i++) {
        const cz = z1 - (i + 0.5) * W
        for (const s of [-1, 1]) {
          const lane = cz + s * (W / 2 - 2.0)
          for (const o of [-0.9, 0.9]) box(g, brick, x1 + len / 2, y + 0.05, lane + o, len, 0.04, 0.5)
          const shrub = group(g, [x1 + 2.4, cz + s * 2.7], 0, y)
          oval(shrub, 0x3a5e2c, 0, 0.8, 0, 1, 0.82, 1)
          oval(shrub, 0x4a6e34, 0.3, 1.2, 0.2, 0.7, 0.6, 0.7)
        }
        box(g, redPaver, x1 + 3.9 + (len - 3.9) / 2, y + 0.05, cz, len - 3.9, 0.04, 1.7)
        box(g, 0x9a968c, x1 + 3.9 + (len - 3.9) / 2, y + 0.07, cz, len - 3.9, 0.03, 0.5)
      }
    }
  })
  b.site?.(g, y)
}

function fence(g: T.Group, road: Point[], side: number) {
  for (let i = 1; i < road.length; i++) {
    const [ax, az] = road[i - 1],
      [bx, bz] = road[i]
    const len = Math.hypot(bx - ax, bz - az),
      ux = (bx - ax) / len,
      uz = (bz - az) / len
    const a: Point = [ax - uz * side, az + ux * side]
    const run = group(g, a, -Math.atan2(uz, ux), land(a))
    for (const h of [0.55, 1.2]) box(run, 0x3a2f2a, len / 2, h, 0, len, 0.07, 0.05)
    for (let x = 0; x <= len; x += 3) box(run, 0xd8d2bc, x, 0.8, 0, 0.32, 1.6, 0.32)
  }
}

function annex(g: T.Group, b: Building) {
  const xs = b.p.map((q) => q[0]),
    zs = b.p.map((q) => q[1])
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs)
  const y = land(b.p[0]),
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  box(g, 0xe0cfa4, cx, y + 1.6, cz, x1 - x0, 3.2, z1 - z0)
  box(g, fascia, cx, y + 3.35, cz, x1 - x0 + 0.5, 0.35, z1 - z0 + 0.5)
  for (const x of [x0 + 3, cx, x1 - 3]) {
    box(g, frame, x, y + 1.7, z1 + 0.03, 1.2, 1.3, 0.08)
    box(g, glass[1], x, y + 1.7, z1 + 0.08, 1, 1.1, 0.04)
  }
}

function thuja(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x54463a, 0, 0.6, 0, 0.12, 1.2)
  oval(tree, 0x2f5a2a, 0, 2.7, 0, 0.9, 2.3, 0.9)
  oval(tree, 0x2a5025, 0, 4.5, 0, 0.62, 1.5, 0.62)
  block(p, 0.5)
}

function rowan(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x5a4636, 0, 1.2, 0, 0.12, 2.4)
  oval(tree, 0x4c7a34, 0, 3.5, 0, 1.7, 1.4, 1.7)
  oval(tree, 0x5a8a3a, 0.8, 4.2, 0.3, 1.1, 0.9, 1.1)
  for (const [x, z] of [
    [1.2, 0.5],
    [-0.9, 1.1],
    [0.2, -1.4],
  ])
    oval(tree, 0xc4572c, x, 3.9, z, 0.45, 0.3, 0.45)
  block(p, 0.4)
}

function terrace(g: T.Group, b: Building) {
  const xs = b.p.map((q) => q[0]),
    zs = b.p.map((q) => q[1])
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs)
  const y = land(b.p[0]),
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  box(g, 0x6e4e41, cx, y + 1.5, cz, x1 - x0, 3, z1 - z0)
  box(g, 0x8a8478, cx, y + 3.04, cz, x1 - x0 + 0.2, 0.1, z1 - z0 + 0.2)
  for (const h of [3.55, 4.1]) {
    box(g, rail, x1 - 0.1, y + h, cz, 0.08, 0.1, z1 - z0)
    for (const z of [z0 + 0.1, z1 - 0.1]) box(g, rail, cx, y + h, z, x1 - x0 - 0.2, 0.1, 0.08)
  }
  for (let i = 0; i <= 6; i++) box(g, rail, x1 - 0.1, y + 3.6, z0 + ((z1 - z0) * i) / 6, 0.1, 1.1, 0.1)
  for (const z of [z0 + 0.1, z1 - 0.1]) box(g, rail, x1 - 0.1, y + 3.6, z, 0.1, 1.1, 0.1)
  box(g, frame, cx, y + 1.7, z1 + 0.03, 1.8, 0.7, 0.08)
  box(g, glass[2], cx, y + 1.7, z1 + 0.08, 1.6, 0.5, 0.04)
}

function willow(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x54463a, 0, 1.6, 0, 0.14, 3.2)
  oval(tree, 0x8da24e, 0, 4.9, 0, 2.5, 1.7, 2.5)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    oval(tree, i % 2 ? 0x7e9444 : 0x6f8a3d, Math.cos(a) * 2.35, 2.9, Math.sin(a) * 2.35, 0.5, 1.8, 0.5)
  }
  block(p, 0.4)
}

function bigTree(g: T.Group, p: Point) {
  const tree = group(g, p, 0, land(p))
  rod(tree, 0x4f4136, 0, 1.9, 0, 0.26, 3.8)
  for (const [x, y, z, r, c] of [
    [0, 6.2, 0, 3.4, 0x3f6430],
    [1.8, 5.2, 0.6, 2.4, 0x35582a],
    [-1.7, 5.4, -0.8, 2.5, 0x45692f],
    [0.2, 8.2, 0.2, 2.2, 0x3a5e2d],
  ] as const)
    oval(tree, c, x * 0.8, y * 0.8, z * 0.8, r * 0.8, r * 0.68, r * 0.8)
  block(p, 0.7)
}

// The substation across the road: a small yellow plastered cube with a brown door.
function substation(g: T.Group, b: Building) {
  const y = land(b.p[0])
  surface(g, b.p, 0xe3cf90, y, 3.1)
  surface(g, b.p, 0x4a4540, y + 3.1, 0.25)
  const xs = b.p.map((q) => q[0]),
    zs = b.p.map((q) => q[1])
  const door = group(g, [Math.min(...xs), (Math.min(...zs) + Math.max(...zs)) / 2], -Math.PI / 2, y)
  box(door, 0x5a3426, 0, 1.1, 0.1, 1.3, 2.2, 0.7)
}

// True when `p` is within `r` metres of a remodelled block's walls. The generic trees in
// environment.ts test this with their crown radius, since the remodelled walls stand a few metres
// off the OSM footprints that `solid()` knows about.
export function nearBlock(p: Point, r: number) {
  return wysockiego.some(({ runs, turn }) => {
    let [x, z] = p
    if (turn) {
      const dx = x - turn.at[0],
        dz = z - turn.at[1],
        c = Math.cos(turn.yaw),
        s = Math.sin(turn.yaw)
      x = c * dx - s * dz
      z = s * dx + c * dz
    }
    return runs.some((q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r)
  })
}

export function wysockiegoBuilding(g: T.Group, b: Building) {
  const spec = wysockiego.find((x) => x.id === b.id)
  if (spec) dress(g, spec)
  else if (b.id === 1575528721) substation(g, b)
  else if (b.id === 488408433) terrace(g, b)
  else if (b.id === 1196373974) annex(g, b)
  else return false
  return true
}

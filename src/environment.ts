import * as T from 'three'
import { NodeMaterial, PMREMGenerator, type Renderer } from 'three/webgpu'
import { WaterMesh } from 'three/addons/objects/WaterMesh.js'
import {
  Fn,
  dot,
  max,
  mix,
  normalize,
  pow,
  positionLocal,
  smoothstep,
  texture as textureNode,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { rand, pick } from './art'
import { inside, land, map, nearPath, solid, block, type Point } from './geo'
import { groundMaterial } from './surfaces'

export const sunlight = new T.Vector3(-0.38, 0.58, 0.89).normalize()
export function texture(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d')!)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

// Tiled noise at several scales supplies surface grain and soft cloud fields.
function noise(strength = 1) {
  const t = texture(256, (c) => {
    const pixels = c.createImageData(256, 256)
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = 127.5 + (rand() - 0.5) * 255 * strength
      pixels.data[i + 1] = 127.5 + (rand() - 0.5) * 255 * strength
      pixels.data[i + 2] = 255
      pixels.data[i + 3] = 255
    }
    c.putImageData(pixels, 0, 0)
  })
  t.colorSpace = T.NoColorSpace
  return t
}
// Ported from the old ShaderMaterial to TSL: WebGPURenderer cannot run raw GLSL.
// v is the sphere's local position; the sky tracks the camera, so normalizing
// it still gives the view direction.
// TSL's generic types don't track custom Fn graphs this deep (the stock
// addons hit the same wall and ship as untyped .js); `any` through the graph
// keeps this file's own exports strict while not fighting the node builder.
function sky(scene: T.Scene) {
  const grain: any = textureNode(noise())
  const sample = (uv: any) => grain.sample(uv.div(256)).r
  const sunUniform = uniform(sunlight.clone())
  const timeUniform = uniform(0)
  const material = new NodeMaterial()
  material.side = T.BackSide
  material.depthWrite = false
  // At the sky sphere's 1500-unit radius, scene fog's exp2 falloff is already ~0: without this,
  // the sky would render as almost pure fog colour, not its own gradient.
  material.fog = false
  material.colorNode = Fn(() => {
    const d: any = normalize(positionLocal)
    const h: any = max(0.01, d.y)
    let c: any = mix(vec3(1, 0.665, 0.352), vec3(0.056, 0.293, 0.56), smoothstep(-0.03, 0.455, pow(h, 0.75)))
    const uv: any = d.xz.mul(vec2(1.21, 2.65)).div(h.add(0.037)).add(timeUniform.mul(0.012))
    const f = sample(uv)
      .mul(0.46)
      .add(sample(uv.mul(2.4)).mul(0.25))
      .add(sample(uv.mul(5.8)).mul(0.17))
      .add(sample(uv.mul(13)).mul(0.08))
      .add(sample(uv.mul(27)).mul(0.04))
    const layer = smoothstep(0.42, 0.77, f).mul(smoothstep(0.016, 0.18, h))
    c = mix(c, vec3(0.995, 0.845, 0.704), layer.mul(0.84))
    const glow = max(dot(d, sunUniform), 0)
    c = c.add(
      vec3(1, 0.719, 0.35).mul(
        pow(glow, 8).mul(0.5).add(pow(glow, 100).mul(1.8)).add(pow(glow, 1600).mul(3)),
      ),
    )
    return c
  })() as any
  const mesh = new T.Mesh(new T.SphereGeometry(1500, 48, 24), material)
  scene.add(mesh)
  return { mesh, timeUniform }
}

// The WebGPU addon (TSL/NodeMaterial) replaces Water.js, whose onBeforeCompile
// hook does not run under WebGPURenderer. It has no fog or texture-size options,
// so the tint applies directly to its colorNode instead of patching GLSL.
function lake(scene: T.Scene) {
  const shape = new T.Shape(map.lake.map(([x, z]) => new T.Vector2(x, -z)))
  const water = new WaterMesh(new T.ShapeGeometry(shape), {
    waterNormals: noise(0.37),
    sunDirection: sunlight,
    sunColor: 0xffd595,
    waterColor: 0x275069,
    distortionScale: 2.2,
    size: 3.2,
  })
  const tinted: any = water.material.colorNode
  water.material.colorNode = tinted.mul(vec3(0.46, 0.59, 0.73)).add(vec3(0.015, 0.046, 0.059))
  water.rotation.x = -Math.PI / 2
  water.position.y = -0.24
  scene.add(water)
  return water
}

// The time of day is fixed (spec Q9), so one capture of the sky dome alone (not
// the whole scene: buildings would bake in a static reflection from wherever the
// capture point happens to be) covers ambient light and reflections for the
// session. Used once at load time, then disposed.
export function captureSky(renderer: Renderer): T.Texture {
  const scratch = new T.Scene()
  const { mesh } = sky(scratch)
  mesh.position.set(0, 0, 0)
  const pmrem = new PMREMGenerator(renderer)
  const target = pmrem.fromScene(scratch, 0, 1, 2000)
  pmrem.dispose()
  mesh.geometry.dispose()
  mesh.material.dispose()
  return target.texture
}

export function atmosphere(scene: T.Scene) {
  scene.fog = new T.FogExp2(0xe2c6a0, 0.00248)
  const { mesh, timeUniform } = sky(scene)
  lake(scene)
  return (t: number, camera: T.Camera) => {
    timeUniform.value = t
    mesh.position.copy(camera.position)
  }
}

export function grain(base: string, repeat: number, wood = false) {
  const t = texture(512, (c) => {
    c.fillStyle = base
    c.fillRect(0, 0, 512, 512)
    if (wood) {
      for (let i = 0; i < 16; i++) {
        const left = i * 32
        c.fillStyle = pick(['#66422630', '#fff1d02b', '#70493025', '#f5cc9738'])
        c.fillRect(left, 0, 32, 512)
        c.fillStyle = '#3c2a1ee8'
        c.fillRect(left, 0, 2, 512)
        c.fillStyle = '#ffefccbb'
        c.fillRect(left + 2, 0, 1, 512)
        const y = rand() * 500
        c.fillStyle = '#452a1fbe'
        c.fillRect(left, y, 32, 1)
        for (const x of [7, 26])
          for (const s of [-4, 4]) {
            c.fillRect(left + x, y + s, 2.6, 2.6)
          }
      }
    }
    for (let i = 0; i < 54000; i++) {
      c.fillStyle = rand() > 0.52 ? '#291a1033' : '#fff3db29'
      const r = rand() ** 5 * 3 + 0.65
      c.fillRect(512 * rand(), 512 * rand(), wood ? 0.66 : r, wood ? rand() * 33 : r)
    }
    for (let i = 0; i < 1750; i++) {
      c.fillStyle = rand() < 0.5 ? '#2416030a' : '#ffe9ba0e'
      const s = 4 + rand() * 24
      c.fillRect(rand() * 512, rand() * 512, wood ? s * 0.13 : s, s)
    }
  })
  t.repeat.set(repeat, repeat)
  return new T.MeshStandardMaterial({ map: t, roughness: 0.97 })
}

// The ground has a real hole for the reservoir. The sloping bank is a
// separate grid inland, so no terrain or town scenery cuts through water.
export function ground(g: T.Group) {
  const floor = new T.Shape(
    [
      [-2100, -1800],
      [2600, -1800],
      [2600, 2400],
      [-2100, 2400],
    ].map(([x, y]) => new T.Vector2(x, y)),
  )
  floor.holes.push(new T.Path(map.lake.map(([x, z]) => new T.Vector2(x, -z))))
  const grass = groundMaterial()
  const flat = new T.Mesh(new T.ShapeGeometry(floor).rotateX(-Math.PI / 2), grass)
  flat.receiveShadow = true
  g.add(flat)
  const bank = new T.PlaneGeometry(450, 224, 150, 112).rotateX(-Math.PI / 2)
  const pos = bank.getAttribute('position'),
    uv = bank.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - 95,
      z = pos.getZ(i) - 93
    const y = land([x, z])
    pos.setXYZ(i, x, y || -0.38, z)
    uv.setXY(i, x, -z)
  }
  bank.computeVertexNormals()
  const hill = new T.Mesh(bank, grass)
  hill.receiveShadow = true
  g.add(hill)
  // Continue at z=-205 without clipping the lake. Only the slope needs
  // subdivisions: the estate above Żytnia is a single high plateau.
  const inland = new T.PlaneGeometry(3600, 560, 450, 56).rotateX(-Math.PI / 2)
  const vertices = inland.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i) + 240,
      z = vertices.getZ(i) - 485
    vertices.setXYZ(i, x, land([x, z]), z)
    inland.getAttribute('uv').setXY(i, x, -z)
  }
  inland.computeVertexNormals()
  const slope = new T.Mesh(inland, grass)
  slope.receiveShadow = true
  g.add(slope)
  const plateau = new T.PlaneGeometry(3600, 1600).rotateX(-Math.PI / 2)
  const corners = plateau.getAttribute('position')
  for (let i = 0; i < corners.count; i++)
    plateau.getAttribute('uv').setXY(i, corners.getX(i) + 240, 1565 - corners.getZ(i))
  const town = new T.Mesh(plateau, grass)
  town.receiveShadow = true
  town.position.set(240, 24, -1565)
  g.add(town)
  const sand = grain('#d6bc91', 0.23)
  for (const p of [
    ...map.beach,
    [
      [48, 54],
      [97, 71],
      [103, 54],
      [53, 37],
    ] as Point[],
  ]) {
    const geo = new T.ShapeGeometry(new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z))))
    const patch = new T.Mesh(geo.rotateX(-Math.PI / 2), sand)
    patch.position.y = 0.011
    patch.receiveShadow = true
    g.add(patch)
  }
}

// Crossed alpha-cutout trees, like mid-2000s outdoor game scenery.
function foliage(fir: boolean) {
  const t = texture(512, (c) => {
    c.fillStyle = '#443727'
    c.beginPath()
    c.moveTo(245, 512)
    c.lineTo(258, 58)
    c.lineTo(266, 512)
    c.fill()
    function clump(x: number, y: number, r: number) {
      const colors = fir
        ? ['#202a20', '#2a3725', '#39452b', '#545b31', '#72723c']
        : ['#2d3219', '#434b21', '#63672c', '#888639', '#a7a046']
      for (let i = 0; i < 165; i++) {
        const a = rand() * Math.PI * 2,
          d = Math.sqrt(rand()),
          dx = d * Math.cos(a),
          dy = d * Math.sin(a)
        const light = Math.max(0, Math.min(4, Math.floor(1.8 - dy * 1.75 + dx * 0.65 + rand() * 1.7 - 0.8)))
        c.fillStyle = colors[light]
        const size = r * (0.03 + 0.12 * rand())
        c.fillRect(x + dx * r, y + dy * r * 0.8, size * 1.22, size)
      }
    }
    for (let j = 0; j < 54; j++) {
      const u = j / 54,
        dx = (j % 2 ? 1 : -1) * (fir ? 1 - u : Math.sin(u * Math.PI * 0.87 + 0.4)) * (120 + rand() * 67)
      const sy = 432 - u * 342
      c.strokeStyle = '#443727'
      c.lineWidth = 2 + (1 - u) * 5
      c.beginPath()
      c.moveTo(256, sy)
      c.quadraticCurveTo(256 + dx * 0.48, sy - 42, 256 + dx, sy - 53)
      c.stroke()
      for (let k = 0; k < 6; k++)
        clump(
          256 + dx * k * 0.18,
          sy - (fir ? 79 - (34 * k) / 5 : 38 + rand() * 60),
          fir ? 14 + (1 - u) * 30 : 31 + rand() * 23,
        )
    }
  })
  return new T.MeshBasicMaterial({ map: t, alphaTest: 0.41, side: T.DoubleSide })
}
export function woods(g: T.Group) {
  const forest: [Point, number, boolean][] = []
  const nearRoad = new Map<string, typeof map.roads>()
  for (const r of map.roads) {
    const xs = r.p.map((p) => p[0]),
      zs = r.p.map((p) => p[1])
    for (let i = Math.floor((Math.min(...xs) - 7) / 80); i <= (Math.max(...xs) + 7) / 80; i++)
      for (let j = Math.floor((Math.min(...zs) - 7) / 80); j <= (Math.max(...zs) + 7) / 80; j++) {
        const key = `${i}:${j}`
        if (!nearRoad.has(key)) nearRoad.set(key, [])
        nearRoad.get(key)!.push(r)
      }
  }
  function add(p: Point, h: number, fir: boolean) {
    if (inside(p, map.lake) || solid(p) || map.beach.some((a) => inside(p, a))) return
    if (
      nearRoad
        .get(`${Math.floor(p[0] / 80)}:${Math.floor(p[1] / 80)}`)
        ?.some((r) => nearPath(p, r.p, r.width / 2 + 1.1))
    )
      return
    if (map.parking.some((a) => inside(p, a)) || map.sports.some((s) => inside(p, s.p))) return
    forest.push([p, h, fir])
    block(p, 0.28)
  }
  for (const p of map.trees) add(p, 9 + rand() * 4, false)
  // The south side of Lelewela is open between the drives. Keep the
  // denser greenery behind the balconies and by the Dwernickiego steps.
  for (const p of [
    [1178, -941],
    [1199, -913],
    [1216, -911],
    [1235, -911],
    [1252, -912],
    [1262, -906],
    [1281, -915],
    [1306, -918],
    [1343, -904],
    [1384, -917],
    [1199, -969],
    [1207, -972],
    [1229, -962],
    [1255, -964],
    [1269, -966],
    [1288, -986],
    [1290, -981],
    [1340, -980],
    [1357, -976],
  ] as Point[])
    add(p, 5 + rand() * 5, false)
  for (let i = 0; i < 6300; i++) {
    const p: Point = [rand() * 2650 - 1030, rand() * 1320 - 1570]
    if (p[0] > 1172 && p[0] < 1380 && p[1] > -987 && p[1] < -902) continue
    if (p[0] < -280 || map.forest.some((a) => inside(p, a))) add(p, 11 + rand() * 11, rand() > 0.48)
    else add(p, 6 + rand() * 7, false)
  }
  for (let i = 0; i < 10600; i++) {
    const p: Point = [rand() * 1740 - 1050, rand() * 900 - 284]
    const dense = p[1] > 135 || p[0] < -320 || map.forest.some((a) => inside(p, a))
    if (p[0] > -290 && p[0] < 145 && p[1] > -84 && p[1] < 125) continue
    if (!dense && rand() > 0.43) continue
    add(p, 7 + rand() * (dense ? 18 : 7), dense && rand() < 0.53)
  }
  for (let i = 1; i < map.lake.length; i++) {
    const p = map.lake[i],
      q = map.lake[i - 1]
    if (p[0] > -310 && p[0] < 203 && p[1] < 130) continue
    const n = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.8
    for (let j = 0; j < n; j++) {
      const x = p[0] + ((q[0] - p[0]) * j) / n,
        z = p[1] + ((q[1] - p[1]) * j) / n
      add([x + rand() * 26 - 13, z + rand() * 26 - 13], 7 + rand() * 12, rand() < 0.45)
    }
  }
  for (const p of [
    [-143, -38],
    [-138, -41],
    [-128, -43],
    [-114, -36],
    [-77, -12],
    [-8, 5],
    [1, 10],
    [6, 12],
    [9, 16],
    [45, 32],
    [111, 32],
    [-250, -46],
    [-260, -59],
    [-280, -51],
  ] as Point[])
    add(p, 9 + rand() * 5, false)
  for (const x of [-146, -121, -88, -71, -21, 27, 54, 75, 100]) {
    for (let j = 0; j < 5; j++) add([x + rand() * 11, -50 + rand() * 18], 8 + rand() * 8, false)
  }
  for (const fir of [false, true]) {
    const trees = forest.filter((f) => f[2] === fir)
    const batch = new T.InstancedMesh(new T.PlaneGeometry(1, 1), foliage(fir), trees.length * 2)
    const t = new T.Object3D()
    trees.forEach(([[x, z], h], i) => {
      t.position.set(x, land([x, z]) + h * 0.49, z)
      t.scale.set(h * (fir ? 0.56 : 0.84), h, 1)
      t.rotation.y = rand() * Math.PI
      const color = new T.Color().setScalar(0.62 + rand() * 0.75)
      for (let j = 0; j < 2; j++) {
        t.rotation.y += Math.PI / 2
        t.updateMatrix()
        batch.setMatrixAt(i * 2 + j, t.matrix)
        batch.setColorAt(i * 2 + j, color)
      }
    })
    batch.castShadow = true
    g.add(batch)
  }
}

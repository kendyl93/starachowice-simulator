import * as T from 'three'
import { NodeMaterial } from 'three/webgpu'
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
  const grass = grain('#838248', 0.14)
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

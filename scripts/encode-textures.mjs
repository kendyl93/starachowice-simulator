import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { SETS } from './fetch-textures.mjs'

// KTX2: Basis UASTC for normals (quality matters, zstd shrinks it back down), ETC1S for
// everything else (already small, and BasisLZ alone beats UASTC+zstd on flatter colour data).
// Needs `toktx` (KTX-Software, https://github.com/KhronosGroup/KTX-Software/releases) on PATH
// or $TOKTX.
const TOKTX = process.env.TOKTX || 'toktx'
const RAW_DIR = path.resolve('.textures-raw')
const OUT_DIR = path.resolve('public/textures')
// High/Ultra share the 1k tier (see surfaces.ts's SIZE_FOR_PRESET) — no 2k tier today; add one
// back here and in SIZE_FOR_PRESET if a higher tier is ever worth the extra download/VRAM.
const SIZES = { 512: 512, '1k': 1024 }
const MAPS = {
  albedo: { oetf: 'srgb', mode: 'etc1s' },
  normal: { oetf: 'linear', mode: 'uastc' },
  roughness: { oetf: 'linear', mode: 'etc1s' },
}

for (const { slug } of SETS) {
  const dir = path.join(RAW_DIR, slug)
  if (!existsSync(dir)) throw Error(`no raw textures for ${slug} — run fetch-textures.mjs first`)
  await mkdir(path.join(OUT_DIR, slug), { recursive: true })
  for (const [sizeName, px] of Object.entries(SIZES))
    for (const [map, { oetf, mode }] of Object.entries(MAPS))
      encode(
        path.join(dir, `${map}.jpg`),
        path.join(OUT_DIR, slug, `${map}-${sizeName}.ktx2`),
        px,
        oetf,
        mode,
      )
}

function encode(input, output, px, oetf, mode) {
  const args = ['--t2', '--genmipmap', '--resize', `${px}x${px}`, '--assign_oetf', oetf, '--encode', mode]
  if (mode === 'etc1s') args.push('--clevel', '4', '--qlevel', '200')
  // normal_mode: store X+Y only (Z reconstructed in the shader) — halves a normal map's raw
  // size before zstd even runs. rdo_l trades a little quality for noticeably smaller output.
  if (mode === 'uastc')
    args.push('--uastc_quality', '3', '--normal_mode', '--uastc_rdo_l', '0.5', '--zcmp', '19')
  args.push(output, input)
  console.log(path.relative(process.cwd(), output))
  execFileSync(TOKTX, args, { stdio: 'inherit' })
}

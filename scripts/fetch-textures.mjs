import { mkdir, writeFile, rename, rm, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

// CC0 PBR sets for R3 (docs/v2-spec.md, Surfaces). All from ambientCG, all CC0 — see CREDITS.md.
// Re-run after `rm -rf .textures-raw` to refresh; encode-textures.mjs reads what this writes.
// Requires `unzip` on PATH.
export const SETS = [
  { slug: 'asphalt', assetId: 'Asphalt031' },
  { slug: 'asphalt-worn', assetId: 'Asphalt026C' },
  { slug: 'concrete', assetId: 'Concrete047A' },
  { slug: 'pavers', assetId: 'PavingStones128' },
  { slug: 'kerb', assetId: 'Concrete030' },
  { slug: 'grass', assetId: 'Grass005' },
  { slug: 'dirt', assetId: 'Ground109' },
  { slug: 'plaster-1', assetId: 'Plaster001' },
  { slug: 'plaster-2', assetId: 'Plaster002' },
  { slug: 'plaster-3', assetId: 'Plaster007' },
  { slug: 'roof-sheet', assetId: 'CorrugatedSteel009' },
  { slug: 'roof-tile', assetId: 'RoofingTiles013A' },
]
const RES = '1K'
const RAW_DIR = path.resolve('.textures-raw')
// ambientCG map suffix -> our local name. NormalGL (not NormalDX) matches three.js' +Y-up convention.
const MAPS = { Color: 'albedo', NormalGL: 'normal', Roughness: 'roughness' }

if (import.meta.url === `file://${process.argv[1]}`) {
  await mkdir(RAW_DIR, { recursive: true })
  for (const { slug, assetId } of SETS) await fetchSet(slug, assetId)
}

async function fetchSet(slug, assetId) {
  const dir = path.join(RAW_DIR, slug)
  if (existsSync(path.join(dir, 'albedo.jpg'))) {
    console.log(`skip ${slug} (already fetched)`)
    return
  }
  await mkdir(dir, { recursive: true })
  const url = `https://ambientcg.com/get?file=${assetId}_${RES}-JPG.zip`
  console.log(`fetching ${slug} <- ${assetId}`)
  const res = await fetch(url)
  if (!res.ok) throw Error(`${url}: ${res.status}`)
  const zipPath = path.join(dir, 'source.zip')
  await writeFile(zipPath, Buffer.from(await res.arrayBuffer()))
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', dir])
  for (const [from, to] of Object.entries(MAPS)) {
    const src = path.join(dir, `${assetId}_${RES}-JPG_${from}.jpg`)
    if (!existsSync(src)) throw Error(`${slug}: expected ${src} in the ${assetId} zip`)
    await rename(src, path.join(dir, `${to}.jpg`))
  }
  // Drop the zip, previews and the other formats ambientCG bundles (.usdc, .blend, .mtlx, .tres, .png).
  for (const name of await readdir(dir))
    if (!Object.values(MAPS).some((to) => name === `${to}.jpg`)) await rm(path.join(dir, name))
}

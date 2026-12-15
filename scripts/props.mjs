import { mkdir, writeFile, readFile, chmod, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { platform } from 'node:os'

// Downloads CC0 glTF street props from Poly Haven and packs each into two
// instance-ready .glb files (full detail + a simplified LOD1), with Meshopt
// geometry compression and KTX2/BasisU textures, via a native gltfpack build
// (the npm package ships a Node build with no BasisU support).
const run = promisify(execFile)
const CACHE = new URL('.cache/props/', import.meta.url)
const OUT = new URL('../public/models/props/', import.meta.url)
await mkdir(CACHE, { recursive: true })
await mkdir(OUT, { recursive: true })

// slug: the Poly Haven asset id. out: the folder name under public/models/props.
// simplify: the triangle-ratio target for the LOD1 pass.
const PROPS = [
  { slug: 'street_lamp_01', out: 'street-lamp', simplify: 0.35 },
  { slug: 'painted_wooden_bench', out: 'bench', simplify: 0.4 },
  { slug: 'metal_trash_can', out: 'bin', simplify: 0.45 },
]
// 1k: these are small, instanced, and usually seen from several metres away
// while driving or walking — 2k/4k textures only bloated the download for
// detail nobody sees.
const RESOLUTION = '1k'

async function fetchCached(url, dest) {
  if (existsSync(dest)) return
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  await writeFile(dest, Buffer.from(await res.arrayBuffer()))
}

async function downloadModel(slug) {
  const dir = new URL(`${slug}/`, CACHE)
  await mkdir(dir, { recursive: true })
  await mkdir(new URL('textures/', dir), { recursive: true })
  const files = await (await fetch(`https://api.polyhaven.com/files/${slug}`)).json()
  const pkg = files.gltf[RESOLUTION].gltf
  const gltfPath = new URL(`${slug}.gltf`, dir)
  await fetchCached(pkg.url, gltfPath)
  for (const [relPath, file] of Object.entries(pkg.include))
    await fetchCached(file.url, new URL(relPath, dir))
  return gltfPath
}

async function fetchCredit(slug) {
  const info = await (await fetch(`https://api.polyhaven.com/info/${slug}`)).json()
  return { name: info.name, authors: Object.keys(info.authors).join(', ') }
}

// gltfpack: the npm package's Node build has no BasisU (texture→KTX2) support,
// so pack with the matching native binary from the same meshoptimizer release
// (pinned, rather than resolved through the GitHub API, which rate-limits
// unauthenticated requests).
const GLTFPACK_RELEASE = 'v1.3'
async function gltfpackBinary() {
  const bin = new URL('gltfpack', CACHE)
  if (existsSync(bin)) return bin
  const zipName = {
    darwin: 'gltfpack-macos.zip',
    linux: 'gltfpack-ubuntu.zip',
    win32: 'gltfpack-windows.zip',
  }[platform()]
  if (!zipName) throw new Error(`No prebuilt gltfpack for platform ${platform()}`)
  const zipPath = new URL(zipName, CACHE)
  await fetchCached(
    `https://github.com/zeux/meshoptimizer/releases/download/${GLTFPACK_RELEASE}/${zipName}`,
    zipPath,
  )
  await run('unzip', ['-o', zipPath.pathname, '-d', CACHE.pathname])
  await chmod(bin, 0o755)
  return bin
}

async function pack(gltfpack, gltfPath, outDir, name, simplify) {
  await mkdir(outDir, { recursive: true })
  await run(gltfpack.pathname, [
    '-i',
    gltfPath.pathname,
    '-o',
    new URL(`${name}.glb`, outDir).pathname,
    '-cc', // highest-ratio Meshopt compression
    '-tc', // KTX2/BasisU textures
  ])
  await run(gltfpack.pathname, [
    '-i',
    gltfPath.pathname,
    '-o',
    new URL(`${name}_lod1.glb`, outDir).pathname,
    '-cc',
    '-tc',
    '-si',
    String(simplify),
  ])
}

const gltfpack = await gltfpackBinary()
const credits = []
for (const { slug, out, simplify } of PROPS) {
  console.log(`${slug} -> public/models/props/${out}/`)
  const gltfPath = await downloadModel(slug)
  const outDir = new URL(`${out}/`, OUT)
  await pack(gltfpack, gltfPath, outDir, 'model', simplify)
  credits.push({ ...(await fetchCredit(slug)), out, source: `https://polyhaven.com/a/${slug}` })
}
console.log(JSON.stringify(credits, null, 2))

import { readFile, writeFile } from 'node:fs/promises'

// ZEC bus lines from the OSM route relations, cut to the playable map. Only needed to refresh
// the bundled snapshot. Pass a saved map.json to skip the download.
const url = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=21.033,51.022,21.070,51.0405'
const { elements } = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await fetch(url, {
      headers: {
        'User-Agent': 'StarachowiceSimulator/0.1 (local map prototype)',
      },
    }).then((r) => {
      if (!r.ok) throw Error(`OSM: ${r.status}`)
      return r.json()
    })
const origin = [51.0274, 21.0475]
const round = (x) => Math.round(x * 10) / 10
// Game bounds in geo.ts, less a margin so buses vanish before the edge.
const inside = ([x, z]) => x > -940 && x < 1490 && z > -1385 && z < 515
const nodes = new Map(),
  ways = new Map()
for (const e of elements) {
  if (e.type === 'node')
    nodes.set(e.id, {
      p: [round((e.lon - origin[1]) * 70160), round((origin[0] - e.lat) * 111250)],
      name: e.tags?.name,
    })
  if (e.type === 'way') ways.set(e.id, e.nodes)
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
// Arc length of the projection of p onto the path, if within r of it on the right-hand kerb.
function along(path, p, r) {
  let best,
    s = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1],
      dx = path[i][0] - ax,
      dz = path[i][1] - az,
      l = Math.hypot(dx, dz)
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (l * l || 1)))
    const d = Math.hypot(p[0] - ax - t * dx, p[1] - az - t * dz),
      right = ((p[1] - az) * dx - (p[0] - ax) * dz) / (l || 1)
    if (d < r && right > 0.5 && (!best || d < best.d)) best = { d, s: s + t * l }
    s += l
  }
  return best?.s
}

const lines = []
for (const rel of elements) {
  if (rel.type !== 'relation' || rel.tags?.route !== 'bus') continue
  const ref = rel.tags.ref
  const to = rel.tags.to ?? rel.tags.name.split('=>').at(-1).trim()
  // Chain member ways end to end; a way missing from the snapshot starts a new piece.
  const chains = []
  let chain, last
  const members = rel.members.filter(
    (m) => m.type === 'way' && ['', 'forward', 'backward'].includes(m.role) && ways.has(m.ref),
  )
  members.forEach((m, i) => {
    let ids = ways.get(m.ref)
    if (chain && ids[0] === last) ids = ids.slice(1)
    else if (chain && ids.at(-1) === last) ids = ids.slice(0, -1).reverse()
    else {
      const next = ways.get(members[i + 1]?.ref) ?? []
      if (next.includes(ids[0]) && !next.includes(ids.at(-1))) ids = [...ids].reverse()
      chains.push((chain = []))
    }
    chain.push(...ids)
    last = chain.at(-1)
  })
  const stops = rel.members
    .filter((m) => m.type === 'node' && m.role.startsWith('platform') && nodes.get(m.ref)?.name)
    .map((m) => nodes.get(m.ref))
  for (const ids of chains) {
    // Keep the runs inside the map; drop doubled points.
    let piece = []
    const flush = () => {
      const length = piece.slice(1).reduce((sum, p, i) => sum + dist(piece[i], p), 0)
      if (length > 80) {
        const path = piece
        const at = stops
          .map((stop) => ({ s: along(path, stop.p, 15), name: stop.name }))
          .filter((stop) => stop.s !== undefined && stop.s > 15 && stop.s < length - 15)
          .map(({ s, name }) => ({ s: round(s), name }))
          .sort((a, b) => a.s - b.s)
        lines.push({ ref, to, path, stops: at })
      }
      piece = []
    }
    for (const id of ids) {
      const p = nodes.get(id)?.p
      if (!p || !inside(p)) flush()
      else if (!piece.length || dist(piece.at(-1), p) > 0.5) piece.push(p)
    }
    flush()
  }
}
console.log(lines.map((l) => `${l.ref} → ${l.to}: ${l.path.length} pts, ${l.stops.length} stops`).join('\n'))
await writeFile('src/lines.json', JSON.stringify(lines))

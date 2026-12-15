import protobuf from 'protobufjs'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

// A minimal .osm.pbf reader: just enough to stream nodes and ways with their
// tags out of a Geofabrik extract. Written against the official schema
// (osmpbf-schema/*.proto, vendored from openstreetmap/OSM-binary) instead of
// pulling in a third-party wrapper, since the only maintained option on npm
// (osm-read) drags in a protobufjs 6 with several known-critical CVEs for a
// one-shot build script.
const root = await protobuf.load([
  fileURLToPath(new URL('./osmpbf-schema/fileformat.proto', import.meta.url)),
  fileURLToPath(new URL('./osmpbf-schema/osmformat.proto', import.meta.url)),
])
const BlobHeader = root.lookupType('OSMPBF.BlobHeader')
const Blob = root.lookupType('OSMPBF.Blob')
const PrimitiveBlock = root.lookupType('OSMPBF.PrimitiveBlock')

/**
 * @param {Buffer} buf
 * @param {{onNode(id: bigint, lat: number, lon: number, tags: Record<string,string>): void,
 *          onWay(id: bigint, refs: bigint[], tags: Record<string,string>): void}} handlers
 */
export function readOsmPbf(buf, { onNode, onWay }) {
  let offset = 0
  while (offset < buf.length) {
    const headerLen = buf.readUInt32BE(offset)
    offset += 4
    const header = BlobHeader.decode(buf.subarray(offset, offset + headerLen))
    offset += headerLen
    const blobBuf = buf.subarray(offset, offset + header.datasize)
    offset += header.datasize
    if (header.type !== 'OSMData') continue // the first block is the OSMHeader; skip it
    const blob = Blob.decode(blobBuf)
    const data = blob.zlibData?.length ? inflateSync(blob.zlibData) : blob.raw
    const block = PrimitiveBlock.decode(data)
    const strings = block.stringtable.s.map((b) => Buffer.from(b).toString('utf8'))
    const granularity = block.granularity || 100
    const latOffset = Number(block.latOffset) || 0
    const lonOffset = Number(block.lonOffset) || 0
    const coord = (accum, fieldOffset) => (fieldOffset + granularity * Number(accum)) / 1e9
    for (const group of block.primitivegroup) {
      if (group.dense?.id?.length) {
        const d = group.dense
        let id = 0n,
          lat = 0n,
          lon = 0n,
          ki = 0
        for (let i = 0; i < d.id.length; i++) {
          id += BigInt(d.id[i])
          lat += BigInt(d.lat[i])
          lon += BigInt(d.lon[i])
          const tags = {}
          if (d.keysVals.length) {
            while (d.keysVals[ki] !== 0) {
              tags[strings[d.keysVals[ki]]] = strings[d.keysVals[ki + 1]]
              ki += 2
            }
            ki++
          }
          onNode(id, coord(lat, latOffset), coord(lon, lonOffset), tags)
        }
      }
      for (const w of group.ways ?? []) {
        const tags = {}
        for (let i = 0; i < w.keys.length; i++) tags[strings[w.keys[i]]] = strings[w.vals[i]]
        let ref = 0n
        const refs = []
        for (const delta of w.refs) {
          ref += BigInt(delta)
          refs.push(ref)
        }
        onWay(BigInt(w.id), refs, tags)
      }
    }
  }
}

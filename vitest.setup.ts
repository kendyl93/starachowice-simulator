import { readFileSync } from 'node:fs'

// The game fetches assets such as src/cars.glb by a root-relative URL. Node has no page to resolve
// that against, so tests give those URLs a stand-in origin and read the file from disk.
const origin = 'http://assets.test'
const NativeRequest = globalThis.Request
const nativeFetch = globalThis.fetch
globalThis.Request = class extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === 'string' && input.startsWith('/') ? origin + input : input, init)
  }
} as typeof Request
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input)
  if (url.startsWith(origin)) return new Response(readFileSync('.' + new URL(url).pathname))
  return nativeFetch(input, init)
}
// three's FileLoader reports download progress with ProgressEvent, which Node lacks.
globalThis.ProgressEvent ??= class extends Event {
  lengthComputable: boolean
  loaded: number
  total: number
  constructor(type: string, init: ProgressEventInit = {}) {
    super(type)
    this.lengthComputable = init.lengthComputable ?? false
    this.loaded = init.loaded ?? 0
    this.total = init.total ?? 0
  }
} as typeof ProgressEvent

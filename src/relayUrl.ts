// Where the relay (a Cloudflare Worker in relay/) lives: the WebSocket for the room, and the plain HTTP
// address of the same Worker for the board and the counter.
// `VITE_RELAY_URL=ws://localhost:8787/v1` points a dev build at `npm run dev` in relay/.
export const RELAY = import.meta.env.VITE_RELAY_URL || 'wss://lubianka-relay.lubianka-relay.workers.dev/v1'
export const RELAY_HTTP = RELAY.replace(/^ws/, 'http').replace(/\/v\d+\/?$/, '')

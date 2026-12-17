# Relay

One Cloudflare Worker (`lubianka-relay`) with two Durable Objects, both on SQLite storage and the free plan.

- **`Room`**: the multiplayer room over WebSocket (`/v1`, `/v2`). Frames are described at the top of `src/index.ts`.
- **`Board`**: the Kurs dnia leaderboard and the anonymous counter, as plain HTTP on the same Worker. The logic is in `src/board.ts`, the shared rules (route table, path checks) in `../src/kurs.ts`.

Every request needs an allowed `Origin` (`allowed` in `src/index.ts`: the live site, localhost, `null`, or none at all). That is a speed bump, not security.

## Run it locally

```sh
cd relay
npm install
printf 'ADMIN_TOKEN=%s\n' "$(openssl rand -hex 16)" > .dev.vars   # local secret, git-ignored
npm run dev                                                       # http://localhost:8787
```

Point a dev build of the game at it with `VITE_RELAY_URL=ws://localhost:8787/v1 npm run dev` (in the repo root). A plain `npm run dev` never pings the live counter.

Tests (no Worker needed, they run the same SQL in Node's SQLite): `npm test` in the repo root.

## Deploy (the owner does this with their own Cloudflare login)

```sh
cd relay
npx wrangler login
npx wrangler secret put ADMIN_TOKEN     # paste a long random string, e.g. the output of: openssl rand -hex 24
npm run deploy                          # also applies migration v2, which creates the Board
```

`ADMIN_TOKEN` is a Worker secret: it lives in Cloudflare, never in the repo. Without it the owner commands below answer 401 to everyone.

## Endpoints

| Call | What it does |
| --- | --- |
| `POST /board/submit` `{ player, name, car, route, ms, path }` | A finished run. One row per player id per day, best time wins. |
| `GET /board?player=<id>` | Today's top 10, the caller's own row, `entries`, yesterday's winner. |
| `GET /board/run/<run id>` | One stored run with its path (for ghosts). Kept 7 days. |
| `POST /count/new`, `/count/return`, `/count/visit` | Anonymous counter pings. |
| `POST /count/session?s=<seconds>[&was=<seconds>]` | A session length; `was` corrects an earlier report of the same session. |

A run is checked for: today's route (Warsaw date, a 10-minute grace after midnight for yesterday's), a path that starts at Wysockiego and ends in the destination zone, speed between samples under the claimed car's top speed, and a duration equal to the claimed time. A path over 8 KB (about 5 minutes of driving) is refused, and one player id may submit once per 5 seconds and 30 times an hour. Rows and paths older than 7 days are deleted on the first write of each day.

The path is base64 of 5 bytes a sample (4 samples a second); the format is documented in `../src/kurs.ts`, which has `encodePath` and `decodePath`.

## Owner commands

Set the token in your shell first (from the secret you chose, never in a file in the repo):

```sh
RELAY=https://lubianka-relay.lubianka-relay.workers.dev
TOKEN=...   # the ADMIN_TOKEN you set with wrangler secret put
```

**Delete a board row** (a rude name, a cheat). The row id is the `id` next to the name in `GET $RELAY/board`:

```sh
curl -s $RELAY/board | python3 -m json.tool            # find the row's id
curl -s -X DELETE -H "Authorization: Bearer $TOKEN" $RELAY/admin/row/<id>
```

The player can post a new row for the day.

**Read the counter totals** (the 1b gate: players 300+, return rate 15%+, median session 300 s):

```sh
curl -s -H "Authorization: Bearer $TOKEN" $RELAY/admin/counts | python3 -m json.tool
```

`players` is the sum of `new`, `returnRate` is `returned / players`, `medianSeconds` is the median session over the 10-second histogram, and `days` repeats each of these per Warsaw day.

## What the counter stores

Sums per Warsaw day (`new`, `return`, `visit`) and a histogram of session lengths in 10-second buckets. No id, IP address or user agent is stored or sent: the game keeps three flags in `localStorage` (first day seen, return reported, last day seen) and the Worker never sees them.

## Free-plan limits

10 ms CPU per request, 100,000 requests and 100,000 SQLite row writes a day (the multiplayer messages count against the same request limit). A submit writes about 3 rows and a counter ping 1. If a spike passes the limits, the paid plan is about $5 a month.

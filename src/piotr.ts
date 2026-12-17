// Piotr: the way into Kurs dnia. He sits on a bench in front of the building next to Kamil's shop on
// Lelewela, and talking to him is the only way to start a run. The bench is one of the `bench` points
// of Lelewela's stairs (src/lelewela.ts); the game places him on the real seat once the street is built.
import { distance, offset, type Point } from './geo'

// OSM bench centre of the stair in front of Lelewela 3a's body, east of Kamil's shop front (about 9 m
// from him). The owner's map pin for the spot sits right above it. The bench west of the shop is
// [1255.9, -934]: swapping them is this one line.
export const BENCH: Point = [1268.4, -939.7]
// A bench seats two, 0.42 m either side of its centre; Piotr takes this side and a walker may take the other.
const SIDE = -1,
  HALF = 0.42,
  REACH = 4 // how far a seat may be from the OSM point and still be that bench

export const piotr = {
  // Where he sits and which way he faces; both are set by `sit` when the street is built.
  at: [...BENCH] as Point,
  yaw: 0,
  // Where to stand to talk to him, for the map's quick travel: a step in front of the bench.
  front: (): Point => offset(piotr.at, piotr.yaw, 0, 1.8),
  near: (p: Point) => distance(p, piotr.at) < 3.25,
}

// The seat nearest the bench point, and his place on it. Returns false when no seat is near
// (he then stays at the OSM point, standing, which is still talkable).
export function sit(seats: readonly { p: Point; yaw: number }[]) {
  let best: { p: Point; yaw: number } | undefined,
    d = REACH
  for (const s of seats) {
    const e = distance(s.p, BENCH)
    if (e < d) [best, d] = [s, e]
  }
  if (!best) return false
  piotr.at = offset(best.p, best.yaw, SIDE * HALF, 0)
  piotr.yaw = best.yaw
  return true
}
// A walker may sit on the other half of Piotr's bench, never on his.
export const taken = (slot: Point) => distance(slot, piotr.at) < 0.3

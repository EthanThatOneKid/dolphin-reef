import { CITY, CLASSIC_LAND, floorAt, noise, seeded, shapeLand, type Island } from '@/ground'

/** CLASSIC is the seed of the first reef, the one drawn by hand. Every other seed makes its own. */
export const CLASSIC = 2007

type Bubble = readonly [x: number, y: number, z: number, radius: number, kind: number]
const BUBBLES: readonly Bubble[] = [
  // The first hangs in view of the start.
  [-20, -8, 26, 6.5, 0], [30, -11, -30, 6, 2], [-62, -11, -18, 8, 1], [8, -10, 112, 8, 2], [-30, -10, -105, 7, 0],
  [150, -11, -30, 9, 1],
]
const FULL = Math.PI * 2

/** How this seed moves the places that were chosen by hand, or undefined to leave them. */
let move: { turn: number; mirror: number; east: number; south: number } | undefined
/** The giant bubbles, already in their places. */
export let bubbles: readonly Bubble[] = BUBBLES

/** layOut decides where everything big goes in the world of a seed. Call it before making anything. */
export function layOut(seed: number): void {
  move = undefined
  bubbles = BUBBLES
  shapeLand(CLASSIC_LAND)
  if (seed === CLASSIC) return
  // Its own dice, so that a change here doesn't shuffle the corals too.
  const random = seeded(seed ^ 0x5ea5)
  const between = (from: number, to: number) => from + random() * (to - from)
  // Nearly every try is good. The limit is there so that no seed can ever hang the game.
  let tries = 0
  do {
    const land = { east: between(0, 900), south: between(0, 900) }
    shapeLand({ ...land, islands: [], city: [9999, 9999] })
    // One island in each quarter, more or less. The city lies nearer in, between two of them.
    const first = random() * FULL
    const islands = [0, 1, 2, 3].map((i): Island => {
      const [angle, away] = [first + i * FULL / 4 + between(-0.3, 0.3), between(128, 146)]
      const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away]
      // As much as it takes to stand this far out of the water here.
      return [x, z, between(9, 17) - floorAt(x, z), between(24, 32)]
    })
    const [angle, away] = [first + FULL * (0.625 + Math.floor(random() * 2) * 0.25), between(76, 88)]
    shapeLand({ ...land, islands, city: [Math.cos(angle) * away, Math.sin(angle) * away] })
  } while (++tries < 200 && ![-38, -30, -20, -10, 0, 12, 24, 32].every((z) => floorAt(0, z) < -11 && floorAt(0, z) > -21))
  move = {
    // The kelp to one side of the start stays out of the way of the first swim.
    turn: between(-0.7, 0.7), mirror: random() < 0.5 ? 1 : -1, east: between(0, 900), south: between(0, 900),
  }
  bubbles = []
  for (const bubble of BUBBLES) bubbles = [...bubbles, placed(bubble, bubble[3])]
}

/**
 * place moves a spot that was chosen by hand to where it belongs in this world: at least "deep" under water, with
 * "room" around it, away from the city and the giant bubbles. Neighbours stay neighbours, so animals keep their
 * kelp and their company. The same spot always moves to the same place.
 */
export function place(x: number, z: number, deep = 6, room = 3): [x: number, z: number] {
  if (!move) return [x, z]
  const { turn, mirror, east, south } = move
  const [dx, dz] = [x * mirror, z - 6]
  const away = Math.hypot(dx, dz)
  // Turn everything round the first garden, and pull what is further out this way and that.
  const pull = Math.min(24, Math.max(0, (away - 45) * 0.5)) * 2
  const px = dx * Math.cos(turn) - dz * Math.sin(turn) + (noise(x * 0.012 + east, z * 0.012) - 0.5) * pull
  const pz = dx * Math.sin(turn) + dz * Math.cos(turn) + (noise(x * 0.012, z * 0.012 + south) - 0.5) * pull + 6
  let [best, least] = [[px, pz] as [number, number], Infinity]
  for (let i = 0; i < 1200; i++) {
    const [angle, out] = [i * 2.4, Math.sqrt(i) * 1.3]
    const spot: [number, number] = [px + Math.cos(angle) * out, pz + Math.sin(angle) * out]
    const wrong = faults(...spot, deep, room)
    if (wrong < least) [best, least] = [spot, wrong]
    if (!wrong) break
  }
  return best
}

/** faults is 0 for a good place, and more the worse it is. */
function faults(x: number, z: number, deep: number, room: number) {
  let sum = Math.max(0, Math.hypot(x, z) - 165) + Math.max(0, 20 + room - Math.hypot(x - CITY.x, z - CITY.z))
  for (const [bx, , bz, radius] of bubbles) sum += Math.max(0, radius + room - Math.hypot(x - bx, z - bz))
  for (const [ox, oz] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) {
    sum += Math.max(0, floorAt(x + ox, z + oz) + deep)
  }
  return sum
}

/** placed is place for a spot in open water, written as x, y, z and anything else. It never ends up in the sand. */
export function placed<Spot extends readonly [number, number, number, ...unknown[]]>(spot: Spot, room = 3): Spot {
  if (!move) return spot
  const [x, y, z, ...rest] = spot
  const [px, pz] = place(x, z, room * 0.5 + 1.5 - y, room)
  return [px, Math.max(y, Math.min(-3, floorAt(px, pz) + room * 0.5 + 1)), pz, ...rest] as unknown as Spot
}

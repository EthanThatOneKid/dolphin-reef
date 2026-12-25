import { Vector3, type Scene } from 'three'
import { floorAt } from '@/ground'
import { place, placed } from '@/layout'
import { Cruiser, clearOf, ease, headingTo, loopOf, orbit, type Gait, type Patrol } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { blacktipShape, SHARK_MOTION, tigerShape } from '@/life/shark-shapes'

const TIGER: Gait = { turn: 0.55, nimble: 1.1, climb: 0.35, quick: 0.55, bank: 0.7, girth: 1.8, clear: 2.4 }
const BLACKTIP: Gait = { turn: 2.6, nimble: 4.5, climb: 0.5, quick: 3, bank: 0.25, girth: 0.8, clear: 1.3 }
/** How far off a tiger shark keeps while it has a look at the dolphin. */
const RESPECT = 13

type Tiger = {
  body: Cruiser; journey: Patrol; phase: number; effort: number; clock: number
  mode: 'patrol' | 'look' | 'leave'
  /** Seconds left of looking or leaving, and until it is curious again. */
  left: number; bored: number
  /** Which way round it goes, how far round it has been, and where it was last time. */
  way: number; round: number; bearing: number
}
type Blacktip = {
  body: Cruiser; home: Vector3; goal: Vector3; phase: number; effort: number
  /** Seconds left of dashing off, and until it picks a new place to go. */
  fright: number; next: number; pace: number
}

/** Homes of the blacktips: x, z, how far they roam, how many live there. First the garden, then three shores. */
const SHALLOWS = [[4, 6, 13, 3], [88, 44, 12, 2], [-67, 72, 12, 2], [42, -98, 11, 2]] as const

/** Sharks are two lone tiger sharks on long rounds, and small blacktip reef sharks in the shallows. */
export class Sharks implements Life {
  #tigers: Tiger[]
  #blacktips: Blacktip[]
  #tigerHerd: Herd
  #blacktipHerd: Herd
  #away = new Vector3()

  constructor(scene: Scene, random: () => number) {
    // Each round leads from deep water along the foot of an island and back.
    const rounds = [
      loopOf([
        [36, -12, -8], [54, -14, -44], [48, -9, -92], [28, -12, -112], [-14, -15, -92], [-34, -15, -58],
        [-22, -12, -32], [2, -10, -10],
      ]),
      loopOf([
        [-34, -11, 66], [-62, -8, 78], [-60, -10, 112], [-24, -14, 118], [-4, -13, 84], [18, -12, 46], [-18, -13, 14],
        [-56, -14, 4], [-94, -14, 24], [-76, -13, 48],
      ]),
    ]
    this.#tigers = rounds.map((journey, i): Tiger => {
      const from = i ? journey.points[9] : new Vector3(...placed([22, -10.5, 0]))
      return {
        body: new Cruiser(TIGER, from, headingTo(from, journey.points[0])), journey,
        phase: random() * 6, effort: 0.6, clock: random() * 20,
        mode: 'patrol', left: 0, bored: 3, way: 1, round: 0, bearing: 0,
      }
    })
    this.#blacktips = SHALLOWS.flatMap(([nearX, nearZ, roam, count]) => Array.from({ length: count }, (): Blacktip => {
      const [x, z] = place(nearX, nearZ, 6, 6)
      const home = new Vector3(x, roam, z)
      const goal = this.#wander(home, random)
      return {
        body: new Cruiser(BLACKTIP, goal, random() * 6.283), home, goal: this.#wander(home, random),
        phase: random() * 6, effort: 0.7,
        fright: 0, next: 3 + random() * 6, pace: 3.4 + random(),
      }
    }))
    this.#tigerHerd = new Herd(scene, tigerShape(), living(SHARK_MOTION, { roughness: 0.34 }), this.#tigers.length)
      .as('tiger-shark').casts()
    this.#blacktipHerd = new Herd(scene, blacktipShape(), living(SHARK_MOTION), this.#blacktips.length, 80)
      .as('blacktip-shark').casts()
  }

  /** wander picks a place in the shallows round a home, which keeps its reach in y. */
  #wander({ x, y: roam, z }: Vector3, random: () => number) {
    const spot = new Vector3()
    let floor = 0
    for (let i = 0; i < 12 && floor > -5; i++) {
      const [angle, away] = [random() * 6.283, Math.sqrt(random()) * roam]
      spot.set(x + Math.cos(angle) * away, 0, z + Math.sin(angle) * away)
      floor = floorAt(spot.x, spot.z)
    }
    return spot.setY(floor + 1.8 + random() * 2.2)
  }

  update(around: Around) {
    this.#tigerHerd.begin(around.camera)
    for (const tiger of this.#tigers) {
      this.#prowl(tiger, around)
      const { body, phase, effort } = tiger
      this.#tigerHerd.draw(body.at, body.turn, 1, [phase, effort, body.bend])
    }
    this.#tigerHerd.end()
    this.#blacktipHerd.begin(around.camera)
    for (const shark of this.#blacktips) {
      // Too small to see from here, so it waits.
      if (shark.body.at.distanceToSquared(around.dolphin) > 90 ** 2) continue
      this.#dart(shark, around)
      const { body, phase, effort } = shark
      this.#blacktipHerd.draw(body.at, body.turn, 0.42, [phase, effort, body.bend * 0.42])
    }
    this.#blacktipHerd.end()
  }

  /**
   * Tiger sharks live alone and swim long rounds between deep water and the shallows, slowly, in lazy S-turns.
   * They are curious, and will circle something new once, well clear of it. Dolphins together drive sharks off,
   * so one that rushes in makes it swing away and leave.
   */
  #prowl(tiger: Tiger, around: Around) {
    const { body, journey } = tiger
    const { dolphin, velocity, dt } = around
    tiger.clock += dt
    tiger.left -= dt
    tiger.bored -= dt
    const near = this.#away.subVectors(body.at, dolphin).length()
    const closing = velocity.dot(this.#away) / Math.max(near, 0.1)
    if (near < 7 || near < 16 && closing > 12) {
      tiger.mode = 'leave'
      tiger.left = 3.5
      tiger.bored = 40
    } else if (tiger.mode === 'patrol' && tiger.bored < 0 && near < 26 && dolphin.y < -1) {
      tiger.mode = 'look'
      tiger.left = 24
      tiger.round = 0
      tiger.bearing = headingTo(dolphin, body.at)
      // Go round the way it is already heading.
      tiger.way = Math.sin(body.yaw - tiger.bearing) > 0 ? 1 : -1
    }
    if (tiger.mode === 'look') {
      const bearing = headingTo(dolphin, body.at)
      tiger.round += Math.atan2(Math.sin(bearing - tiger.bearing), Math.cos(bearing - tiger.bearing))
      tiger.bearing = bearing
      if (Math.abs(tiger.round) > 6.283 || near > 40) tiger.left = 0
    }
    if (tiger.mode !== 'patrol' && tiger.left <= 0) {
      tiger.mode = 'patrol'
      tiger.bored = Math.max(tiger.bored, 40)
    }

    // One tail beat every three or four seconds, faster only when it has to be.
    const effort = 0.42 + body.speed * 0.085
    tiger.effort += (effort - tiger.effort) * ease(1.5, dt)
    tiger.phase += dt * (0.7 + body.speed * 0.62)
    if (tiger.mode === 'leave') {
      const outward = Math.atan2(this.#away.x, this.#away.z)
      return body.go(outward, body.at.y - 2, 7.5, around)
    }
    if (tiger.mode === 'look') return body.go(orbit(body.at, dolphin, RESPECT, tiger.way), dolphin.y - 1, 5, around)
    const goal = journey.aim(body.at, dt)
    body.go(
      headingTo(body.at, goal) + Math.sin(tiger.clock * 0.42) * 0.55, goal.y + Math.sin(tiger.clock * 0.17) * 1.5, 2.6,
      around,
    )
  }

  /**
   * Blacktip reef sharks patrol a small home range in shallow water, a few of them near each other, always
   * moving. They are quick and nervous: anything big coming close sends them off in a sharp dash.
   */
  #dart(shark: Blacktip, around: Around) {
    const { body } = shark
    const { velocity, dt } = around
    shark.fright -= dt
    shark.next -= dt
    const near = clearOf(around, body.at, this.#away)
    if (near < 4 + Math.min(velocity.length(), 20) * 0.35 && shark.fright < 0) shark.fright = 0.9 + Math.random() * 0.6
    if (shark.next < 0 || body.at.distanceToSquared(shark.goal) < 9) {
      shark.goal = this.#wander(shark.home, Math.random)
      shark.next = 5 + Math.random() * 6
      shark.pace = 2.8 + Math.random() * 2
    }
    const effort = shark.fright > 0 ? 0.9 : 0.5
    shark.effort += (effort - shark.effort) * ease(5, dt)
    shark.phase += dt * (2.2 + body.speed * 1.35)
    if (shark.fright > 0) return body.go(Math.atan2(this.#away.x, this.#away.z), body.at.y, 12, around)
    body.go(headingTo(body.at, shark.goal), shark.goal.y, shark.pace, around)
  }
}

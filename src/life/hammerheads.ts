import { Vector3, type Scene } from 'three'
import { placed } from '@/layout'
import { Cruiser, clearOf, ease, headingTo, loopOf, type Gait } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { HAMMER_MOTION, hammerheadShape } from '@/life/shark-shapes'

const GAIT: Gait = { turn: 0.8, nimble: 1.6, climb: 0.4, quick: 1, bank: 0.55, girth: 1.5, clear: 2 }
const PACE = 2.8

/** Where each one swims, seen from the biggest: to the side, up, and behind. The last number is its size. */
const PLACES = [
  [0, 0, 0, 1], [4.2, 0.9, 3, 0.86], [-4.4, -0.5, 3.6, 0.9],
  [0.6, 1.9, 7.2, 0.8], [-5, 1.5, 9.4, 0.76], [5.2, -0.3, 8.8, 0.82],
] as const

type Hammerhead = {
  body: Cruiser; place: typeof PLACES[number]; phase: number; effort: number
  /** Where it is in its sweep from side to side. */
  sweep: number
  /** Seconds left of hurrying away. */
  fright: number
}

/**
 * Hammerheads spend the day in a slow, loose school, the biggest in the lead, and sweep their wide heads as they go.
 * They are shy: one that is rushed at breaks away, and takes up its place again once it is calm.
 */
export class Hammerheads implements Life {
  #sharks: Hammerhead[]
  #herd: Herd
  #journey = loopOf([[62, -12, -8], [92, -12, -14], [100, -12, -46], [74, -12, -64], [46, -11, -52], [40, -12, -22]])
  #spot = new Vector3()

  constructor(scene: Scene, random: () => number) {
    const from = new Vector3(...placed([48, -11, 2]))
    const yaw = headingTo(from, this.#journey.points[0])
    this.#sharks = PLACES.map((place): Hammerhead => ({
      body: new Cruiser(GAIT, this.#beside(from, yaw, place), yaw), place,
      phase: random() * 6, effort: 0.5, sweep: random() * 6, fright: 0,
    }))
    this.#herd = new Herd(scene, hammerheadShape(), living(HAMMER_MOTION, { roughness: 0.32 }), PLACES.length)
      .as('hammerhead-shark').casts().simplify(45, 0.4)
  }

  /** beside is a place in the school, for a leader that is somewhere and heads some way. */
  #beside(at: Vector3, yaw: number, [side, up, behind]: Hammerhead['place']) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    return this.#spot.set(at.x + cos * side - sin * behind, at.y + up, at.z - sin * side - cos * behind)
  }

  update(around: Around) {
    this.#herd.begin(around.camera)
    for (const shark of this.#sharks) {
      this.#swim(shark, around)
      const { body, place, phase, effort, sweep } = shark
      this.#herd.draw(body.at, body.turn, place[3], [phase, effort, body.bend * place[3], Math.sin(sweep) * 0.22])
    }
    this.#herd.end()
  }

  #swim(shark: Hammerhead, around: Around) {
    const { body, place } = shark
    const { velocity, dt } = around
    const near = clearOf(around, body.at, this.#spot)
    if (near < 4.5 || near < 11 && velocity.length() > 13) shark.fright = 2.2
    shark.fright -= dt
    shark.sweep += dt * 1.3
    shark.phase += dt * (1.1 + body.speed * 0.8)
    shark.effort += (0.4 + body.speed * 0.06 - shark.effort) * ease(2, dt)
    if (shark.fright > 0) return body.go(Math.atan2(this.#spot.x, this.#spot.z), body.at.y - 1, 7.5, around)
    const [leader] = this.#sharks
    if (shark === leader) {
      const goal = this.#journey.aim(body.at, dt)
      return body.go(headingTo(body.at, goal), goal.y, PACE, around)
    }
    body.follow(this.#beside(leader.body.at, leader.body.yaw, place), leader.body.yaw, PACE, around)
  }
}

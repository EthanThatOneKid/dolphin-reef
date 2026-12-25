import { Vector3, type Scene } from 'three'
import { placed } from '@/layout'
import { Cruiser, ease, headingTo, loopOf, type Gait } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { WHALE_MOTION, whaleShape } from '@/life/wanderer-shapes'

const MOTHER: Gait = { turn: 0.17, nimble: 0.6, climb: 0.42, quick: 0.35, bank: 1.6, girth: 4, clear: 5 }
const CALF: Gait = { turn: 0.5, nimble: 1.2, climb: 0.5, quick: 0.8, bank: 0.9, girth: 1.9, clear: 3 }

type Whale = {
  body: Cruiser; size: number
  /** Swimming below, coming up, breathing at the surface, or going down with the flukes in the air. */
  mode: 'swim' | 'rise' | 'breathe' | 'dive'
  left: number
  /** Breaths still to take, seconds until the next, and small bursts left in the present one. */
  breaths: number; next: number; spray: number; burst: number
  phase: number; effort: number; arch: number
  /** How far its middle is below the surface when its back shows, and how long it stays down. */
  awash: number; down: number
}

/**
 * A humpback cow and her calf go round the far side of the reef. She beats her flukes once in five or six seconds,
 * comes up every minute or so for three breaths, each a tall blow, then rounds her back and lifts her flukes to dive.
 * The calf keeps close to her side, and has to breathe more often.
 */
export class Whales implements Life {
  #mother: Whale
  #calf: Whale
  #herd: Herd
  #place = new Vector3()
  #clock = 0
  #journey = loopOf([
    [66, -13, 8], [78, -14, -52], [32, -14, -92], [-28, -15, -112], [-80, -14, -108], [-88, -14, -36], [-116, -14, 14],
    [-70, -14, 32],
    [-36, -13, 94], [-16, -14, 128], [40, -14, 132], [86, -14, 116], [84, -13, 52],
  ], 14)

  constructor(scene: Scene, random: () => number) {
    const start = new Vector3(...placed([56, -13, 34], 5))
    const yaw = headingTo(start, this.#journey.points[0])
    const newWhale = (gait: Gait, size: number, awash: number, down: number, at: Vector3): Whale => ({
      body: new Cruiser(gait, at, yaw), size, mode: 'swim', left: down * 0.4, breaths: 0, next: 0, spray: 0, burst: 0,
      phase: random() * 6, effort: 0.5, arch: 0, awash, down,
    })
    this.#mother = newWhale(MOTHER, 1, -1, 55, start)
    this.#calf = newWhale(CALF, 0.44, -0.45, 24, this.#beside(this.#mother.body))
    this.#herd = new Herd(scene, whaleShape(), living(WHALE_MOTION, { roughness: 0.3 }), 2, 150)
      .as('humpback-whale').casts()
  }

  /** beside is the calf's place, above its mother's flipper. */
  #beside({ at, yaw }: Cruiser) {
    const [sin, cos, drift] = [Math.sin(yaw), Math.cos(yaw), Math.sin(this.#clock * 0.2)]
    const [side, back] = [5.6 + drift, 1.5 + drift * 1.5]
    return this.#place.set(at.x + cos * side - sin * back, at.y + 1.4 + drift * 0.5, at.z - sin * side - cos * back)
  }

  update(around: Around) {
    const { dt } = around
    this.#clock += dt
    const [mother, calf] = [this.#mother, this.#calf]
    const goal = this.#journey.aim(mother.body.at, dt)
    this.#breathe(mother, around)
    const pace = mother.mode === 'breathe' ? 1.8 : 2.7
    mother.body.go(headingTo(mother.body.at, goal), this.#depth(mother, goal.y), pace, around)
    this.#breathe(calf, around)
    const place = this.#beside(mother.body)
    place.y = this.#depth(calf, place.y)
    calf.body.follow(place, mother.body.yaw, pace, around)
    this.#herd.begin(around.camera)
    for (const { body, size, phase, effort, arch } of [mother, calf]) {
      this.#herd.draw(body.at, body.turn, size, [phase, effort, body.bend * size, arch])
    }
    this.#herd.end()
  }

  /** depth is the height a whale wants to be at, given where it would swim otherwise. */
  #depth({ mode, awash, next, breaths, size }: Whale, y: number) {
    if (mode === 'rise') return 1
    // Between breaths it sinks just out of sight.
    if (mode === 'breathe') return next < 2 || breaths === 0 ? awash : awash - 1.1 * size
    return mode === 'dive' ? -30 : y
  }

  #breathe(whale: Whale, { dt, splash, puff }: Around) {
    const { body, size, awash } = whale
    whale.left -= dt
    if (whale.mode === 'swim' && whale.left < 0) {
      whale.mode = 'rise'
      body.ceiling = awash
    } else if (whale.mode === 'rise' && body.at.y > awash - 0.25 * size) {
      whale.mode = 'breathe'
      whale.breaths = 3
      whale.next = 0
    } else if (whale.mode === 'breathe') {
      whale.next -= dt
      if (whale.next < 0 && whale.breaths > 0) {
        whale.breaths--
        whale.next = 5.5
        whale.spray = 5
      } else if (whale.next < 0) {
        whale.mode = 'dive'
        whale.left = 7
      }
    } else if (whale.mode === 'dive' && whale.left < 0) {
      whale.mode = 'swim'
      whale.left = whale.down * (0.8 + Math.random() * 0.4)
      body.ceiling = -3.5 * size - 1
    }

    // One blow is a few bursts from the same spot on the head, while the whale moves on.
    whale.burst -= dt
    if (whale.spray > 0 && whale.burst < 0) {
      const [x, z] = [body.at.x + Math.sin(body.yaw) * 4 * size, body.at.z + Math.cos(body.yaw) * 4 * size]
      splash(x, z, (0.2 + whale.spray * 0.11) * (0.5 + size * 0.5))
      if (whale.spray === 5) puff(x, -0.6, z, 8)
      whale.spray--
      whale.burst = 0.13
    }

    const diving = whale.mode === 'dive'
    const effort = diving ? 0.9 : whale.mode === 'breathe' ? 0.35 : 0.6
    whale.effort += (effort - whale.effort) * ease(0.7, dt)
    whale.phase += dt * (0.95 + body.speed * 0.12) / Math.sqrt(size)
    // The back is rounded first. Then it straightens, and the flukes come up.
    const arch = diving && whale.left > 4.5 ? 0.045 : 0
    whale.arch += (arch - whale.arch) * ease(1.1, dt)
  }
}

import { MathUtils, Vector3, type Scene } from 'three'
import { place, placed } from '@/layout'
import { Cruiser, clearOf, ease, headingTo, loopOf, orbit, type Gait, type Patrol } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { MANTA_MOTION, mantaShape } from '@/life/ray-shapes'
import { newRocks } from '@/life/rocks'
import type { Solids } from '@/solids'

const GAIT: Gait = { turn: 0.5, nimble: 1.3, climb: 0.5, quick: 0.8, bank: 1.5, girth: 2.8, clear: 3 }
/** Where small fish pick mantas clean. The first two circle here, the third travels alone. */
const STATION = new Vector3(-26, 0, -2)
const FULL = Math.PI * 2

type Manta = {
  body: Cruiser
  /** Those without a journey stay at the station. */
  journey?: Patrol
  radius: number; depth: number; way: number
  phase: number; effort: number; scoops: number; tips: number
  /** Seconds left of the present bout of beating or gliding. */
  beating: boolean; bout: number
  /** Somersaults still to do, and seconds until the next set. */
  loops: number; hungry: number
  /** Seconds left of hurrying away or keeping company, and until it wants company again. */
  fright: number; company: number; shy: number
}

/**
 * Mantas fly on slow wing beats and long glides. They come to a cleaning station and circle over it, one or two
 * at a time. Over good plankton they feed by looping backward, belly up, with the scoops beside the mouth spread.
 * They are curious: a calm swimmer gets company, a rushing one makes them bank away.
 */
export class Mantas implements Life {
  #mantas: Manta[]
  #herd: Herd
  #station: Vector3
  #place = new Vector3()

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const [x, z] = place(STATION.x, STATION.z, 12)
    const [rock] = newRocks(
      scene, [[x, z, 2.6], [x + 3.9, z + 1.4, 1.5], [x - 1.8, z + 3.6, 1.2], [x + 0.8, z - 3.8, 1.1]], random, solids,
    )
    this.#station = rock.at.clone()
    const start = (x: number, y: number, z: number, yaw: number, more: Partial<Manta>): Manta => ({
      body: new Cruiser(GAIT, this.#place.set(x, y, z), yaw), radius: 9, depth: y, way: 1,
      phase: random() * FULL, effort: 0, scoops: 0, tips: 0.3, beating: true, bout: 2 + random() * 3,
      loops: 0, hungry: 30 + random() * 25, fright: 0, company: 0, shy: 8, ...more,
    })
    this.#mantas = [
      start(x + 9, -12, z - 3, Math.PI, { hungry: 9 }),
      start(x - 12, -15, z + 2, 0, { radius: 12.5 }),
      start(...placed([66, -12, 14]), 2.6, { journey: loopOf(
        [[62, -14, -20], [80, -12, -50], [40, -15, -48], [18, -13, -62], [50, -12, -90], [88, -13, -30], [72, -13, 22]]
      ) }),
      start(
        ...placed([-38, -12.5, 90]), 0.1,
        { journey: loopOf([[-40, -13, 100], [10, -13, 96], [30, -14, 120], [-20, -12, 135], [-50, -13, 120]]) },
      ),
    ]
    this.#herd = new Herd(scene, mantaShape(), living(MANTA_MOTION, { roughness: 0.26 }), this.#mantas.length)
      .as('manta-ray').casts()
  }

  update(around: Around) {
    this.#herd.begin(around.camera)
    for (const manta of this.#mantas) {
      this.#move(manta, around)
      const { body } = manta
      this.#herd.draw(body.at, body.turn, 1, [manta.phase, manta.effort, manta.tips, manta.scoops])
    }
    this.#herd.end()
  }

  #move(manta: Manta, around: Around) {
    const { body } = manta
    const { dt, dolphin, velocity } = around
    const pace = velocity.length()
    const near = clearOf(around, body.at, this.#place)
    for (const key of ['fright', 'company', 'shy', 'hungry', 'bout'] as const) manta[key] -= dt
    if (near < 9 && pace > 13 && manta.loops === 0) manta.fright = 2.5
    else if (near < 15 && pace < 11.5 && manta.shy < 0 && manta.loops === 0) {
      manta.company = 9
      manta.shy = 45
    }
    const hurried = manta.fright > 0
    if (manta.bout < 0) {
      manta.beating = !manta.beating
      // Two or three beats, then a glide that lasts about as long.
      manta.bout = manta.beating ? 6 + Math.random() * 5 : 4 + Math.random() * 5
    }

    const loop = manta.loops > 0
    const effort = hurried ? 1.25 : loop ? 0.75 : manta.beating || manta.company > 0 ? 0.85 : 0.1
    manta.effort += (effort - manta.effort) * ease(1.1, dt)
    manta.phase += dt * (hurried ? 3.4 : loop ? 2.1 : 1.7)
    // Gliding wings are held up in a shallow V, and curl further up in the loop.
    manta.tips += ((loop ? 0.7 : 0.45 - manta.effort * 0.35) - manta.tips) * ease(1, dt)
    // The scoops open a little before the first loop.
    const feeding = loop || manta.hungry < 1.5 && manta.hungry > -20
    manta.scoops += ((feeding ? 1 : 0) - manta.scoops) * ease(1.6, dt)

    if (loop) {
      body.loop(1.12, 3.3, around)
      if (body.pitch > FULL - 0.25) {
        body.pitch -= FULL
        manta.loops--
      }
      return
    }
    // A loop is six units high, and takes room above and below.
    const room = body.at.y < -9 && body.at.y > -17 && Math.abs(body.pitch) < 0.15
    if (manta.hungry < 0 && room && !hurried && manta.company < 0) {
      manta.loops = 1 + Math.floor(Math.random() * 3)
      manta.hungry = 35 + Math.random() * 35
      return
    }
    const speed = 2.1 + manta.effort * 1.3
    if (hurried) {
      return body.go(Math.atan2(this.#place.x, this.#place.z), body.at.y - 1, 7, around)
    }
    if (manta.company > 0) {
      // Come alongside, a wing's width off, on whichever side it is already.
      const yaw = Math.atan2(velocity.x, velocity.z)
      const side = Math.sign((body.at.x - dolphin.x) * Math.cos(yaw) - (body.at.z - dolphin.z) * Math.sin(yaw)) || 1
      this.#place.set(
        dolphin.x + Math.cos(yaw) * side * 6.5, Math.min(-4, dolphin.y - 0.8), dolphin.z - Math.sin(yaw) * side * 6.5,
      )
      return body.follow(this.#place, yaw, MathUtils.clamp(pace, 2.5, 5), around)
    }
    if (manta.journey) {
      const goal = manta.journey.aim(body.at, dt)
      return body.go(headingTo(body.at, goal), goal.y, speed, around)
    }
    body.go(orbit(body.at, this.#station, manta.radius, manta.way), manta.depth, speed, around)
  }
}

import { Color, Quaternion, Vector3, type Scene } from 'three'
import { place } from '@/layout'
import { ease, headingTo, sandAt, toward } from '@/life/cruiser'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import { newRocks, topOf, type Rock } from '@/life/rocks'
import { INK_LUMP, INK_MOTION, inkShape, OCTOPUS_MOTION, octopusShape } from '@/life/wanderer-shapes'
import type { Solids } from '@/solids'

/** Each octopus has a few boulders of its own: x, z and size. */
const DENS = [
  [[9, 9, 1.7], [15, 3, 1.4], [5, -1, 1.3]],
  [[-31, 57, 1.8], [-24, 63, 1.4], [-38, 64, 1.4]],
  [[64, -34, 1.8], [57, -40, 1.4], [70, -42, 1.4]],
] as const
/** How far its middle is above what it sits on. */
const SEAT = 0.16
const [ROCKY, SANDY, ANGRY, PALE] = ['#a9808a', '#d8b98a', '#c8482c', '#ffffff'].map((hex) => new Color(hex))

type Octopus = {
  rocks: Rock[]; home: Rock; at: Vector3; goal: Vector3
  mode: 'sit' | 'crawl' | 'jet'
  /** Seconds left in this mode, and until it dares to sit still again. */
  left: number; nerves: number
  /** Where the jet started, how far along it is (0 to 1), and how long it takes. */
  from: Vector3; along: number; lasts: number
  yaw: number; turn: Quaternion
  phase: number; crawling: number; jetting: number; droop: number; tint: Color
  /** Where its last ink cloud hangs, and how old that is. */
  ink: Vector3; age: number
}

const probe = new Vector3()

/** groundAt is the top of the sand or of a rock, whichever is higher. */
function groundAt(rocks: readonly Rock[], x: number, z: number) {
  let y = sandAt(x, z)
  for (const rock of rocks) y = Math.max(y, topOf(rock, x, z))
  return y
}

/**
 * An octopus lives alone in a den among rocks. Most of the time it sits on one, coloured like it, breathing. Now
 * and then it crawls over the sand to look for crabs, and pales to the colour of the sand. Rushed at, it turns
 * white, leaves a cloud of ink where it was, jets off body first with its arms trailing, and hides on the next rock.
 */
export class Octopuses implements Life {
  #octopuses: Octopus[]
  #herd: Herd
  #ink: Herd
  #turn = new Quaternion()

  constructor(scene: Scene, random: () => number, solids: Solids) {
    // Each den moves as one.
    const spots = DENS.flatMap((den) => {
      const [[mainX, mainZ]] = den
      const [toX, toZ] = place(mainX, mainZ, 7, 7)
      return den.map(([x, z, size]) => [toX + x - mainX, toZ + z - mainZ, size] as const)
    })
    const rocks = newRocks(scene, spots, random, solids)
    this.#octopuses = DENS.map((_, i): Octopus => {
      const own = rocks.slice(i * 3, i * 3 + 3)
      const { x, z } = own[0].at
      const at = new Vector3(x, groundAt(own, x, z) + SEAT, z)
      return {
        rocks: own, home: own[0], at, goal: at.clone(), mode: 'sit', left: 12 + random() * 12, nerves: 0,
        from: at.clone(), along: 0, lasts: 1, yaw: random() * 6.283, turn: new Quaternion(), phase: random() * 6,
        crawling: 0, jetting: 0, droop: 0.2, tint: ROCKY.clone(), ink: new Vector3(), age: 99,
      }
    })
    this.#herd = new Herd(scene, octopusShape(random), living(OCTOPUS_MOTION, { roughness: 0.34 }), DENS.length, 70).as('octopus')
    this.#ink = new Herd(
      scene, inkShape(random),
      living(INK_MOTION, { roughness: 1, transparent: true, opacity: 0.72, depthWrite: false }), DENS.length, 70,
    )
  }

  update(around: Around) {
    this.#herd.begin(around.camera)
    this.#ink.begin(around.camera)
    for (const one of this.#octopuses) {
      if (one.at.distanceToSquared(around.dolphin) > 80 ** 2) continue
      this.#move(one, around)
      this.#herd.draw(one.at, one.turn, 0.95, [one.phase, one.crawling, one.jetting, one.droop], one.tint)
      one.age += around.dt
      if (one.age < 5) {
        this.#turn.identity()
        this.#ink.draw(
          one.ink, this.#turn, 0.4 + 2.3 * (1 - Math.exp(-one.age * 1.3)), [0, INK_LUMP * Math.max(0, one.age - 1) / 4],
        )
      }
    }
    this.#herd.end()
    this.#ink.end()
  }

  #move(one: Octopus, around: Around) {
    const { at, rocks } = one
    const { dolphin, velocity, dt } = around
    one.left -= dt
    one.nerves -= dt
    const near = at.distanceTo(dolphin)
    // It trusts its colours against something slow, until that is almost on top of it.
    if (one.mode !== 'jet' && near < (velocity.length() < 6 ? 3.2 : 6.5)) this.#flee(one, dolphin, around)
    if (one.mode === 'jet') this.#jet(one, around)
    else this.#crawl(one, dt)

    one.phase += dt * (one.mode === 'jet' ? 7.5 : 3.2)
    const [crawling, jetting] = [one.mode === 'crawl' ? 1 : 0, one.mode === 'jet' && one.along < 0.8 ? 1 : 0]
    one.crawling += (crawling - one.crawling) * ease(3, dt)
    one.jetting += (jetting - one.jetting) * ease(jetting ? 7 : 4, dt)
    let [onRock, droop] = [false, 0.04]
    for (const { at: rock, size } of rocks) {
      const away = Math.hypot(at.x - rock.x, at.z - rock.z)
      if (away > size) continue
      onRock = true
      droop = 0.45 / size
    }
    one.droop += (droop - one.droop) * ease(3, dt)
    // White with fright at once, and back into hiding little by little.
    const [color, rate] = one.nerves > 0 ? [PALE, 9] : one.mode === 'crawl' && !onRock ? [SANDY, 0.9]
      : one.mode === 'crawl' ? [ANGRY, 0.7] : onRock ? [ROCKY, 0.8] : [SANDY, 0.9]
    one.tint.lerp(color, ease(rate, dt))
  }

  /** flee picks the rock that lies most nearly straight away from the dolphin. */
  #flee(one: Octopus, dolphin: Vector3, around: Around) {
    const { at } = one
    const away = headingTo(dolphin, at)
    let [best, score] = [one.home, -Infinity]
    for (const rock of one.rocks) {
      const far = Math.hypot(rock.at.x - at.x, rock.at.z - at.z)
      const value = Math.cos(headingTo(at, rock.at) - away)
      if (far > 3 && value > score) [best, score] = [rock, value]
    }
    one.home = best
    one.from.copy(at)
    one.goal.set(best.at.x, groundAt(one.rocks, best.at.x, best.at.z) + SEAT, best.at.z)
    one.mode = 'jet'
    one.along = 0
    one.lasts = Math.max(1.5, at.distanceTo(one.goal) / 4.6)
    one.nerves = one.lasts + 0.8
    one.ink.copy(at).y += 0.5
    one.age = 0
    around.puff(at.x, at.y + 0.5, at.z, 6)
  }

  #jet(one: Octopus, { dt }: Around) {
    const { at, from, goal } = one
    one.along = Math.min(1, one.along + dt / one.lasts)
    // The first push is the hardest.
    const share = 1 - (1 - one.along ** 1.4) ** 2
    probe.copy(at)
    at.lerpVectors(from, goal, share)
    at.y = Math.max(at.y + share * (1 - share) * 9, groundAt(one.rocks, at.x, at.z) + SEAT)
    const way = probe.subVectors(at, probe)
    if (way.lengthSq() > 1e-6 && one.along < 0.75) {
      one.yaw += toward(one.yaw, Math.atan2(way.x, way.z)) * ease(9, dt)
      one.turn.slerp(facing(way, 0, this.#turn), ease(9, dt))
    } else one.turn.slerp(this.#turn.setFromAxisAngle(probe.set(0, 1, 0), one.yaw), ease(5, dt))
    if (one.along < 1) return
    one.mode = 'sit'
    one.left = 15 + Math.random() * 20
  }

  #crawl(one: Octopus, dt: number) {
    const { at, goal, rocks, home } = one
    if (one.left < 0) {
      if (one.mode === 'sit') {
        // Out over the sand, not far from the rock.
        const angle = Math.random() * 6.283
        const [x, z] = [
          home.at.x + Math.cos(angle) * (home.size + 1.6), home.at.z + Math.sin(angle) * (home.size + 1.6),
        ]
        goal.set(x, 0, z)
        one.mode = 'crawl'
        one.left = 14 + Math.random() * 8
      } else if (Math.hypot(at.x - home.at.x, at.z - home.at.z) > 0.4) {
        goal.copy(home.at)
        one.left = 2
      } else {
        one.mode = 'sit'
        one.left = 16 + Math.random() * 22
      }
    }
    const [dx, dz] = [goal.x - at.x, goal.z - at.z]
    const far = Math.hypot(dx, dz)
    if (one.mode === 'crawl' && far > 0.1) {
      // Pulled along by the arms, in surges, with the body trailing behind.
      const speed = 0.55 * (1 + 0.5 * Math.sin(one.phase)) * one.crawling * Math.min(1, far)
      at.x += dx / far * speed * dt
      at.z += dz / far * speed * dt
      one.yaw += toward(one.yaw, Math.atan2(-dx, -dz)) * ease(0.9, dt)
    }
    at.y += (groundAt(rocks, at.x, at.z) + SEAT - at.y) * ease(7, dt)
    one.turn.slerp(this.#turn.setFromAxisAngle(probe.set(0, 1, 0), one.yaw), ease(5, dt))
  }
}

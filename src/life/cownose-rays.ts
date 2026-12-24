import { Vector3, type Scene } from 'three'
import { floorAt } from '@/ground'
import { placed } from '@/layout'
import { Cruiser, clearOf, ease, headingTo, loopOf, type Gait, type Patrol } from '@/life/cruiser'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import { COWNOSE_MOTION, cownoseShape } from '@/life/ray-shapes'

const GUIDE: Gait = { turn: 0.22, nimble: 0.8, climb: 0.3, quick: 0.8, bank: 0.8, girth: 5, clear: 4 }
const PACE = 3.4
const COUNT = 26
/** The path behind the leader is remembered every STEP units. */
const STEP = 0.6
const MARKS = 48
const TURNS = 4

type Member = {
  side: number; back: number; up: number; phase: number; beat: number
  dodge: Vector3; shove: Vector3
}

/**
 * Cownose rays migrate in flat, layered schools that look like drifting leaves. Each follows the path of those
 * in front, wing tip to wing tip, so a turn runs back through the school. A dolphin swimming through opens a
 * hole that closes behind it.
 */
export class CownoseRays implements Life {
  #guide: Cruiser
  #journey: Patrol
  /** x, y, z and yaw of each mark, the newest at #newest. */
  #path = new Float32Array(MARKS * 4)
  #newest = 0
  #members: Member[]
  #herd: Herd
  #clock = 0
  #frame = 0
  #at = new Vector3()
  #away = new Vector3()
  #way = new Vector3()

  constructor(scene: Scene, random: () => number) {
    this.#journey = loopOf([
      [18, -9, -8], [24, -10, 20], [14, -10, 66], [-20, -10, 78], [-60, -10, 58], [-46, -11, 4], [-44, -11, -44],
      [-18, -10, -62], [22, -10, -58],
    ])
    const [from, to] = [new Vector3(...placed([19, -9.5, -40])), this.#journey.points[0]]
    this.#guide = new Cruiser(GUIDE, from, headingTo(from, to))
    const { yaw } = this.#guide
    for (let i = 0; i < MARKS; i++) {
      this.#path.set(
        [from.x - Math.sin(yaw) * i * STEP, from.y, from.z - Math.cos(yaw) * i * STEP, yaw], ((MARKS - i) % MARKS) * 4,
      )
    }
    this.#members = Array.from({ length: COUNT }, (_, i): Member => {
      // Two flat layers, each of staggered rows of four and three.
      const [layer, n] = [i % 2, i >> 1]
      const [row, column] = [Math.floor(n / 3.5), Math.floor(n % 3.5)]
      return {
        side: (column - (row % 2 ? 1 : 1.5)) * 2.9 + layer * 1.3 + (random() - 0.5) * 0.7,
        back: 1 + row * 2.7 + layer * 1.2 + Math.abs(column - 1.2) * 0.8 + (random() - 0.5) * 0.7,
        up: layer * -1.7 + (random() - 0.5) * 0.4, phase: -row * 0.7 + random() * 0.9, beat: 0.97 + random() * 0.06,
        dodge: new Vector3(), shove: new Vector3(),
      }
    })
    this.#herd = new Herd(scene, cownoseShape(), living(COWNOSE_MOTION), COUNT, 90).as('cownose-ray')
  }

  /** follow sets #at to the place some way back along the path, and returns the heading there. */
  #follow(back: number): number {
    const { at, yaw } = this.#guide
    const path = this.#path
    const newest = this.#newest * 4
    const fresh = Math.hypot(at.x - path[newest], at.y - path[newest + 1], at.z - path[newest + 2])
    if (back < fresh) {
      const share = back / fresh
      this.#at.set(path[newest], path[newest + 1], path[newest + 2]).lerp(at, 1 - share)
      return yaw + (path[newest + 3] - yaw) * share
    }
    const steps = Math.min((back - fresh) / STEP, MARKS - 2)
    const share = steps % 1
    const one = (this.#newest - Math.floor(steps) + MARKS) % MARKS * 4
    const two = (this.#newest - Math.floor(steps) - 1 + MARKS) % MARKS * 4
    const mix = (n: number) => path[one + n] + (path[two + n] - path[one + n]) * share
    this.#at.set(mix(0), mix(1), mix(2))
    return mix(3)
  }

  update(around: Around) {
    const { dt, solids, velocity } = around
    this.#clock += dt
    this.#frame++
    const guide = this.#guide
    const goal = this.#journey.aim(guide.at, dt)
    guide.go(headingTo(guide.at, goal), goal.y, PACE, around)
    const newest = this.#newest * 4
    if (Math.hypot(
      guide.at.x - this.#path[newest], guide.at.y - this.#path[newest + 1], guide.at.z - this.#path[newest + 2],
    ) >= STEP) {
      this.#newest = (this.#newest + 1) % MARKS
      this.#path.set([guide.at.x, guide.at.y, guide.at.z, guide.yaw], this.#newest * 4)
    }
    const reach = 3.2 + Math.min(velocity.length(), 20) * 0.12
    this.#herd.begin(around.camera)
    this.#members.forEach((ray, i) => {
      const { dodge, shove } = ray
      const yaw = this.#follow(ray.back)
      const drift = Math.sin(this.#clock * 0.35 + i * 1.7) * 0.35
      this.#at.x += Math.cos(yaw) * (ray.side + drift)
      this.#at.z -= Math.sin(yaw) * (ray.side + drift)
      this.#at.y += ray.up + drift * 0.6
      this.#at.add(dodge)
      const near = clearOf(around, this.#at, this.#away)
      if (near < reach) dodge.addScaledVector(this.#away, dt * 9 * (1 - near / reach) / Math.max(near, 0.4))
      dodge.multiplyScalar(Math.exp(-0.7 * dt))
      if ((i + this.#frame) % TURNS === 0) {
        shove.setScalar(0)
        if (solids.push(this.#away.copy(this.#at), 1)) {
          shove.subVectors(this.#away, this.#at)
          // Lean upward, so that a ray that meets a rock head-on goes over it.
          shove.y += shove.length() * 0.5
        }
      }
      this.#away.copy(shove).multiplyScalar(ease(10, dt))
      dodge.add(this.#away)
      shove.sub(this.#away)
      this.#at.y = Math.min(-1.3, Math.max(this.#at.y, floorAt(this.#at.x, this.#at.z) + 0.9))
      // Startled rays beat harder until they are back in place.
      const effort = Math.min(1.5, 0.75 + dodge.length() * 0.3)
      ray.phase += dt * ray.beat * (2.6 + effort * 1.6)
      this.#way.set(Math.sin(yaw), Math.sin(guide.pitch) * 0.6, Math.cos(yaw))
      this.#herd.draw(this.#at, facing(this.#way, guide.roll), 1, [ray.phase, effort, 0.06, guide.bend])
    })
    this.#herd.end()
  }
}

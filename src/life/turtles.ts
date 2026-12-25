import { Vector3, type Scene } from 'three'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { Cruiser, clearOf, ease, headingTo, type Gait } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { TURTLE_MOTION, turtleShape } from '@/life/wanderer-shapes'

const GAIT: Gait = { turn: 0.6, nimble: 1.4, climb: 0.6, quick: 1, bank: 0.8, girth: 1.3, clear: 0.45 }
/** One turtle grazes round each of these places. */
const HOMES = [[-13, 14], [26, 30], [-52, -14], [-65, 64], [92, 34], [58, -78]] as const
/** The surface, for something that only lifts its head out. */
const AIR = -0.42

type Turtle = {
  body: Cruiser; home: Vector3; goal: Vector3
  /** Grazing on the bottom, on the way somewhere, going up for air, or having a breath. */
  mode: 'graze' | 'travel' | 'rise' | 'breathe'
  /** Seconds left in this mode, of air, and of hurrying away. */
  left: number; air: number; fright: number
  phase: number; effort: number; sweep: number; nod: number
}

/**
 * Green sea turtles live alone and never hurry. They fly with the front flippers, one strong stroke and then a
 * glide, graze on the bottom for minutes, and go up every minute or two for a few quick breaths. A calm visitor
 * is ignored. A fast one gets a few hard strokes of distance.
 */
export class Turtles implements Life {
  #turtles: Turtle[]
  #herd: Herd
  #away = new Vector3()

  constructor(scene: Scene, random: () => number) {
    this.#turtles = HOMES.map(([nearX, nearZ], i): Turtle => {
      const [x, z] = place(nearX, nearZ, 8, 5)
      const home = new Vector3(x, 0, z)
      const goal = this.#pasture(home, random)
      const at = goal.clone()
      // Every other one is met on the way, not at table.
      if (i % 2 === 0) at.y = Math.min(-5, at.y + 7)
      return {
        body: new Cruiser(GAIT, at, random() * 6.283), home, goal: i % 2 ? goal : this.#pasture(home, random),
        mode: i % 2 ? 'graze' : 'travel', left: 14 + random() * 14, air: 22 + i * 13 + random() * 10, fright: 0,
        phase: random() * 6, effort: 0.6, sweep: 0, nod: 0,
      }
    })
    this.#herd = new Herd(scene, turtleShape(), living(TURTLE_MOTION, { roughness: 0.36 }), HOMES.length, 85)
      .as('turtle').casts()
  }

  /** pasture picks a place to graze near home. */
  #pasture({ x, z }: Vector3, random: () => number) {
    const spot = new Vector3()
    for (let i = 0; i < 12 && spot.y > -5; i++) {
      const [angle, away] = [random() * 6.283, 5 + random() * 13]
      spot.set(x + Math.cos(angle) * away, 0, z + Math.sin(angle) * away)
      spot.y = floorAt(spot.x, spot.z) + GAIT.clear
    }
    return spot
  }

  update(around: Around) {
    this.#herd.begin(around.camera)
    for (const turtle of this.#turtles) {
      const { body } = turtle
      if (body.at.distanceToSquared(around.dolphin) > 100 ** 2) continue
      this.#move(turtle, around)
      this.#herd.draw(body.at, body.turn, 1.1, [turtle.phase, turtle.effort, turtle.sweep, turtle.nod])
    }
    this.#herd.end()
  }

  #move(turtle: Turtle, around: Around) {
    const { body } = turtle
    const { dt, velocity } = around
    for (const key of ['left', 'air', 'fright'] as const) turtle[key] -= dt
    const near = clearOf(around, body.at, this.#away)
    if (near < 7 && velocity.length() > 12 && turtle.mode !== 'breathe') turtle.fright = 2.5

    if (turtle.air < 0 && turtle.mode !== 'rise' && turtle.mode !== 'breathe') {
      turtle.mode = 'rise'
      body.ceiling = AIR
    } else if (turtle.mode === 'rise' && body.at.y > AIR - 0.12) {
      turtle.mode = 'breathe'
      turtle.left = 4.5
      around.splash(body.at.x, body.at.z, 0.08)
      around.puff(body.at.x + Math.sin(body.yaw) * 1.4, -0.3, body.at.z + Math.cos(body.yaw) * 1.4, 4)
    } else if (turtle.mode === 'breathe' && turtle.left < 0) {
      turtle.mode = 'travel'
      turtle.air = 65 + Math.random() * 50
      turtle.goal = this.#pasture(turtle.home, Math.random)
      body.ceiling = -1.6
    } else if (turtle.mode === 'travel' && Math.hypot(body.at.x - turtle.goal.x, body.at.z - turtle.goal.z) < 2.5) {
      turtle.mode = 'graze'
      turtle.left = 18 + Math.random() * 20
    } else if (turtle.mode === 'graze' && turtle.left < 0) {
      turtle.mode = 'travel'
      turtle.goal = this.#pasture(turtle.home, Math.random)
    }

    const grazing = turtle.mode === 'graze' && turtle.fright < 0
    const still = grazing && body.at.y < floorAt(body.at.x, body.at.z) + 1
    const effort = turtle.fright > 0 ? 1.15 : still ? 0.08 : turtle.mode === 'breathe' ? 0.3 : 0.85
    turtle.effort += (effort - turtle.effort) * ease(1.6, dt)
    // The stroke down is quick, and the glide after it slow.
    const stroke = 1.25 - 0.6 * Math.cos(turtle.phase)
    turtle.phase += dt * stroke * (turtle.fright > 0 ? 3.6 : 1.9)
    turtle.sweep += ((still ? 0.55 : Math.max(0, Math.cos(turtle.phase)) * 0.35) - turtle.sweep) * ease(2, dt)
    // It bites with small nods, and holds its head up to breathe.
    const nod = still ? 0.75 + 0.35 * Math.sin(turtle.phase * 1.6) : turtle.mode === 'breathe' ? -0.7 : 0
    turtle.nod += (nod - turtle.nod) * ease(2.5, dt)

    const push = 1 + 0.35 * turtle.effort * Math.max(0, -Math.cos(turtle.phase))
    if (turtle.fright > 0) return body.go(Math.atan2(this.#away.x, this.#away.z), body.at.y + 0.5, 5.5 * push, around)
    if (turtle.mode === 'rise') return body.go(body.yaw, AIR + 0.6, 2 * push, around)
    if (turtle.mode === 'breathe') return body.go(body.yaw, AIR, 0.5, around)
    const heading = headingTo(body.at, turtle.goal)
    if (grazing) return body.go(body.yaw + Math.sin(turtle.phase * 0.3) * 0.5, -99, still ? 0.22 : 1, around)
    // Swim well above the bottom until it is time to come down.
    const far = Math.hypot(body.at.x - turtle.goal.x, body.at.z - turtle.goal.z)
    body.go(heading, turtle.goal.y + Math.min(5, far * 0.45), 1.7 * push, around)
  }
}

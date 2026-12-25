import { Vector3, type Scene } from 'three'
import { floorAt } from '@/ground'
import { Cruiser, clearOf, ease, headingTo, loopOf, type Gait, type Patrol } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { EAGLE_MOTION, eagleShape } from '@/life/ray-shapes'

const GAIT: Gait = { turn: 1.1, nimble: 2.2, climb: 1.05, quick: 1.4, bank: 0.7, girth: 1.7, clear: 2 }
const GUIDE: Gait = { ...GAIT, turn: 0.32, nimble: 1, climb: 0.35 }
const PACE = 3.6
/** Places in the formation: to the side, behind, and above the one in front. */
const PLACES = [[0, 0, 0], [3.6, 3, 0.6], [-3.7, 3.4, -0.5], [7, 6.4, -0.3], [-0.4, 6.8, 0.9]] as const

type Ray = {
  body: Cruiser; phase: number; effort: number; beat: number
  /** Seconds left of dashing away. */
  fright: number
  /** A leap: gathering speed on the way up, then in the air, then back to swimming. */
  leap: 'no' | 'rising' | 'air'
}
type Flight = { guide: Cruiser; journey: Patrol; rays: Ray[]; leapIn: number }

/**
 * Spotted eagle rays fly in small, loose formations, beating their wings steadily. Now and then one of them
 * races for the surface, clears it, and falls back with a smack. They are shy, and scatter from a fast approach.
 */
export class EagleRays implements Life {
  #flights: Flight[]
  #herd: Herd
  #place = new Vector3()
  #clock = 0

  constructor(scene: Scene, random: () => number) {
    const flight = (count: number, leapIn: number, places: [number, number, number][]): Flight => {
      const journey = loopOf(places)
      const [from, to] = [journey.points[journey.points.length - 1], journey.points[0]]
      const guide = new Cruiser(GUIDE, from, headingTo(from, to))
      const rays = PLACES.slice(0, count).map((_, i): Ray => ({
        body: new Cruiser(GAIT, this.#slot(guide, i), guide.yaw), phase: random() * 6.283, effort: 0.8,
        beat: 0.9 + random() * 0.2, fright: 0, leap: 'no',
      }))
      return { guide, journey, rays, leapIn }
    }
    this.#flights = [
      flight(5, 11, [
        [24, -8, 12], [18, -9, 44], [-8, -8, 58], [-24, -9, 72], [-48, -9, 62], [-56, -10, 14], [-44, -9, -28],
        [-6, -8, -48], [42, -8, -52], [48, -8, -12],
      ]),
      flight(4, 25, [
        [-90, -10, -8], [-108, -10, 22], [-140, -9, -6], [-104, -10, -34], [-60, -10, -88], [-30, -9, -80],
        [-52, -10, -36],
      ]),
      flight(4, 20, [[104, -9, -24], [140, -9, -10], [140, -9, -60], [100, -9, -84], [66, -9, -66], [74, -9, -24]]),
    ]
    this.#herd = new Herd(scene, eagleShape(random), living(EAGLE_MOTION, { roughness: 0.24 }), 13, 85)
      .as('eagle-ray').casts()
  }

  #slot({ at, yaw }: Cruiser, i: number) {
    const [side, back, up] = PLACES[i]
    const [sin, cos, drift] = [Math.sin(yaw), Math.cos(yaw), Math.sin(this.#clock * 0.3 + i * 2) * 0.6]
    return this.#place.set(
      at.x + cos * (side + drift) - sin * back, at.y + up + drift * 0.5, at.z - sin * (side + drift) - cos * back,
    )
  }

  update(around: Around) {
    this.#clock += around.dt
    this.#herd.begin(around.camera)
    for (const flight of this.#flights) {
      const { guide, journey, rays } = flight
      const goal = journey.aim(guide.at, around.dt)
      guide.go(headingTo(guide.at, goal), goal.y, PACE, around)
      this.#pickLeaper(flight, around)
      rays.forEach((ray, i) => {
        this.#move(ray, guide, i, around)
        this.#herd.draw(ray.body.at, ray.body.turn, 1, [ray.phase, ray.effort, 0.12, ray.body.bend])
      })
    }
    this.#herd.end()
  }

  /** Only a ray in deep water that somebody could see takes a run at the surface. */
  #pickLeaper(flight: Flight, { dolphin, dt }: Around) {
    flight.leapIn -= dt
    if (flight.leapIn > 0) return
    flight.leapIn = 2
    const ray = flight.rays[Math.floor(Math.random() * flight.rays.length)]
    const { body } = ray
    if (ray.leap !== 'no' || ray.fright > 0 || body.at.distanceTo(dolphin) > 85) return
    const deep = [0, 9, 18, 27].every(
      (way) => floorAt(body.at.x + Math.sin(body.yaw) * way, body.at.z + Math.cos(body.yaw) * way) < -13
    )
    if (!deep) return
    ray.leap = 'rising'
    body.ceiling = 14
    flight.leapIn = 22 + Math.random() * 25
  }

  #move(ray: Ray, guide: Cruiser, i: number, around: Around) {
    const { body } = ray
    const { dt, velocity } = around
    ray.fright -= dt
    const near = clearOf(around, body.at, this.#place)
    // Fast swimmers are felt from further off.
    const pace = velocity.length()
    if (near < 4 + pace * 0.35 && pace > 11 && ray.leap === 'no') ray.fright = 1.6 + (i % 3) * 0.4
    const hurried = ray.fright > 0 || ray.leap === 'rising'
    // The beat never stops, but it eases off while the ray sinks and works harder to climb.
    const effort = hurried ? 1.2 : ray.leap === 'air' ? 0.55 : 0.75 + body.pitch * 0.6
    ray.effort += (effort - ray.effort) * ease(2, dt)
    ray.phase += dt * ray.beat * (hurried ? 7.5 : 2.4 + ray.effort)

    if (ray.leap === 'air') {
      body.fall(dt)
      if (body.at.y < 0 && body.velocity.y < 0) {
        around.splash(body.at.x, body.at.z, 0.75)
        body.ceiling = -1.6
        ray.leap = 'no'
      }
      return
    }
    if (ray.leap === 'rising') {
      body.go(body.yaw, 14, 10.5, around)
      if (body.at.y > 0) {
        around.splash(body.at.x, body.at.z, 0.5)
        ray.leap = 'air'
      }
      return
    }
    if (ray.fright > 0) return body.go(Math.atan2(this.#place.x, this.#place.z), body.at.y - 1.5, 9.5, around)
    body.follow(this.#slot(guide, i), guide.yaw, PACE, around)
  }
}

import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { floorAt } from '@/ground'
import { placed } from '@/layout'
import type { Around } from '@/life/kit'

const { clamp } = MathUtils

/** ease is how much of the way to go in dt seconds. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** toward is the short way round from one heading to another. */
export const toward = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** headingTo is the heading that leads from one point to another. */
export const headingTo = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, to.z - from.z)

// The sea bed is drawn as triangles this wide.
const TILE = 640 / 180

/**
 * sandAt is the height of the sand as it is drawn, which is up to half a unit off floorAt between the corners
 * of the triangles. Anything that lies on the sand needs this one.
 */
export function sandAt(x: number, z: number): number {
  const [u, v] = [(x + 320) / TILE, (z + 320) / TILE]
  const [x0, z0] = [Math.floor(u) * TILE - 320, Math.floor(v) * TILE - 320]
  const [fx, fz] = [u - Math.floor(u), v - Math.floor(v)]
  const [side, below] = [floorAt(x0 + TILE, z0), floorAt(x0, z0 + TILE)]
  if (fx + fz < 1) {
    const corner = floorAt(x0, z0)
    return corner + fx * (side - corner) + fz * (below - corner)
  }
  const corner = floorAt(x0 + TILE, z0 + TILE)
  return corner + (1 - fx) * (below - corner) + (1 - fz) * (side - corner)
}

/** Gait is how a species moves. Turning and climbing are in radians. */
export type Gait = Readonly<{
  /** The fastest it turns, per second, and how promptly a turn starts. */
  turn: number
  nimble: number
  /** The steepest it swims, and how promptly it changes speed. */
  climb: number
  quick: number
  /** How far it leans into a turn. */
  bank: number
  /** How wide it is from the middle, and how far above the sand it keeps. */
  girth: number
  clear: number
}>

/** Each animal feels for things ahead once in this many frames. */
const TURNS = 4
/** Animals turn back toward the middle beyond this. */
const EDGE = 176

const euler = new Euler(0, 0, 0, 'YXZ')
const [probe, eye, gap] = [new Vector3(), new Vector3(), new Vector3()]
let started = 0

/** clearOf sets "out" to the way from the line between camera and dolphin to a point, and returns how far that is. */
export function clearOf({ camera, dolphin }: Around, at: Vector3, out: Vector3): number {
  eye.setFromMatrixPosition(camera.matrixWorld)
  gap.subVectors(dolphin, eye)
  const along = clamp(out.subVectors(at, eye).dot(gap) / Math.max(gap.lengthSq(), 0.01), 0, 1)
  return out.addScaledVector(gap, -along).length()
}

/** orbit is the heading that keeps something circling a point. "way" is 1 or -1. */
export function orbit(at: Vector3, middle: Vector3, radius: number, way: number): number {
  const out = Math.hypot(at.x - middle.x, at.z - middle.z)
  return headingTo(middle, at) + way * (Math.PI / 2 + clamp((out - radius) / 6, -1, 1) * 1.1)
}

/** Cruiser is a body that always swims the way it faces, turns gently, and keeps off the sand, coral and shores. */
export class Cruiser {
  at: Vector3
  turn = new Quaternion()
  velocity = new Vector3()
  pitch = 0
  roll = 0
  speed = 0
  /** How fast it is turning, in radians per second. */
  turning = 0
  /** The highest it goes. */
  ceiling = -1.6
  #tilting = 0
  #dodge = 0
  #side = 1
  #rise = 0
  #ahead = -Infinity
  #shove = new Vector3()
  #frame = started++

  constructor(readonly gait: Gait, at: Vector3, public yaw = 0) {
    this.at = at.clone()
    this.pose()
  }

  /** go swims one frame toward a heading, a height and a speed. */
  go(yaw: number, y: number, speed: number, around: Around) {
    const { gait, at } = this
    const { dt } = around
    if (dt <= 0) return
    if (this.#frame++ % TURNS === 0) this.#feel(around)
    if (Math.hypot(at.x, at.z) > EDGE && Math.sin(this.yaw) * at.x + Math.cos(this.yaw) * at.z > 0) {
      yaw = Math.atan2(-at.x, -at.z)
    }
    if (Math.abs(this.#dodge) > 0.05) yaw = this.yaw + this.#dodge
    this.turning += (clamp(toward(this.yaw, yaw) * 1.6, -gait.turn, gait.turn) - this.turning) * ease(gait.nimble, dt)
    this.yaw += this.turning * dt
    const height = Math.min(this.ceiling, Math.max(y + this.#rise, this.#ahead + gait.clear))
    const pitch = clamp(Math.atan2(height - at.y, 3 + speed * 1.2), -gait.climb, gait.climb)
    const tilt = clamp((pitch - this.pitch) * 2, -gait.climb * 1.6, gait.climb * 1.6)
    this.#tilting += (tilt - this.#tilting) * ease(gait.nimble * 1.5, dt)
    this.pitch += this.#tilting * dt
    this.#advance(speed, around)
  }

  /** follow keeps up with a moving place, heading the same way as that place. */
  follow(place: Vector3, yaw: number, speed: number, around: Around) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    const [dx, dz] = [place.x - this.at.x, place.z - this.at.z]
    const behind = dx * sin + dz * cos
    // Aim some way ahead of the place, or it would weave about on arriving there.
    const lead = 6 + Math.max(0, behind) - behind
    const pace = speed + clamp(behind * 0.6, -speed * 0.5, speed)
    this.go(Math.atan2(dx + sin * lead, dz + cos * lead), place.y, pace, around)
  }

  /** bend is how sharply its path curves, for the shader to curve the body the same way. */
  get bend() {
    return clamp(this.turning / Math.max(this.speed, 1), -0.2, 0.2)
  }

  /** loop swims a circle, nose up and over onto its back. Take the full turns off "pitch" at the end. */
  loop(rate: number, speed: number, around: Around) {
    this.turning *= 1 - ease(2, around.dt)
    this.#tilting += (rate - this.#tilting) * ease(1.6, around.dt)
    this.pitch += this.#tilting * around.dt
    this.#advance(speed, around)
  }

  /** fall flies through the air, nose first. */
  fall(dt: number) {
    const { velocity } = this
    velocity.y -= 9.8 * dt
    this.at.addScaledVector(velocity, dt)
    this.pitch = Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z))
    this.speed = velocity.length()
    this.#tilting = 0
    this.pose()
  }

  #advance(speed: number, around: Around) {
    const { gait, at, velocity } = this
    const { dt } = around
    this.speed += (speed - this.speed) * ease(gait.quick, dt)
    const level = Math.cos(this.pitch)
    velocity.set(
      Math.sin(this.yaw) * level, Math.sin(this.pitch), Math.cos(this.yaw) * level,
    ).multiplyScalar(this.speed)
    let floor = floorAt(at.x, at.z)
    if (floor + gait.clear > this.ceiling - 1.5) {
      // Too shallow here, so only go along the shore or away from it.
      const [sx, sz] = [floorAt(at.x + 1, at.z) - floor, floorAt(at.x, at.z + 1) - floor]
      const uphill = velocity.x * sx + velocity.z * sz
      if (uphill > 0) {
        const steep = sx * sx + sz * sz
        velocity.x -= sx * uphill / steep
        velocity.z -= sz * uphill / steep
      }
    }
    at.addScaledVector(velocity, dt)
    this.#keepClear(around)
    // What the coral pushed is spread over some frames, so nothing jerks.
    gap.copy(this.#shove).multiplyScalar(ease(8, dt))
    at.add(gap)
    this.#shove.sub(gap)
    floor = floorAt(at.x, at.z)
    if (at.y > this.ceiling) at.y -= Math.min(at.y - this.ceiling, (0.8 + this.speed) * dt)
    if (at.y < floor + gait.clear) at.y += Math.min(floor + gait.clear - at.y, (4 + this.speed) * dt)
    this.roll += (clamp(-this.turning * gait.bank, -0.9, 0.9) - this.roll) * ease(2.5, dt)
    this.pose()
  }

  pose() {
    this.turn.setFromEuler(euler.set(-this.pitch, this.yaw, this.roll))
  }

  /** Nobody drifts between the camera and the dolphin. */
  #keepClear(around: Around) {
    const { at, gait } = this
    if (at.distanceToSquared(around.dolphin) > 400) return
    const [near, room] = [clearOf(around, at, probe), gait.girth + 1.5]
    if (near < room) at.addScaledVector(probe, Math.min((room - near) * 2.5, 6) * around.dt / Math.max(near, 0.1))
  }

  /** feel looks at the ground ahead, and reaches out for solid things ahead and to the sides. */
  #feel({ solids }: Around) {
    const { at, gait, yaw } = this
    const reach = 3 + gait.girth + this.speed * 1.4
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    this.#ahead = floorAt(at.x + sin * reach, at.z + cos * reach)
    this.#dodge *= 0.75
    this.#rise *= 0.8
    if (this.#ahead + gait.clear > this.ceiling - 1) {
      // A shore. Turn to the deeper side, and stick with that choice until past it.
      if (Math.abs(this.#dodge) < 0.3) {
        const depth = (side: number) => floorAt(
          at.x + Math.sin(yaw + side) * reach, at.z + Math.cos(yaw + side) * reach,
        )
        this.#side = depth(1) < depth(-1) ? 1 : -1
      }
      this.#dodge = this.#side * 1.4
    }
    const across = ((this.#frame >> 2) % 3 - 1) * Math.max(0, gait.girth - 1)
    probe.set(
      at.x + sin * reach * 0.7 + cos * across, at.y + Math.sin(this.pitch) * reach * 0.7,
      at.z + cos * reach * 0.7 - sin * across,
    )
    gap.copy(probe)
    if (solids.push(probe, 1.5)) {
      gap.subVectors(probe, gap)
      const side = gap.x * cos - gap.z * sin
      if (Math.abs(this.#dodge) < 0.3 && Math.abs(side) > 0.05) this.#side = Math.sign(side)
      this.#dodge = this.#side * 1.2
      this.#rise = clamp(this.#rise + gap.y * 2, -5, 5)
    }
    gap.copy(at)
    if (solids.push(gap, Math.min(1.5, gait.girth * 0.7))) this.#shove.subVectors(gap, at)
    else this.#shove.setScalar(0)
  }
}

/** Patrol is a loop of places visited in turn. */
export class Patrol {
  #next = 0
  #since = 0

  constructor(readonly points: readonly Vector3[], readonly near = 9) {}

  /** aim is the place to head for now. One that can't be reached is given up after a while. */
  aim(at: Vector3, dt: number): Vector3 {
    this.#since += dt
    const goal = this.points[this.#next]
    if (Math.hypot(goal.x - at.x, goal.z - at.z) < this.near || this.#since > 70) {
      this.#next = (this.#next + 1) % this.points.length
      this.#since = 0
    }
    return this.points[this.#next]
  }
}

/** loopOf makes a patrol from places written as x, y, z, moved to suit this world. */
export const loopOf = (places: readonly (readonly [number, number, number])[], near?: number) =>
  new Patrol(places.map((spot) => new Vector3(...placed(spot))), near)

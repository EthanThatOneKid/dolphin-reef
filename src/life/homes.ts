import { Frustum, Matrix4, Sphere, Vector3, type PerspectiveCamera } from 'three'
import { CITY, floorAt } from '@/ground'
import { census } from '@/life/kit'
import type { Solids } from '@/solids'

/** ease is how much of the way to go in dt seconds. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** smooth goes from 0 to 1 as a value goes from one edge to the other. The edges may be either way round. */
export function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** swing turns an angle toward another the short way round, gently and by no more than "most". */
export function swing(angle: number, want: number, gentle: number, most: number) {
  const way = Math.atan2(Math.sin(want - angle), Math.cos(want - angle)) * gentle
  return angle + Math.max(-most, Math.min(most, way))
}

/** between is a number from one to the other. */
export const between = (random: () => number, from: number, to: number) => from + random() * (to - from)

/**
 * settle finds bare, fairly level ground near a place, clear of corals and rocks by "room" (up to 1.5), and well
 * under water. It looks further and further out.
 */
export function settle(solids: Solids, x: number, z: number, room: number): Vector3 {
  const point = new Vector3()
  for (let i = 0; i < 160; i++) {
    const [angle, away] = [i * 2.39996, 0.8 * Math.sqrt(i)]
    const [px, pz] = [x + Math.cos(angle) * away, z + Math.sin(angle) * away]
    const y = floorAt(px, pz)
    const level = Math.abs(floorAt(px + room, pz) - y) + Math.abs(floorAt(px, pz + room) - y) < room * 0.9
    if (y > -5 || !level || Math.hypot(px - CITY.x, pz - CITY.z) < 19) continue
    if (!solids.push(point.set(px, y + room * 0.9, pz), room)) return new Vector3(px, y, pz)
  }
  return new Vector3(x, floorAt(x, z), z)
}

/** wild picks places far from the start, for groups that are there to be found. */
export function wild(random: () => number, count: number): [x: number, z: number][] {
  const places: [number, number][] = []
  while (places.length < count) {
    const [angle, away] = [random() * 6.283, between(random, 60, 160)]
    const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away]
    if (floorAt(x, z) < -8) places.push([x, z])
  }
  return places
}

/** threat says how alarming the dolphin is from here: 0 is not at all, 1 is right on top and fast. */
export function threat(at: Vector3, dolphin: Vector3, velocity: Vector3, reach: number) {
  const near = 1 - at.distanceTo(dolphin) / reach
  return near <= 0 ? 0 : near * Math.min(1, 0.45 + velocity.length() / 18)
}

/** View knows what the camera can see, so that small animals beside and behind it are not drawn. */
export class View {
  #frustum = new Frustum()
  #matrix = new Matrix4()
  #sphere = new Sphere()

  aim(camera: PerspectiveCamera) {
    this.#matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.#frustum.setFromProjectionMatrix(this.#matrix)
  }

  /** shows says whether anything within "reach" of a place is in the picture. */
  shows(at: Vector3, reach: number) {
    if (census.on) return true
    this.#sphere.center.copy(at)
    this.#sphere.radius = reach
    return this.#frustum.intersectsSphere(this.#sphere)
  }
}

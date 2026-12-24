import { Frustum, Matrix4, Sphere, Vector3, type PerspectiveCamera } from 'three'
import { floorAt } from '@/ground'
import { census, type Around } from '@/life/kit'

/** ease is how much of the way to go in dt seconds. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** How wide a gap animals leave between the camera and the dolphin. */
const LANE = 2.8
const [EYE, ALONG, OFF] = [new Vector3(), new Vector3(), new Vector3()]

/**
 * laneAt says how deep a point is in the space between the camera and the dolphin, from 0 (outside) to 1, and
 * sets "out" to the way to leave it. Animals steer by this, so that they never swim across the player's view.
 */
export function laneAt(x: number, y: number, z: number, around: Around, out: Vector3): number {
  EYE.setFromMatrixPosition(around.camera.matrixWorld)
  ALONG.subVectors(around.dolphin, EYE)
  OFF.set(x, y, z).sub(EYE)
  const length = ALONG.lengthSq()
  if (length < 0.01 || OFF.lengthSq() > (Math.sqrt(length) + LANE) ** 2) return 0
  OFF.addScaledVector(ALONG, -Math.min(1, Math.max(0, OFF.dot(ALONG) / length)))
  const distance = OFF.length()
  if (distance >= LANE) return 0
  // Dead centre has no way out, so go down.
  if (distance > 0.01) out.copy(OFF).divideScalar(distance)
  else out.set(0, -1, 0)
  return 1 - distance / LANE
}

/** Sight tells which animals are in the picture, so that no triangles are spent on the others. */
export class Sight {
  #frustum = new Frustum()
  #matrix = new Matrix4()
  #ball = new Sphere()

  look(camera: PerspectiveCamera) {
    this.#matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.#frustum.setFromProjectionMatrix(this.#matrix)
  }

  sees(at: Vector3, radius: number) {
    if (census.on) return true
    this.#ball.center.copy(at)
    this.#ball.radius = radius
    return this.#frustum.intersectsSphere(this.#ball)
  }
}

/** How far out animals travel. The reef goes on a little further. */
const EDGE = 150
const PROBES = [8, 18, 30, 44, 60, 78]
const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3.14]

/** openWater is the heading nearest to "yaw" with at least "depth" of water all the way for "reach" units. */
export function openWater(x: number, z: number, yaw: number, reach: number, depth: number): number {
  for (const turn of TURNS) {
    const [sin, cos] = [Math.sin(yaw + turn), Math.cos(yaw + turn)]
    const clear = PROBES.every((far) => {
      const [px, pz] = [x + sin * far, z + cos * far]
      return far > reach || Math.hypot(px, pz) < EDGE && floorAt(px, pz) < -depth
    })
    if (clear) return yaw + turn
  }
  return Math.atan2(-x, -z)
}

/** turnTo moves one heading toward another, the short way round, by at most "most". */
export function turnTo(from: number, to: number, most: number): number {
  const way = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + Math.min(most, Math.max(-most, way))
}

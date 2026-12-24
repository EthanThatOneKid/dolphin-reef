import {
  DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3,
  type BufferGeometry, type Color, type MeshStandardMaterialParameters, type PerspectiveCamera, type Scene,
} from 'three'
import type { Solids } from '@/solids'
import { sea } from '@/water'

/** Around is what an animal can notice, once per frame. */
export type Around = {
  dolphin: Vector3
  /** How the dolphin is moving, in units per second. Cruising is about 9.5, sprinting 18 or more. */
  velocity: Vector3
  camera: PerspectiveCamera
  solids: Pick<Solids, 'push'>
  time: number
  dt: number
  /** splash throws up water at the surface. Size 1 is a dolphin landing. Quiet and small when far away. */
  splash(x: number, z: number, size: number): void
  /** puff lets out a few bubbles, or sand when low down. */
  puff(x: number, y: number, z: number, count: number): void
}

/**
 * census asks for every animal in range to be drawn, also those beside and behind the camera, so that the places in
 * their meshes can be read. Only for a moment at a time: normally the ones out of view cost nothing.
 */
export const census = { on: false }

/** Life is one or more species that look after themselves. */
export type Life = { update(around: Around): void }

/** Mood is four numbers handed to the shader for one animal. The first is usually its phase. */
export type Mood = readonly [number, number?, number?, number?]

/**
 * living is a glossy material whose shape moves. "motion" is GLSL that changes "transformed", and can read
 * uTime and aMood (see Mood). Every copy sharing a material shares the motion, each with its own mood.
 * "own" declares any other attributes the geometry carries.
 */
export function living(motion: string, extra: MeshStandardMaterialParameters = {}, own = ''): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.3, vertexColors: true, side: DoubleSide, ...extra })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sea.time
    shader.vertexShader = `uniform float uTime;\nattribute vec4 aMood;\n${own}\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${motion}`)
  }
  // three tells materials apart by the text of the function above, which is the same for all of them.
  material.customProgramCacheKey = () => `living ${own} ${motion}`
  return material
}

const [ONE, AT, SIDE, UP, matrix] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(0, 1, 0), new Matrix4()]

/** facing turns something that looks along +z with its back up so that it looks along "way", rolled by "roll". */
export function facing(way: Vector3, roll = 0, out = new Quaternion()): Quaternion {
  const yaw = Math.atan2(way.x, way.z)
  const pitch = Math.atan2(way.y, Math.hypot(way.x, way.z))
  out.setFromAxisAngle(UP, yaw)
  out.multiply(TURN.setFromAxisAngle(SIDE.set(1, 0, 0), -pitch))
  return roll ? out.multiply(TURN.setFromAxisAngle(SIDE.set(0, 0, 1), roll)) : out
}
const TURN = new Quaternion()

/**
 * Herd draws many copies of one animal in a single call. Each frame: begin, draw every one, end.
 * Those out of range or out of view are left out, so they cost nothing.
 */
export class Herd {
  mesh: InstancedMesh
  #mood: InstancedBufferAttribute
  #range: number
  #eye = new Vector3()
  #view = new Vector3()
  #count = 0
  #most: number
  /** How far off the middle of the view still counts as in it. */
  #widest = 0

  /** "range" is how far away it can still be seen: about 100 under water. */
  constructor(scene: Scene, geometry: BufferGeometry, material: MeshStandardMaterial, most: number, range = 100) {
    this.#most = most
    this.#range = range
    this.mesh = new InstancedMesh(geometry, material, most)
    this.#mood = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage)
    geometry.setAttribute('aMood', this.#mood)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
  }

  /** as names the creature, so that the album can recognise it. */
  as(name: string): this {
    this.mesh.name = name
    // Sonar lights up creatures more than their surroundings.
    ;(this.mesh.material as MeshStandardMaterial).defines!.CREATURE = ''
    return this
  }

  begin(camera: PerspectiveCamera) {
    this.#count = 0
    // From the middle of the view to its corner.
    const up = Math.tan(camera.fov * Math.PI / 360)
    this.#widest = up * Math.hypot(1, camera.aspect)
    this.#eye.setFromMatrixPosition(camera.matrixWorld)
    this.#view.setFromMatrixColumn(camera.matrixWorld, 2).negate()
  }

  /** draw shows one animal, and says whether it is near enough to be worth it. */
  draw(at: Vector3, turn: Quaternion, scale: number, mood: Mood, color?: Color): boolean {
    AT.subVectors(at, this.#eye)
    // Anything up to 12 behind the camera stays, since big animals reach into view from there.
    const [square, ahead] = [AT.lengthSq(), AT.dot(this.#view)]
    if (this.#count >= this.#most || square > this.#range ** 2 || ahead < -12 && !census.on) return false
    // The same allowance to the sides, for anything not close by.
    if (!census.on && square > 400 && Math.sqrt(square - ahead * ahead) > Math.max(0, ahead) * this.#widest + 12) return false
    matrix.compose(at, turn, ONE.setScalar(scale))
    this.mesh.setMatrixAt(this.#count, matrix)
    this.#mood.setXYZW(this.#count, mood[0], mood[1] ?? 0, mood[2] ?? 0, mood[3] ?? 0)
    if (color) this.mesh.setColorAt(this.#count, color)
    this.#count++
    return true
  }

  end() {
    this.mesh.count = this.#count
    this.mesh.visible = this.#count > 0
    this.mesh.instanceMatrix.needsUpdate = true
    this.#mood.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}

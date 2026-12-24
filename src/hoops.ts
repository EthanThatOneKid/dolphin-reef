import { Color, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, type Camera, type Scene } from 'three'
import { Ramps } from '@/ramps'
import type { Point, Solids } from '@/solids'
import { tuning } from '@/tuning'

/** HoopSpot is where a hoop hangs and which way it faces. High ones need a run-up, and pay more. */
export type HoopSpot = Readonly<{ x: number; y: number; z: number; yaw: number }>

const RADIUS = 2.7
const TUBE = 0.2
const REST = 1.5

/** isOpen says whether a hoop would hang free of everything solid, with room to swim in and out. */
export function isOpen({ x, y, z, yaw }: HoopSpot, solids: Pick<Solids, 'push'>): boolean {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  for (const along of [-6, -4, -2, 0, 2, 4, 6]) {
    if (solids.push({ x: x + sin * along, y, z: z + cos * along }, 1.2)) return false
  }
  for (let i = 0; i < 16; i++) {
    const [out, up] = [Math.cos(i / 8 * Math.PI) * RADIUS, Math.sin(i / 8 * Math.PI) * RADIUS]
    // The giant bubbles bob, so leave a little more than the rim needs.
    if (solids.push({ x: x + cos * out, y: y + up, z: z - sin * out }, 0.8)) return false
  }
  return true
}

type Hoop = { spot: HoopSpot; way: Vector3; ring: Mesh; glow: number; color: Color }

/** Hoops are gel rings to swim and jump through. The rims are solid. */
export class Hoops {
  #hoops: Hoop[] = []
  #ramps: Ramps

  constructor(scene: Scene, spots: readonly HoopSpot[], solids: Solids) {
    // Before the rims are solid, or they would count as being in the way.
    this.#ramps = new Ramps(scene, spots, solids, RADIUS)
    const shape = new TorusGeometry(RADIUS, TUBE, 16, 64)
    for (const spot of spots) {
      const color = new Color(spot.y > 4.5 ? '#ffae00' : spot.y > 0 ? '#5fe000' : '#00c8ff')
      const ring = new Mesh(shape, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12, roughness: 0.12 }))
      const group = new Group()
      group.position.set(spot.x, spot.y, spot.z)
      group.rotation.y = spot.yaw
      group.add(ring)
      group.updateMatrixWorld()
      scene.add(group)
      const rim = Array.from({ length: 14 }, (_, i): Point => {
        const angle = i / 14 * Math.PI * 2
        return group.localToWorld(new Vector3(Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS, 0))
      })
      rim.forEach((a, i) => solids.add({ a, b: rim[(i + 1) % rim.length], radius: TUBE }))
      this.#hoops.push({ spot, way: new Vector3(Math.sin(spot.yaw), 0, Math.cos(spot.yaw)), ring, glow: 0, color })
    }
  }

  /** pass returns the hoop gone through between two moments, from either side. */
  pass(from: Point, to: Point): HoopSpot | undefined {
    for (const hoop of this.#hoops) {
      if (hoop.glow > 0) continue
      const { spot, way } = hoop
      const before = (from.x - spot.x) * way.x + (from.z - spot.z) * way.z
      const after = (to.x - spot.x) * way.x + (to.z - spot.z) * way.z
      if (before * after > 0 || before === after) continue
      const t = before / (before - after)
      const [x, y, z] = [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t]
      if (Math.hypot(x - spot.x, y - spot.y, z - spot.z) > RADIUS) continue
      hoop.glow = REST
      return spot
    }
    return undefined
  }

  /**
   * help gives the small change of speed that sends a leap from "from" through the middle of a hoop that
   * it would otherwise only just miss, if there is one.
   */
  help(from: Point, speed: Point): Point | undefined {
    let [best, least]: [Point | undefined, number] = [undefined, tuning.air.hoopHelp]
    for (const { spot, way } of this.#hoops) {
      const toward = speed.x * way.x + speed.z * way.z
      const time = ((spot.x - from.x) * way.x + (spot.z - from.z) * way.z) / toward
      if (spot.y < 0 || Math.abs(toward) < 2 || !(time > 0.1 && time < 2.5)) continue
      const change = {
        x: (spot.x - from.x) / time - speed.x,
        y: (spot.y - from.y) / time + tuning.air.gravity * time / 2 - speed.y,
        z: (spot.z - from.z) / time - speed.z,
      }
      const size = Math.hypot(change.x, change.y, change.z)
      if (size < least) [best, least] = [change, size]
    }
    return best
  }

  /** update fades the flash of hoops just used. They count again once it is gone. */
  update(dt: number, camera: Camera) {
    this.#ramps.update(camera)
    for (const hoop of this.#hoops) {
      if (hoop.glow === 0) continue
      hoop.glow = Math.max(0, hoop.glow - dt)
      const flash = hoop.glow / REST
      const material = hoop.ring.material as MeshStandardMaterial
      material.emissiveIntensity = 0.12 + flash * 1.8
      hoop.ring.rotation.z = flash * flash * 3
    }
  }
}

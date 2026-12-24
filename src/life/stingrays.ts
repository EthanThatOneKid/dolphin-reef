import { Quaternion, Vector3, type Scene } from 'three'
import { place } from '@/layout'
import { ease, sandAt, toward } from '@/life/cruiser'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { STING_MOTION, stingShape } from '@/life/ray-shapes'
import type { Solids } from '@/solids'

/** One stingray lives round each of these places. */
const HOMES = [
  [6, -14], [-9, 4], [12, 36], [-14, 50], [32, 6], [-34, -34], [44, -34], [-60, 20], [70, -12], [10, -86], [-20, 92],
  [-96, -10], [84, -44],
] as const
/** How far its middle is above the sand: gliding, and buried so that little but the eyes shows. */
const [GLIDING, BURIED] = [0.8, -0.17]
const FASTEST = 6.5

type Sting = {
  home: Vector3; at: Vector3; yaw: number; turning: number; speed: number; lift: number
  /** Which way is up from the sand below it. */
  up: Vector3
  /** Rest under the sand, glide just above it, land, then shake sand over its back. */
  mode: 'rest' | 'glide' | 'land' | 'bury'
  /** Seconds left in this mode, and the heading it wants. */
  left: number; want: number
  phase: number; ripple: number; hug: number; shove: Vector3
}

const UP = new Vector3(0, 1, 0)
const probe = new Vector3()

/** suits says whether a place is flat, deep and bare enough to lie down on. */
function suits(x: number, z: number, solids: Pick<Solids, 'push'>) {
  const y = sandAt(x, z)
  if (y > -6 || Math.hypot(x, z) > 180) return false
  const round = [[1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]]
  if (round.some(([dx, dz]) => Math.abs(sandAt(x + dx, z + dz) - y) > 0.5)) return false
  return !solids.push(probe.set(x, y + 0.3, z), 1.2)
}

/**
 * Blue-spotted stingrays live alone. They lie on the sand with a dusting of it over their backs and only the
 * eyes showing, and trust in not being seen until something is almost upon them. Then they burst out in a cloud,
 * glide off low on a rippling hem, and dig in again a little further on.
 */
export class Stingrays implements Life {
  #rays: Sting[]
  #herd: Herd
  #tilt = new Quaternion()
  #turn = new Quaternion()
  #frame = 0

  constructor(scene: Scene, random: () => number, solids: Solids) {
    this.#rays = HOMES.map(([hx, hz]): Sting => {
      const [nearX, nearZ] = place(hx, hz, 7)
      let [x, z] = [nearX, nearZ]
      for (let i = 0; i < 40 && !suits(x, z, solids); i++) {
        x = nearX + (random() - 0.5) * (6 + i * 0.6)
        z = nearZ + (random() - 0.5) * (6 + i * 0.6)
      }
      const at = new Vector3(x, sandAt(x, z) + BURIED, z)
      return {
        home: at.clone(), at, yaw: random() * 6.283, turning: 0, speed: 0, lift: BURIED,
        up: this.#slope(at, new Vector3()),
        mode: 'rest', left: 20 + random() * 60, want: 0, phase: random() * 6, ripple: 0, hug: 1, shove: new Vector3(),
      }
    })
    this.#herd = new Herd(scene, stingShape(random), living(STING_MOTION, { roughness: 0.42 }), this.#rays.length, 55).as('stingray')
  }

  #slope({ x, z }: Vector3, out: Vector3) {
    return out.set(sandAt(x - 0.9, z) - sandAt(x + 0.9, z), 1.8, sandAt(x, z - 0.9) - sandAt(x, z + 0.9)).normalize()
  }

  update(around: Around) {
    this.#frame++
    this.#herd.begin(around.camera)
    this.#rays.forEach((ray, i) => {
      // Too small to see from far off, so those wait.
      if (ray.at.distanceToSquared(around.dolphin) > 65 ** 2) return
      this.#move(ray, i, around)
      this.#tilt.setFromUnitVectors(UP, ray.up)
      this.#turn.setFromAxisAngle(UP, ray.yaw).premultiply(this.#tilt)
      const bend = Math.max(-0.2, Math.min(0.2, ray.turning / Math.max(ray.speed, 2)))
      this.#herd.draw(ray.at, this.#turn, 1.1, [ray.phase, ray.ripple, ray.hug, bend])
    })
    this.#herd.end()
  }

  #move(ray: Sting, i: number, around: Around) {
    const { at } = ray
    const { dolphin, velocity, dt, solids } = around
    ray.left -= dt
    const near = at.distanceTo(dolphin)
    const calm = velocity.length() < 6
    if (near < (calm ? 4.5 : 8) && ray.mode !== 'glide') {
      if (ray.mode !== 'land') around.puff(at.x, at.y + 0.3, at.z, 14)
      ray.want = Math.atan2(at.x - dolphin.x, at.z - dolphin.z) + (Math.random() - 0.5)
      ray.speed = Math.max(ray.speed, 2)
      ray.mode = 'glide'
      ray.left = 2.5 + Math.random() * 2
    } else if (ray.mode === 'rest' && ray.left < 0) {
      // Every minute or so it moves on by itself, to look for crabs.
      ray.want = Math.atan2(ray.home.x - at.x, ray.home.z - at.z) + (Math.random() - 0.5) * 2.4
      ray.mode = 'glide'
      ray.left = 3 + Math.random() * 3
      around.puff(at.x, at.y + 0.3, at.z, 4)
    }

    const fleeing = ray.mode === 'glide' && near < 14
    const pace = ray.mode !== 'glide' ? 0 : fleeing ? FASTEST : 2.4
    ray.speed += (pace - ray.speed) * ease(ray.mode === 'glide' ? 2.2 : 1.7, dt)
    const [sin, cos] = [Math.sin(ray.yaw), Math.cos(ray.yaw)]
    if (ray.mode === 'glide') {
      if ((this.#frame + i) % 10 === 0) this.#lookAhead(ray, near, around)
      ray.turning += (Math.max(-1.8, Math.min(1.8, toward(ray.yaw, ray.want) * 2)) - ray.turning) * ease(4, dt)
    } else ray.turning *= 1 - ease(4, dt)
    ray.yaw += ray.turning * dt
    at.x += sin * ray.speed * dt
    at.z += cos * ray.speed * dt
    if ((this.#frame + i) % 4 === 0) {
      ray.shove.setScalar(0)
      if (ray.speed > 0.3 && solids.push(probe.copy(at), 0.9)) ray.shove.subVectors(probe, at)
    }
    const share = ease(8, dt)
    at.x += ray.shove.x * share
    at.z += ray.shove.z * share
    ray.shove.multiplyScalar(1 - share)

    if (ray.mode === 'land' && ray.left < 0) {
      ray.mode = 'bury'
      ray.left = 1.6
      around.puff(at.x, at.y + 0.2, at.z, 5)
    } else if (ray.mode === 'bury' && ray.left < 0) {
      ray.mode = 'rest'
      ray.left = 40 + Math.random() * 60
    }
    const lift = ray.mode === 'glide' ? GLIDING : ray.mode === 'land' ? 0.1 : BURIED
    ray.lift += (lift - ray.lift) * ease(ray.mode === 'glide' ? 4 : 2, dt)
    at.y = sandAt(at.x, at.z) + ray.lift
    if (ray.speed > 0.05) ray.up.lerp(this.#slope(at, probe), ease(5, dt)).normalize()

    // Digging in is done with the same hem that swims, only faster.
    const ripple = ray.mode === 'rest' ? 0 : ray.mode === 'bury' ? 0.9 : 0.35 + ray.speed * 0.11
    ray.ripple += (ripple - ray.ripple) * ease(4, dt)
    ray.phase += dt * (ray.mode === 'bury' ? 15 : 4 + ray.speed * 1.6)
    ray.hug += ((ray.mode === 'glide' ? 0 : 1) - ray.hug) * ease(3, dt)
  }

  /** lookAhead turns away from shores, coral and the edge, and picks a place to land when it is time. */
  #lookAhead(ray: Sting, near: number, { solids }: Around) {
    const { at, yaw } = ray
    const ahead = (turn: number, reach: number) => probe.set(
      at.x + Math.sin(yaw + turn) * reach, 0, at.z + Math.cos(yaw + turn) * reach,
    )
    const { x, z } = ahead(0, 4)
    const y = sandAt(x, z)
    if (solids.push(probe.set(x, y + 0.6, z), 1.2)) {
      const side = (probe.x - x) * Math.cos(yaw) - (probe.z - z) * Math.sin(yaw)
      ray.want = yaw + (side < 0 ? -1 : 1) * 1.1
    } else if (y > -6 || Math.hypot(x, z) > 178) ray.want = Math.atan2(ray.home.x - at.x, ray.home.z - at.z)
    // It coasts about this far once it stops swimming.
    const coast = ahead(0, ray.speed * 0.6)
    if (ray.left < 0 && near > 9 && suits(coast.x, coast.z, solids)) {
      ray.mode = 'land'
      ray.left = 1.8
    }
  }
}

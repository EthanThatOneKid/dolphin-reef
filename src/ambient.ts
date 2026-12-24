import { Vector3, type InstancedMesh, type PerspectiveCamera } from 'three'
import type { Album } from '@/album/album'
import { CREATURES, type Creature } from '@/album/creatures'
import { floorAt } from '@/ground'
import type { Solids } from '@/solids'

/** Seconds spent with each animal. */
const EACH = 12
const FIELD = 40
/** How far away the next animal may be. */
const FURTHEST = 70
/** An animal that seems to move further than this in one frame is a different one. */
const JUMP = 2.5

type Shot = {
  id: string; mesh: InstancedMesh; at: Vector3; aim: Vector3; away: number; angle: number; height: number; under: boolean
  spin: number; left: number
}

/** Ambient films the reef by itself: one animal after another, from close by. */
export class Ambient {
  #album: Album
  #solids: Pick<Solids, 'push'>
  #shot: Shot | undefined
  /** When each kind was last on, counted in shots, so that everybody gets a turn. */
  #turns = new Map<string, number>()
  #count = 0

  constructor(album: Album, solids: Pick<Solids, 'push'>) {
    this.#album = album
    this.#solids = solids
  }

  /** next picks another animal near the camera and returns what it is. The animals out of view need a census. */
  next(camera: PerspectiveCamera, random = Math.random): Creature | undefined {
    const kinds = new Map<string, { mesh: InstancedMesh; at: Vector3; size: number }[]>()
    this.#album.each((id, at, size, mesh) => {
      // The few that swim along with the player are waiting for the player.
      if (mesh.userData.company || at.distanceTo(camera.position) > FURTHEST || Math.abs(at.y) < 0.8) return
      const some = kinds.get(id) ?? []
      some.push({ mesh, at: at.clone(), size })
      kinds.set(id, some)
    })
    // Small things such as mussels come after the ones there is more to see of.
    const order = [...kinds].map(([id, [{ size }]]) => ({ id, turn: (this.#turns.get(id) ?? -99) + random() + Number(size < 0.7) }))
      .sort((a, b) => a.turn - b.turn)
    this.#shot = undefined
    for (const { id } of order) {
      const some = kinds.get(id)!
      for (let i = 0; i < 4; i++) {
        const { mesh, at, size } = some[Math.floor(random() * some.length)]
        const view = this.#frame(at, size, camera.aspect, random)
        if (!view) continue
        this.#shot = { id, mesh, at, aim: at.clone(), under: at.y < 0, spin: random() < 0.5 ? 0.05 : -0.05, left: EACH, ...view }
        this.#turns.set(id, ++this.#count)
        this.#film(camera)
        return CREATURES.get(id)
      }
    }
    return undefined
  }

  /** update follows the animal, and says whether it is time for another. */
  update(dt: number, camera: PerspectiveCamera): boolean {
    const shot = this.#shot
    if (!shot) return true
    shot.left -= dt
    let nearest = JUMP
    this.#album.each((_id, at) => {
      const distance = at.distanceTo(shot.at)
      if (distance >= nearest) return
      nearest = distance
      found.copy(at)
    }, shot.mesh)
    // Lost: hold the picture still until the next one.
    if (nearest < JUMP) shot.at.copy(found)
    else shot.left = Math.min(shot.left, 0)
    shot.aim.lerp(shot.at, 1 - Math.exp(-4 * dt))
    shot.angle += shot.spin * dt
    this.#film(camera)
    return shot.left <= 0
  }

  /** frame looks for a side with a clear view. */
  #frame(at: Vector3, size: number, aspect: number, random: () => number) {
    // Any closer than this, and corals fill the picture.
    const away = Math.max(5.5, size * 3.6) / Math.min(1, aspect * 1.3)
    const first = random() * 6.283
    for (let i = 0; i < 16; i++) {
      const [angle, height] = [first + i * 2.4, 0.12 + (i % 4) * 0.16]
      let clear = true
      for (let step = 1; step <= 8 && clear; step++) {
        const far = away * (0.35 + 0.65 * step / 8)
        place(at, angle, height, far)
        clear = point.y > floorAt(point.x, point.z) + 0.5 && (at.y > 0 ? point.y > 0.8 : point.y < -0.8)
          && !this.#solids.push(probe.copy(point), 0.5)
      }
      if (clear) return { away, angle, height }
    }
    return undefined
  }

  #film(camera: PerspectiveCamera) {
    const { aim, angle, height, away, under } = this.#shot!
    place(aim, angle, height, away)
    this.#solids.push(point, 0.5)
    point.y = Math.max(point.y, floorAt(point.x, point.z) + 0.5)
    point.y = under ? Math.min(point.y, -0.6) : Math.max(point.y, 0.6)
    camera.position.copy(point)
    camera.lookAt(aim)
    camera.fov = FIELD
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}

const [point, probe, found] = [new Vector3(), new Vector3(), new Vector3()]

/** place sets "point" to somewhere round an animal. */
function place(at: Vector3, angle: number, height: number, away: number) {
  const level = Math.cos(height) * away
  point.set(at.x + Math.sin(angle) * level, at.y + Math.sin(height) * away, at.z + Math.cos(angle) * level)
}

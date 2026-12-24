import { InstancedMesh, MathUtils, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { corals } from '@/coral'
import { Fish } from '@/fish'
import { floorAt, seeded } from '@/ground'
import { census } from '@/life/kit'
import { Solids } from '@/solids'
import { sea } from '@/water'

const DT = 1 / 60

/** tour swims through the gardens for a minute and calls look after every frame. */
function tour(aspect: number, look: (places: Vector3[], camera: PerspectiveCamera, dolphin: Vector3) => void) {
  const [reef, scene, solids] = [new Scene(), new Scene(), new Solids()]
  const random = seeded(2007)
  corals(reef, random, solids)
  const fish = new Fish(scene, random, floorAt)
  const meshes = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh)
  const camera = new PerspectiveCamera(aspect < 1 ? 74 : 60, aspect, 0.1, 900)
  const [dolphin, ahead, matrix] = [new Vector3(0, -7, -30), new Vector3(), new Matrix4()]
  for (let frame = 0; frame < 3600; frame++) {
    sea.time.value += DT
    const yaw = Math.sin(frame * DT * 0.35) * 2.2
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw))
    dolphin.addScaledVector(ahead, 9 * DT)
    camera.position.copy(dolphin).addScaledVector(ahead, -5.4).setY(-4.5)
    camera.lookAt(dolphin)
    camera.updateMatrixWorld()
    fish.update(dolphin, camera, floorAt, solids, DT)
    // The last three meshes are the companions.
    look(meshes.slice(-3).flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix)
      return new Vector3().setFromMatrixPosition(matrix)
    })), camera, dolphin)
  }
}

describe.each([['wide', 1.78], ['tall', 0.5]])('companions on a %s screen', (_, aspect) => {
  it('stay near the edges, under water, and never jump', () => {
    let [inView, frames] = [0, 0]
    let last: Vector3[] = []
    tour(aspect, (places, camera, dolphin) => {
      frames++
      const edge = Math.tan(MathUtils.degToRad(camera.fov / 2)) * aspect
      const reach = -dolphin.clone().applyMatrix4(camera.matrixWorldInverse).z
      const seen = places.map((place) => place.clone().applyMatrix4(camera.matrixWorldInverse))
      seen.forEach(({ x, z }, i) => {
        const [depth, shown] = [-z, Math.abs(x) < edge * -z]
        if (shown) inView++
        expect(places[i].y).toBeLessThan(-1)
        expect(seen[i].length()).toBeGreaterThan(2.2)
        // Nobody swims between the camera and the dolphin.
        if (depth > 0 && depth < reach) expect(Math.abs(x)).toBeGreaterThan(edge * depth * 0.25)
        if (shown && last[i]) expect(places[i].distanceTo(last[i])).toBeLessThan(0.8)
      })
      last = places
    })
    expect(inView / frames).toBeGreaterThan(3)
  })
})

describe('school fish', () => {
  afterEach(() => { census.on = false })

  it('go round something in their way without jerking', () => {
    const [scene, solids] = [new Scene(), new Solids()]
    const fish = new Fish(scene, seeded(2007), floorAt)
    // Draws the fish out of view too, so that the first one is always the same.
    census.on = true
    const mesh = scene.children[0] as InstancedMesh
    const [camera, matrix] = [new PerspectiveCamera(), new Matrix4()]
    const place = () => {
      mesh.getMatrixAt(0, matrix)
      return new Vector3().setFromMatrixPosition(matrix)
    }
    const step = (viewer: Vector3) => {
      sea.time.value += DT
      fish.update(viewer, camera, floorAt, solids, DT)
      return place()
    }
    // Find where a fish is about to be, and put a rock there.
    let at = step(new Vector3())
    const viewer = at.clone().add(new Vector3(0, 12, 0))
    const start = sea.time.value
    for (let frame = 0; frame < 180; frame++) at = step(viewer)
    const rock = at.clone()
    sea.time.value = start
    let last = step(viewer)
    solids.ball(rock.x, rock.y, rock.z, 1.5)
    let [nearest, furthest] = [Infinity, 0]
    for (let frame = 0; frame < 420; frame++) {
      at = step(viewer)
      nearest = Math.min(nearest, at.distanceTo(rock))
      furthest = Math.max(furthest, at.distanceTo(last))
      last = at
    }
    expect(nearest).toBeGreaterThan(1.3)
    expect(nearest).toBeLessThan(4)
    expect(furthest).toBeLessThan(0.4)
  })
})

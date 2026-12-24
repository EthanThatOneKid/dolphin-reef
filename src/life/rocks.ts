import {
  Color, InstancedMesh, MeshStandardMaterial, SphereGeometry, Vector3, type BufferAttribute, type Scene,
} from 'three'
import { painted } from '@/coral'
import { noise } from '@/ground'
import { sandAt } from '@/life/cruiser'
import type { Solids } from '@/solids'

/** Rock is a boulder half as high as it is wide, with its foot in the sand. */
export type Rock = { at: Vector3; size: number }

const TALL = 0.72

/** topOf is how high the top of a rock is over a place, or -Infinity beside it. */
export function topOf({ at, size }: Rock, x: number, z: number): number {
  const share = 1 - ((x - at.x) ** 2 + (z - at.z) ** 2) / (size * size)
  return share > 0 ? at.y + Math.sqrt(share) * size * TALL : -Infinity
}

type Spot = readonly [x: number, z: number, size: number]

/** bareSpot looks for room for a boulder near a place, away from coral and the boulders already chosen. */
function bareSpot([x, z, size]: Spot, taken: readonly Spot[], random: () => number, solids: Solids): Spot {
  for (let i = 0; i < 60; i++) {
    const [angle, away] = [random() * 6.283, i * 0.09]
    const [px, pz] = [x + Math.cos(angle) * away, z + Math.sin(angle) * away]
    const free = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) =>
      !solids.push({ x: px + dx * size, y: sandAt(px, pz) + 0.6, z: pz + dz * size }, 0.8))
    if (free && taken.every(([tx, tz, other]) => Math.hypot(px - tx, pz - tz) > size + other)) return [px, pz, size]
  }
  return [x, z, size]
}

/** newRocks places boulders grown over with pink and violet crusts, near the places asked for. Each is solid. */
export function newRocks(scene: Scene, wanted: readonly Spot[], random: () => number, solids: Solids): Rock[] {
  const spots: Spot[] = []
  for (const spot of wanted) spots.push(bareSpot(spot, spots, random, solids))
  const geometry = new SphereGeometry(1, 22, 14)
  const points = geometry.getAttribute('position') as BufferAttribute
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    const lump = 1 + (noise(x * 2.4 + 7 + y, z * 2.4 + 7) - 0.5) * 0.1
    points.setXYZ(i, x * lump, y * TALL * lump, z * lump)
  }
  geometry.computeVertexNormals()
  const [stone, crust, violet, color] = [new Color('#8d8f86'), new Color('#d9628f'), new Color('#8a5fc4'), new Color()]
  painted(geometry, ({ x, y, z }) => color.copy(stone)
    .lerp(crust, Math.min(1, Math.max(0, noise(x * 2.6 + 20, z * 2.6 + y * 2) * 4 - 2.2)))
    .lerp(violet, Math.min(1, Math.max(0, noise(x * 2.2 + 50, z * 2.2 - y * 2) * 4 - 2.4))))
  const mesh = new InstancedMesh(
    geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), spots.length,
  )
  const holder = new Vector3()
  const rocks = spots.map(([x, z, size]): Rock => ({ at: new Vector3(x, sandAt(x, z) - size * 0.08, z), size }))
  rocks.forEach(({ at, size }, i) => {
    mesh.setMatrixAt(i, mesh.matrix.clone().makeScale(size, size, size).setPosition(holder.copy(at)))
    // Two crossed capsules make the flattened dome.
    for (const [ax, az] of [[size * 0.3, 0], [0, size * 0.3]]) {
      solids.add(
        { a: { x: at.x + ax, y: at.y, z: at.z + az }, b: { x: at.x - ax, y: at.y, z: at.z - az }, radius: size * 0.7 }
      )
    }
  })
  mesh.computeBoundingSphere()
  scene.add(mesh)
  return rocks
}

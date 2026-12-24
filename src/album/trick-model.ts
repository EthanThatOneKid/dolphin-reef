import { ConeGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { TrickCard } from '@/album/tricks'
import { Dolphin } from '@/dolphin'

/** arrow goes most of the way round a ring that faces the z axis. */
function arrow(ring: number, thick: number) {
  const arc = 4.9
  const head = new ConeGeometry(thick * 3, thick * 7, 20).rotateZ(arc + 0.12)
    .translate(Math.cos(arc + 0.12) * ring, Math.sin(arc + 0.12) * ring, 0)
  return mergeGeometries([new TorusGeometry(ring, thick, 12, 72, arc), head])
}

/** trickModel is a dolphin with an arrow round it for every turn: over its head for flips, round its waist for rolls. */
export function trickModel({ flips, rolls }: TrickCard): Group {
  const model = new Group()
  const dolphin = new Dolphin()
  dolphin.pose(0, Math.sign(flips) * 0.45, rolls ? 0.7 : 0, 0.6, 0, 0.2)
  model.add(dolphin.mesh)
  const over = new MeshStandardMaterial({ color: flips > 0 ? '#5fc90f' : '#ff9b21', roughness: 0.25 })
  for (let i = 0; i < Math.abs(flips); i++) {
    const mesh = new Mesh(arrow(1.7 + i * 0.4, 0.1), over)
    // Facing the side, with the opening behind the tail. A frontflip goes the other way round.
    mesh.rotation.set(flips > 0 ? 0 : Math.PI, -Math.PI / 2, 0, 'YXZ')
    model.add(mesh)
  }
  const round = new MeshStandardMaterial({ color: '#12b4ee', roughness: 0.25 })
  for (let i = 0; i < rolls; i++) {
    const mesh = new Mesh(arrow(0.72, 0.075), round)
    mesh.position.z = 0.1 + (i - (rolls - 1) / 2) * 0.62
    // In the dolphin's own space, so it stays round the waist whichever way that points.
    dolphin.mesh.add(mesh)
  }
  return model
}

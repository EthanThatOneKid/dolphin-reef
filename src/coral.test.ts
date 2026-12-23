import { Scene, type InstancedMesh } from 'three'
import { describe, expect, it } from 'vitest'
import { corals } from '@/coral'
import { floorAt, seeded } from '@/ground'
import { Solids, type Solid } from '@/solids'

/** planted builds the gardens and keeps a list of every solid they add. */
function planted() {
  const list: Solid[] = []
  class Listed extends Solids {
    override add(solid: Solid) {
      list.push(solid)
      return super.add(solid)
    }
  }
  const solids = new Listed()
  return { meshes: corals(new Scene(), seeded(2007), solids), solids, list }
}

const triangles = (mesh: InstancedMesh) => mesh.geometry.index!.count / 3

describe('corals', () => {
  const { meshes, solids, list } = planted()

  it('stays light enough for phones', () => {
    expect(Math.max(...meshes.map(triangles))).toBeLessThanOrEqual(1560)
    expect(meshes.reduce((sum, mesh) => sum + triangles(mesh) * mesh.count, 0)).toBeLessThan(1_150_000)
  })

  it('is the same reef every time', () => {
    const again = planted()
    expect(again.list).toEqual(list)
    const places = (from: InstancedMesh[]) => from.map((mesh) => [...mesh.instanceMatrix.array])
    expect(places(again.meshes)).toEqual(places(meshes))
  })

  it('makes firm corals solid, and never the empty water above them', () => {
    expect(list.length).toBeGreaterThan(800)
    for (const { a, b, radius } of list) {
      expect(Math.max(a.y, b.y) + radius).toBeLessThan(-1)
      expect(Math.max(a.y, b.y) + radius - floorAt(a.x, a.z)).toBeLessThan(12)
    }
  })

  it('leaves the first swim clear', () => {
    for (let z = -30; z < 20; z++) expect(solids.push({ x: 0, y: -7, z }, 1)).toBeUndefined()
  })
})

import { InstancedMesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Album, type Shelf } from '@/album/album'
import { CREATURES, PAGES } from '@/album/creatures'
import { Fish } from '@/fish'
import { floorAt, seeded } from '@/ground'
import { newLife } from '@/life/all'
import { Solids } from '@/solids'

function reef() {
  const [scene, random, solids] = [new Scene(), seeded(1), new Solids()]
  new Fish(scene, random, floorAt)
  newLife(scene, random, solids, () => {})
  return scene
}

/** shelf is storage that lasts as long as the test. */
function shelf(): Shelf {
  const kept = new Map<string, string>()
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) }
}

describe('Album', () => {
  it('has one entry for every animal in the reef, and no others', () => {
    const living = new Set(reef().children.map(({ name }) => name).filter(Boolean))
    expect([...living].sort()).toEqual([...CREATURES.keys()].sort())
    expect(PAGES.flatMap(({ creatures }) => creatures)).toHaveLength(CREATURES.size)
  })

  it('counts a creature once, when it is close and in view, and remembers it', () => {
    const [scene, kept] = [reef(), shelf()]
    const mesh = scene.children.find(({ name }) => name === 'nautilus') as InstancedMesh
    for (const child of scene.children) if (child instanceof InstancedMesh) child.count = 0
    mesh.count = 1
    mesh.visible = true
    const matrix = mesh.matrix.clone().makeTranslation(0, -10, 0)
    mesh.setMatrixAt(0, matrix)
    const camera = new PerspectiveCamera(60, 1.7, 0.1, 900)
    const album = new Album(scene, kept)
    const met: string[] = []
    album.onFind = ({ id }) => met.push(id)
    const watch = (from: Vector3, toward: Vector3) => {
      camera.position.copy(from)
      camera.lookAt(toward)
      camera.updateMatrixWorld()
      for (let frame = 0; frame < 120; frame++) album.look(from, camera)
    }
    const nautilus = new Vector3(0, -10, 0)
    watch(new Vector3(0, -10, 30), nautilus)
    watch(new Vector3(0, -10, 6), new Vector3(0, -10, 20))
    expect(met).toEqual([])
    watch(new Vector3(0, -10, 6), nautilus)
    expect(met).toEqual(['nautilus'])
    expect([...new Album(scene, kept).found]).toEqual(['nautilus'])
  })

  it('starts empty when storage holds nonsense', () => {
    expect(new Album(new Scene(), { getItem: () => '{"a"', setItem() {} }).found.size).toBe(0)
    expect(new Album(new Scene(), { getItem: () => '["dragon"]', setItem() {} }).found.size).toBe(0)
  })
})

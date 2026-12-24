import { InstancedMesh, Matrix4, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { CREATURES, PAGES, type Creature, type Page } from '@/album/creatures'

/** Looks at this many species in each frame. All of them get their turn about twice a second. */
const EACH_FRAME = 2

/** Album remembers which creatures have been met in this world. */
export class Album {
  found = new Set<string>()
  /** onFind is called for each new creature, with its page if that is now complete. */
  onFind?: (creature: Creature, finished?: Page) => void
  #species: InstancedMesh[]
  #next = 0
  /** Something has to be in view twice running, so nothing counts at a glance. */
  #glimpsed = new Set<InstancedMesh>()

  constructor(scene: Scene, found: Iterable<string> = []) {
    this.#species = scene.children.filter((child): child is InstancedMesh =>
      child instanceof InstancedMesh && CREATURES.has(child.name))
    for (const id of found) if (CREATURES.has(id)) this.found.add(id)
  }

  /** missing is the meshes of the creatures that have not been met yet. */
  get missing(): InstancedMesh[] {
    return this.#species.filter(({ name }) => !this.found.has(name))
  }

  /** model is the mesh that draws a creature. */
  model(id: string): InstancedMesh | undefined {
    return this.#species.find(({ name }) => name === id)
  }

  /** each visits every animal in the scene: the middle of its body, its size and the mesh that draws it. */
  each(visit: (id: string, at: Vector3, size: number, mesh: InstancedMesh) => void, only?: InstancedMesh) {
    for (const mesh of only ? [only] : this.#species) {
      if (!mesh.visible) continue
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      const { center, radius } = mesh.geometry.boundingSphere!
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        visit(mesh.name, middle.copy(center).applyMatrix4(matrix), radius * matrix.getMaxScaleOnAxis(), mesh)
      }
    }
  }

  /** look checks whether the dolphin is now close to something new that is also on screen. */
  look(dolphin: Vector3, camera: PerspectiveCamera) {
    for (let i = 0; i < EACH_FRAME; i++) {
      const mesh = this.#species[this.#next = (this.#next + 1) % this.#species.length]
      if (this.found.has(mesh.name)) continue
      if (!this.#meets(mesh, dolphin, camera)) this.#glimpsed.delete(mesh)
      else if (this.#glimpsed.has(mesh)) this.#find(CREATURES.get(mesh.name)!)
      else this.#glimpsed.add(mesh)
    }
  }

  #meets(mesh: InstancedMesh, dolphin: Vector3, camera: PerspectiveCamera): boolean {
    if (!mesh.visible) return false
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    const { array } = mesh.instanceMatrix
    for (let i = 0; i < mesh.count; i++) {
      at.fromArray(array, i * 16 + 12)
      const scale = Math.hypot(array[i * 16], array[i * 16 + 1], array[i * 16 + 2])
      // Big animals count from further off.
      const reach = 8 + mesh.geometry.boundingSphere!.radius * scale * 2
      if (at.distanceToSquared(dolphin) > reach * reach) continue
      // The surface hides what is on its other side.
      if (Math.abs(at.y) > 1 && at.y > 0 !== camera.position.y > 0) continue
      at.project(camera)
      if (at.z < 1 && Math.abs(at.x) < 0.85 && Math.abs(at.y) < 0.85) return true
    }
    return false
  }

  #find(creature: Creature) {
    this.found.add(creature.id)
    const page = PAGES.find(({ creatures }) => creatures.includes(creature))!
    this.onFind?.(creature, page.creatures.every(({ id }) => this.found.has(id)) ? page : undefined)
  }
}

const [at, middle, matrix] = [new Vector3(), new Vector3(), new Matrix4()]

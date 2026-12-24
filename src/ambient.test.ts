import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Album } from '@/album/album'
import { Ambient } from '@/ambient'
import { Fish } from '@/fish'
import { floorAt, seeded } from '@/ground'
import { CLASSIC, layOut } from '@/layout'
import { newLife } from '@/life/all'
import { census, type Around } from '@/life/kit'
import { Solids } from '@/solids'
import { World } from '@/world'

const pen = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) }
const anyPen = new Proxy(pen, { get: (known, key) => Reflect.get(known, key) ?? (() => {}) })
vi.stubGlobal('document', { createElement: () => ({ getContext: () => anyPen }) })
afterAll(() => vi.unstubAllGlobals())
afterEach(() => {
  census.on = false
  layOut(CLASSIC)
})

describe('Ambient', () => {
  it.each([CLASSIC, 123456])('keeps finding different animals, from good places (seed %d)', (seed) => {
    layOut(seed)
    const [scene, random, solids] = [new Scene(), seeded(seed), new Solids()]
    new World(scene, random, solids)
    const fish = new Fish(scene, random, floorAt)
    const life = newLife(scene, random, solids, () => {})
    const album = new Album(scene)
    const ambient = new Ambient(album, solids)
    const camera = new PerspectiveCamera(60, 1.7, 0.1, 900)
    camera.position.set(0, -5, -38)
    camera.lookAt(0, -6, 0)
    camera.updateMatrixWorld()
    const around: Around = {
      dolphin: new Vector3(), velocity: new Vector3(), camera, solids, time: 0, dt: 1 / 30, splash() {}, puff() {},
    }
    const step = () => {
      around.time += around.dt
      const { x, z } = camera.position
      around.dolphin.set(x, floorAt(x, z) - 20, z)
      fish.update(around.dolphin, camera, floorAt, solids, around.dt, true)
      for (const species of life) species.update(around)
    }
    const met: string[] = []
    let lost = 0
    for (let shot = 0; shot < 14; shot++) {
      census.on = true
      step()
      census.on = false
      const creature = ambient.next(camera, random)
      expect(creature).toBeDefined()
      met.push(creature!.id)
      const start = camera.position.clone()
      expect(solids.push(start, 0.3)).toBeUndefined()
      for (let frame = 0; frame < 60; frame++) {
        step()
        const { x, y, z } = camera.position
        const over = ambient.update(around.dt, camera)
        expect(y).toBeGreaterThan(floorAt(x, z) + 0.4)
        expect(camera.position.distanceTo(new Vector3(x, y, z))).toBeLessThan(2)
        if (over) {
          lost++
          break
        }
      }
    }
    expect(new Set(met).size).toBe(met.length)
    // Now and then one slips away, such as a flying fish.
    expect(lost).toBeLessThan(3)
  }, 60000)
})

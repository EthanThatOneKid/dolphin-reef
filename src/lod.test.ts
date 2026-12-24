import { BoxGeometry, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3, type InstancedMesh } from 'three'
import { describe, expect, it } from 'vitest'
import { chartFloor, floorAt } from '@/ground'
import { CLASSIC, layOut } from '@/layout'
import { census, Herd, living } from '@/life/kit'
import { simpler } from '@/lod'

describe('simpler', () => {
  it('has fewer triangles and the same points', () => {
    const ball = new SphereGeometry(1, 32, 24)
    const far = simpler(ball, 0.3)
    expect(far.index!.count).toBeLessThan(ball.index!.count * 0.4)
    expect(far.index!.count).toBeGreaterThan(100)
    expect(far.getAttribute('position')).toBe(ball.getAttribute('position'))
  })

  it('leaves a shape alone that has nothing to spare', () => {
    expect(simpler(new BoxGeometry(), 0.3).index!.count).toBe(36)
  })
})

describe('a herd with a simpler shape', () => {
  it('draws the far ones with it, except in a census', () => {
    const scene = new Scene()
    const herd = new Herd(scene, new SphereGeometry(1, 16, 12), living(''), 4).simplify(20, 0.3)
    const camera = new PerspectiveCamera()
    const counts = () => {
      herd.begin(camera)
      for (const away of [5, 15, 30]) herd.draw(new Vector3(0, 0, -away), new Quaternion(), 1, [0])
      herd.end()
      return (scene.children as InstancedMesh[]).map(({ count }) => count)
    }
    expect(counts()).toEqual([2, 1])
    census.on = true
    expect(counts()).toEqual([3, 0])
    census.on = false
  })
})

describe('chartFloor', () => {
  it('stays close to the exact height, and is forgotten with the world', () => {
    layOut(CLASSIC)
    const spots = Array.from({ length: 4000 }, (_, i) => [Math.sin(i * 12.9) * 270, Math.cos(i * 7.3) * 270] as const)
    const exact = spots.map(([x, z]) => floorAt(x, z))
    chartFloor()
    const off = spots.map(([x, z], i) => Math.abs(floorAt(x, z) - exact[i]))
    expect(Math.max(...off)).toBeLessThan(0.1)
    layOut(CLASSIC)
    expect(spots.map(([x, z]) => floorAt(x, z))).toEqual(exact)
  })
})

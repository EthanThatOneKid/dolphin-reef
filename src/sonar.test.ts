import { PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { Album } from '@/album/album'
import { census, Herd, living } from '@/life/kit'
import { echoes, onScreen, RANGE, wayTo } from '@/sonar'

const edge = { x: 0.9, y: 0.9 }
const camera = new PerspectiveCamera(60, 1.5, 0.1, 900)
camera.lookAt(0, 0, -1)
camera.updateMatrixWorld()
afterEach(() => void (census.on = false))

describe('onScreen', () => {
  it('leaves what is in view where it is', () => {
    expect(onScreen(new Vector3(0, 0, -20), camera, edge)).toEqual({ x: 0, y: 0 })
    const { x, y, off } = onScreen(new Vector3(4, 3, -20), camera, edge)
    const real = new Vector3(4, 3, -20).project(camera)
    expect([x, y]).toEqual([expect.closeTo(real.x), expect.closeTo(real.y)])
    expect(off).toBeUndefined()
  })

  it('puts the rest on the side to turn to', () => {
    expect(onScreen(new Vector3(50, 0, -5), camera, edge)).toMatchObject({ x: expect.closeTo(0.9), off: 0 })
    expect(onScreen(new Vector3(-50, 0, -5), camera, edge).x).toBeCloseTo(-0.9)
    expect(onScreen(new Vector3(0, 50, -5), camera, edge).y).toBeCloseTo(0.9)
    // Behind, to the right and to the left, also when almost straight behind.
    expect(onScreen(new Vector3(0.5, 1, 30), camera, edge).x).toBeCloseTo(0.9)
    expect(onScreen(new Vector3(-0.5, 1, 30), camera, edge).x).toBeCloseTo(-0.9)
    expect(onScreen(new Vector3(0, 0, 30), camera, edge).x).toBeCloseTo(0.9)
  })
})

it('wayTo tells left from right and ahead from behind', () => {
  expect(wayTo(new Vector3(0, 5, -20), camera)).toEqual({ side: expect.closeTo(0), front: expect.closeTo(1) })
  expect(wayTo(new Vector3(0, 0, 20), camera)).toEqual({ side: expect.closeTo(0), front: expect.closeTo(-1) })
  expect(wayTo(new Vector3(-20, 0, 0), camera)).toEqual({ side: expect.closeTo(-1), front: expect.closeTo(0) })
})

describe('echoes', () => {
  it('hears the nearest of each missing kind, also behind the camera, but not too far off', () => {
    const scene = new Scene()
    const herd = (name: string, ...places: number[]) => {
      const made = new Herd(scene, new SphereGeometry(1, 6, 4), living(''), 4, 200).as(name)
      return () => {
        made.begin(camera)
        for (const z of places) made.draw(new Vector3(0, -3, z), new Quaternion(), 1, [0])
        made.end()
      }
    }
    const herds = [herd('turtle', -60, 40, 45), herd('octopus', 20), herd('sardine', 5), herd('manta-ray', RANGE + 20)]
    const album = new Album(scene, ['sardine'])
    const listen = () => {
      for (const draw of herds) draw()
      return echoes(album, new Vector3()).map(({ creature, distance }) => [creature.id, Math.round(distance)])
    }
    expect(listen()).toEqual([['turtle', 60]])
    census.on = true
    expect(listen()).toEqual([['octopus', 20], ['turtle', 40]])
  })
})

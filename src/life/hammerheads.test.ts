import { Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { seeded } from '@/ground'
import { Hammerheads } from '@/life/hammerheads'
import { newReef, tour, trial } from '@/life/trial'

/** spread is how far the furthest is from the first. */
const spread = (places: Vector3[]) => Math.max(...places.map((at) => at.distanceTo(places[0])))

describe('hammerheads', () => {
  it('keep off the sand, below the surface and on the reef', () => {
    const solids = newReef(seeded(5))
    const { problems } = trial(new Hammerheads(new Scene(), seeded(5)), 180, { solids, highest: -0.9 }, tour, () => {})
    expect(problems).toEqual([])
  })

  it('stay together on the way round, without touching', () => {
    let [widest, closest] = [0, Infinity]
    trial(new Hammerheads(new Scene(), seeded(5)), 150, {}, ({ dolphin }) => { dolphin.set(-100, -5, 60) }, (seen) => {
      const places = seen.map(({ at }) => at)
      widest = Math.max(widest, spread(places))
      places.forEach((at, i) => {
        for (const other of places.slice(i + 1)) closest = Math.min(closest, at.distanceTo(other))
      })
    })
    expect(widest).toBeLessThan(20)
    expect(closest).toBeGreaterThan(1.8)
  })

  it('scatter when a dolphin rushes in, and then form up again', () => {
    let [calm, scattered, after] = [0, 0, 0]
    let middle = new Vector3()
    trial(new Hammerheads(new Scene(), seeded(5)), 60, {}, ({ dolphin, velocity }, frame) => {
      const rush = frame >= 600 && frame < 840
      if (!rush) dolphin.set(-100, -5, 60)
      else if (frame === 600) dolphin.copy(middle).x -= 20
      velocity.copy(middle).sub(dolphin).setLength(rush ? 16 : 0.01)
    }, (seen) => {
      const places = seen.map(({ at }) => at)
      middle = places.reduce((sum, at) => sum.add(at), new Vector3()).divideScalar(places.length)
      calm ||= spread(places)
      scattered = Math.max(scattered, spread(places))
      after = spread(places)
    })
    expect(scattered).toBeGreaterThan(calm + 5)
    expect(after).toBeLessThan(calm + 4)
  })
})

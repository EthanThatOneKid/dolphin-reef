import { Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { seeded } from '@/ground'
import { Sharks } from '@/life/sharks'
import { newReef, tour, trial } from '@/life/trial'

it('sharks keep off the sand, below the surface and on the reef', () => {
  const solids = newReef(seeded(5))
  const { problems } = trial(new Sharks(new Scene(), seeded(5)), 180, { solids, highest: -0.9 }, tour, () => {})
  expect(problems).toEqual([])
})

describe('a tiger shark', () => {
  it('goes round a calm dolphin once, well clear of it, and then leaves', () => {
    const solids = newReef(seeded(6))
    let [nearest, round, last] = [Infinity, 0, 0]
    trial(new Sharks(new Scene(), seeded(6)), 90, { solids }, ({ dolphin }, frame) => {
      if (frame === 0) dolphin.set(30, -10, 14)
    }, (seen, { dolphin }) => {
      const away = seen[0].at.clone().sub(dolphin)
      const bearing = Math.atan2(away.x, away.z)
      if (away.length() < 20 && last) round += Math.atan2(Math.sin(bearing - last), Math.cos(bearing - last))
      last = bearing
      nearest = Math.min(nearest, away.length())
    })
    expect(nearest).toBeGreaterThan(7)
    expect(Math.abs(round)).toBeGreaterThan(4.5)
    expect(Math.abs(round)).toBeLessThan(12)
  })

  it('swings away from a dolphin that rushes at it', () => {
    const solids = newReef(seeded(7))
    let [quickest, outward] = [0, 0]
    let shark: Vector3 | undefined
    trial(new Sharks(new Scene(), seeded(7)), 6, { solids }, ({ dolphin, velocity }, frame) => {
      if (frame === 0) dolphin.set(34, -10, 26)
      else velocity.copy(shark!).sub(dolphin).setLength(shark!.distanceTo(dolphin) > 8 ? 16 : 0.01)
    }, (seen, { dolphin }) => {
      const step = seen[0].at.clone().sub(shark ?? seen[0].at)
      shark = seen[0].at
      quickest = Math.max(quickest, step.length() * 60)
      outward = step.normalize().dot(shark.clone().sub(dolphin).normalize())
    })
    expect(quickest).toBeGreaterThan(5)
    // By the end it swims nearly straight away.
    expect(outward).toBeGreaterThan(0.7)
  })
})

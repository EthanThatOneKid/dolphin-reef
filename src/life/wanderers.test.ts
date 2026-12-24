import { Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Octopuses } from '@/life/octopuses'
import { newReef, tour, trial } from '@/life/trial'
import { Turtles } from '@/life/turtles'
import { Whales } from '@/life/whales'

it('turtles graze on the bottom and come up to breathe', () => {
  const solids = newReef(seeded(8))
  let [low, high] = [0, 0]
  const { problems, log } = trial(new Turtles(new Scene(), seeded(8)), 180, { solids, highest: -0.2 }, tour, (seen) => {
    for (const { at } of seen) {
      if (at.y < floorAt(at.x, at.z) + 0.9) low++
      if (at.y > -0.7) high++
    }
  })
  expect(problems).toEqual([])
  expect(low).toBeGreaterThan(600)
  expect(high).toBeGreaterThan(300)
  expect(log.puffs).toBeGreaterThan(1)
})

it('an octopus rushed at turns white, leaves ink, jets to another rock and fades back into hiding', () => {
  const solids = newReef(seeded(9))
  let at: Vector3 | undefined
  let start: Vector3 | undefined
  let [ink, palest, last] = [0, 0, 1]
  const octopuses = new Octopuses(new Scene(), seeded(9), solids)
  const { problems } = trial(octopuses, 25, { solids, highest: -3, sunk: 0.7 }, ({ dolphin, velocity }, frame) => {
    if (frame === 0) dolphin.set(9, -9, 20)
    else if (at!.distanceTo(start!) < 0.5) velocity.copy(at!).sub(dolphin).setLength(10)
    else velocity.set(0, dolphin.y < -5 ? 8 : 0, 0)
  }, (seen) => {
    // The first one drawn is the nearest, and the ink has no colour of its own.
    const { tint } = seen[0]
    at = seen[0].at
    start ??= at
    ink += seen.filter((one) => !one.tint).length
    palest = Math.max(palest, tint!.g)
    last = tint!.g
  })
  expect(problems).toEqual([])
  expect(ink).toBeGreaterThan(200)
  expect(at!.distanceTo(start!)).toBeGreaterThan(3)
  expect(palest).toBeGreaterThan(0.95)
  expect(last).toBeLessThan(0.45)
})

it('a whale comes up for three blows, dives, and her calf stays beside her', () => {
  const solids = newReef(seeded(10))
  let apart = 0
  const depths: number[] = []
  const whales = new Whales(new Scene(), seeded(10))
  const { problems, log } = trial(whales, 200, { solids, highest: 0.2, quickest: 0.25 }, tour, (seen) => {
    apart = Math.max(apart, seen[0].at.distanceTo(seen[1].at))
    depths.push(seen[0].at.y)
  })
  expect(problems).toEqual([])
  expect(Math.max(...depths)).toBeGreaterThan(-1.4)
  expect(Math.min(...depths)).toBeLessThan(-10)
  // Two breathers, at least one round each of three blows of five bursts.
  expect(log.splashes.length).toBeGreaterThanOrEqual(30)
  expect(apart).toBeLessThan(18)
})

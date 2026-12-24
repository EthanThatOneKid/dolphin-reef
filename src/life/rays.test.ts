import { Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { seeded } from '@/ground'
import { CownoseRays } from '@/life/cownose-rays'
import { sandAt } from '@/life/cruiser'
import { EagleRays } from '@/life/eagle-rays'
import { Mantas } from '@/life/mantas'
import { Stingrays } from '@/life/stingrays'
import { newReef, tour, trial } from '@/life/trial'

const UP = new Vector3(0, 1, 0)

it('mantas loop on their backs to feed, with their scoops open, and stay below', () => {
  const solids = newReef(seeded(1))
  let [upsideDown, open] = [0, 0]
  const { problems } = trial(new Mantas(new Scene(), seeded(1), solids), 150, { solids, highest: -1 }, tour, (seen) => {
    for (const { turn, mood } of seen) {
      if (UP.clone().applyQuaternion(turn).y > -0.8) continue
      upsideDown++
      if (mood[3]! > 0.8) open++
    }
  })
  expect(problems).toEqual([])
  expect(upsideDown).toBeGreaterThan(100)
  expect(open).toBe(upsideDown)
})

it('eagle rays fly in formation, and now and then one leaps clear of the water', () => {
  const solids = newReef(seeded(2))
  let [air, highest] = [0, 0]
  const nearest: number[] = []
  const { problems, log } = trial(new EagleRays(new Scene(), seeded(2)), 150, { solids, highest: 7 }, tour, (seen) => {
    for (const { at } of seen) {
      if (at.y > 0) air++
      highest = Math.max(highest, at.y)
    }
    nearest.push(Math.min(...seen.slice(1, 5).map(({ at }) => at.distanceTo(seen[0].at))))
  })
  expect(problems).toEqual([])
  expect(air).toBeGreaterThan(60)
  expect(highest).toBeGreaterThan(1.5)
  expect(log.splashes.length).toBeGreaterThan(1)
  // Loose, but together: most of the time the leader has company within a few wing spans.
  expect(nearest.sort((a, b) => a - b)[nearest.length >> 1]).toBeLessThan(8)
})

it('cownose rays keep to a flat school', () => {
  const solids = newReef(seeded(3))
  let [flat, long] = [0, 0]
  const { problems } = trial(new CownoseRays(new Scene(), seeded(3)), 90, { solids, highest: -1 }, tour, (seen) => {
    const spread = (key: 'x' | 'y' | 'z') => {
      const places = seen.map(({ at }) => at[key])
      return Math.max(...places) - Math.min(...places)
    }
    flat = Math.max(flat, spread('y'))
    long = Math.max(long, Math.hypot(spread('x'), spread('z')))
  })
  expect(problems).toEqual([])
  expect(long).toBeLessThan(45)
  expect(flat).toBeLessThan(14)
})

it('a stingray rests under the sand, bursts out when something comes close, and digs in again', () => {
  const solids = newReef(seeded(4))
  let [ray, start]: (Vector3 | undefined)[] = []
  let furthest = 0
  let end = { lift: 9, ripple: 9 }
  const rays = new Stingrays(new Scene(), seeded(4), solids)
  const { problems, log } = trial(rays, 40, { solids, highest: -4, sunk: 1.4 }, ({ dolphin, velocity }, frame) => {
    if (frame === 0) dolphin.set(6, -8, -14)
    // Dive at it until it flees, then go back up.
    else if (ray!.distanceTo(start!) < 1) velocity.copy(ray!).sub(dolphin).setLength(9)
    else velocity.set(0, dolphin.y < -4 ? 6 : 0, 0)
  }, ([{ at, mood }]) => {
    ray = at
    start ??= at
    furthest = Math.max(furthest, at.distanceTo(start))
    end = { lift: at.y - sandAt(at.x, at.z), ripple: mood[1]! }
  })
  expect(problems).toEqual([])
  expect(log.puffs).toBeGreaterThan(0)
  expect(furthest).toBeGreaterThan(6)
  expect(end.lift).toBeLessThan(-0.1)
  expect(end.ripple).toBeLessThan(0.05)
})

import { Scene } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Jellies, pulseAt } from '@/life/jellies'
import { Limits, watch } from '@/life/watch'
import { Solids } from '@/solids'

const newJellies = () => new Jellies(new Scene(), seeded(1), new Solids())

beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(seeded(2)))
afterEach(() => vi.restoreAllMocks())

describe('a pulse', () => {
  it('closes quickly, opens slowly and never jumps', () => {
    let [closing, step] = [0, 0]
    for (let i = 0; i < 1000; i++) {
      const change = pulseAt((i + 1) / 1000) - pulseAt(i / 1000)
      if (change > 0) closing++
      step = Math.max(step, Math.abs(change))
    }
    expect(closing).toBeLessThan(350)
    expect(step).toBeLessThan(0.01)
  })
})

describe('Jellies', () => {
  it('speed up only while closing, and stay between the floor and the surface', () => {
    const jellies = newJellies()
    const all = jellies.kinds.flatMap((kind) => kind.jellies)
    const [moon, limits] = [all[0], new Limits()]
    let [gain, loss, squeeze, speed, lowest] = [0, 0, moon.squeeze, 0, Infinity]
    watch(jellies, 90, () => {
      const change = moon.velocity.dot(moon.axis) - speed
      if (moon.squeeze > squeeze) gain += change
      else loss += change
      ;[squeeze, speed] = [moon.squeeze, speed + change]
      limits.see(all.map(({ at }) => at))
      for (const { at, size, habits } of all) lowest = Math.min(lowest, at.y - habits.hang * size - floorAt(at.x, at.z))
    })
    expect(gain).toBeGreaterThan(5)
    expect(loss).toBeLessThan(-5)
    expect(limits.fastest).toBeLessThan(3)
    expect(limits.highest).toBeLessThan(-1.5)
    expect(lowest).toBeGreaterThan(0)
  })

  it('are pushed out of the way of a passing dolphin, and the bloom stays together', () => {
    const jellies = newJellies()
    const bloom = jellies.kinds[0].jellies.slice(0, 28)
    let [nearest, shaken] = [Infinity, 0]
    watch(jellies, 60, ({ dolphin }) => {
      for (const { at, jolt } of bloom) {
        nearest = Math.min(nearest, at.distanceTo(dolphin))
        shaken = Math.max(shaken, jolt)
      }
    }, ({ dolphin, velocity, time }) => {
      if (time < 0.02) dolphin.set(26, -8.5, -20)
      velocity.set(0, 0, time < 8 ? 9.5 : 0)
    })
    expect(shaken).toBeGreaterThan(0.5)
    expect(nearest).toBeGreaterThan(0.8)
    for (const { at, home } of bloom) expect(Math.hypot(at.x - home.x, at.z - home.z)).toBeLessThan(18)
  })

  it('include lion\'s manes that swim up and then sink with their tentacles spread', () => {
    const jellies = newJellies()
    const lion = jellies.kinds[2].jellies[0]
    const seen = new Set<boolean>()
    let widest = 0
    watch(jellies, 120, () => {
      seen.add(lion.fishing)
      widest = Math.max(widest, lion.flare)
    })
    expect(seen.size).toBe(2)
    expect(widest).toBeGreaterThan(0.9)
  })
})

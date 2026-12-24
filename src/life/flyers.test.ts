import { Scene, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { FlyingFish } from '@/life/flyers'
import { Limits, watch } from '@/life/watch'
import { Solids } from '@/solids'

const newFish = () => new FlyingFish(new Scene(), seeded(1), new Solids())

beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(seeded(2)))
afterEach(() => vi.restoreAllMocks())

describe('FlyingFish', () => {
  it('burst out one after another when a dolphin rushes in, glide far and low, and drop back', () => {
    const fish = newFish()
    const [school] = fish.schools
    const [limits, stages, takeoffs] = [new Limits(), new Set<string>(), new Map<number, number>()]
    const from = new Vector3()
    let longest = 0
    watch(fish, 24, ({ time }) => {
      limits.see(school.members.map(({ at }) => at))
      school.members.forEach(({ stage, at }, i) => {
        stages.add(stage)
        if (stage === 'glide' && !takeoffs.has(i)) {
          takeoffs.set(i, time)
          if (i === 0) from.copy(at)
        }
        if (i === 0 && at.y > 0 && takeoffs.has(0)) longest = Math.max(longest, at.distanceTo(from))
      })
    }, ({ dolphin, velocity, time }) => {
      if (time < 0.02) dolphin.copy(school.at).add(new Vector3(0, -2, -24))
      velocity.set(0, 0, time < 3 ? 15 : 0)
    })
    const times = [...takeoffs.values()].sort((one, other) => one - other)
    expect(times.length).toBe(school.members.length)
    expect(times.at(-1)! - times[0]).toBeGreaterThan(0.8)
    expect([...stages].sort()).toEqual(['dive', 'glide', 'rush', 'swim', 'taxi'])
    expect(longest).toBeGreaterThan(25)
    expect(limits.highest).toBeGreaterThan(1)
    expect(limits.highest).toBeLessThan(4)
    expect(limits.fastest).toBeLessThan(17.5)
    for (const { stage, at, wings } of school.members) {
      expect(stage).toBe('swim')
      expect(at.y).toBeLessThan(-0.6)
      expect(wings).toBeLessThan(0.05)
    }
  })

  it('ignore a dolphin that drifts by', () => {
    const fish = newFish()
    const [school] = fish.schools
    let flew = false
    watch(fish, 15, () => void (flew ||= school.flying), ({ dolphin, velocity, time }) => {
      if (time < 0.02) dolphin.copy(school.at).add(new Vector3(0, -3, -10))
      velocity.set(0, 0, 1.5)
    })
    expect(flew).toBe(false)
  })

  it('fly by themselves now and then, and never over land or off the reef', () => {
    const fish = newFish()
    const limits = new Limits()
    let [flights, clearance] = [0, Infinity]
    const before = fish.schools.map(() => false)
    watch(fish, 280, () => {
      fish.schools.forEach(({ flying }, i) => {
        if (flying && !before[i]) flights++
        before[i] = flying
      })
      const places = fish.schools.flatMap(({ members }) => members.map(({ at }) => at))
      limits.see(places)
      for (const { x, y, z } of places) clearance = Math.min(clearance, y - floorAt(x, z))
    })
    expect(flights).toBeGreaterThan(5)
    expect(clearance).toBeGreaterThan(0.2)
    expect(limits.furthest).toBeLessThan(185)
  })
})

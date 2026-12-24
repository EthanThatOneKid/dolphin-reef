import { Scene, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { floorAt, seeded } from '@/ground'
import type { Flock } from '@/life/flock'
import { Shoals } from '@/life/shoals'
import { Limits, watch } from '@/life/watch'
import { Solids } from '@/solids'

const newShoals = () => new Shoals(new Scene(), seeded(1), new Solids())
const places = ({ at, habits }: Flock) =>
  Array.from({ length: habits.count }, (_, i) => new Vector3().fromArray(at, i * 3))
const spread = (flock: Flock) =>
  places(flock).reduce((sum, at) => sum + at.distanceTo(flock.centre), 0) / flock.habits.count

/** How alike nearby fish are heading: 1 is all the same way, 0 is no agreement. */
function agreement({ at, look, habits }: Flock) {
  let [sum, pairs] = [0, 0]
  for (let a = 0; a < habits.count * 3; a += 3) {
    for (let b = a + 3; b < habits.count * 3; b += 3) {
      if (Math.hypot(at[a] - at[b], at[a + 1] - at[b + 1], at[a + 2] - at[b + 2]) > habits.see) continue
      sum += look[a] * look[b] + look[a + 1] * look[b + 1] + look[a + 2] * look[b + 2]
      pairs++
    }
  }
  return sum / pairs
}

beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(seeded(2)))
afterEach(() => vi.restoreAllMocks())

describe('Shoals', () => {
  it('keep together, keep apart and head the same way as their neighbours', () => {
    const shoals = newShoals()
    const flocks = Object.values(shoals.schools).map(([{ flock }]) => flock)
    const limits = flocks.map(() => new Limits())
    let lowest = Infinity
    let frame = 0
    watch(shoals, 40, () => {
      if (frame++ % 4) return
      flocks.forEach((flock, i) => {
        const all = places(flock)
        limits[i].see(all)
        for (const { x, y, z } of all) lowest = Math.min(lowest, y - floorAt(x, z))
      })
    })
    expect(lowest).toBeGreaterThan(0.6)
    flocks.forEach((flock, i) => {
      // Four frames pass between looks.
      expect(limits[i].fastest / 4).toBeLessThan(flock.habits.fast + 0.1)
      expect(limits[i].highest).toBeLessThan(-0.7)
      expect(spread(flock)).toBeLessThan(flock.radius * 1.8)
    })
    // Barracuda see right across their wheel, to where the others swim the opposite way.
    for (const kind of ['sardine', 'yellowtail'] as const) {
      expect(agreement(shoals.schools[kind][0].flock)).toBeGreaterThan(0.6)
    }
  })

  it('sardines part round a charging dolphin and close again behind it', () => {
    const shoals = newShoals()
    const { flock } = shoals.schools.sardine[0]
    let [nearest, alarm, before] = [Infinity, 0, 0]
    watch(shoals, 24, ({ dolphin, time }) => {
      if (time < 6) before = spread(flock)
      alarm = Math.max(alarm, flock.alarm)
      for (const at of places(flock)) nearest = Math.min(nearest, at.distanceTo(dolphin))
    }, ({ dolphin, velocity, time }) => {
      if (time < 6) dolphin.copy(flock.centre).add(new Vector3(0, 0, -30))
      velocity.set(0, 0, time > 6 && time < 11 ? 14 : 0)
    })
    expect(alarm).toBeGreaterThan(0.3)
    expect(nearest).toBeGreaterThan(0.9)
    expect(flock.alarm).toBeLessThan(0.1)
    expect(spread(flock)).toBeLessThan(before * 1.5)
  })

  it('yellowtail fall in beside a cruising dolphin', () => {
    const shoals = newShoals()
    const [school] = shoals.schools.yellowtail
    let beside = 0
    watch(shoals, 14, ({ dolphin }) => {
      if (school.mode === 'escort' && school.flock.centre.distanceTo(dolphin) < 10) beside++
    }, ({ dolphin, velocity, time }) => {
      if (time < 0.02) dolphin.copy(school.flock.centre).add(new Vector3(9, 0, -9))
      velocity.set(0, 0, 8)
    })
    expect(beside).toBeGreaterThan(180)
  })
})

describe('Squids', () => {
  it('hang in a line, and jet off tail first when rushed', () => {
    const shoals = newShoals()
    const [squad] = shoals.squids.squads
    const limits = new Limits()
    let [backward, line] = [0, 0]
    watch(shoals, 24, ({ time }) => {
      limits.see(squad.members.map(({ at }) => at))
      if (time < 8) line = squad.members[0].at.distanceTo(squad.members.at(-1)!.at)
      for (const { yaw, velocity } of squad.members) {
        backward = Math.max(backward, -(Math.sin(yaw) * velocity.x + Math.cos(yaw) * velocity.z))
      }
    }, ({ dolphin, velocity, time }) => {
      if (time < 8) dolphin.copy(squad.at).add(new Vector3(24, 0, 0))
      velocity.set(time > 8 && time < 10 ? -12 : 0, 0, 0)
    })
    expect(line).toBeGreaterThan(7)
    expect(line).toBeLessThan(9)
    expect(backward).toBeGreaterThan(5)
    expect(limits.fastest).toBeLessThan(13.1)
    expect(limits.highest).toBeLessThan(-1)
  })
})

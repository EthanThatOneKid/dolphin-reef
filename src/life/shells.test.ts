import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Shells } from '@/life/shells'
import { Solids } from '@/solids'

const DT = 1 / 60

function start() {
  const solids = new Solids()
  const life = new Shells(new Scene(), seeded(3), solids)
  const around = {
    dolphin: new Vector3(0, 99, 0), velocity: new Vector3(), camera: new PerspectiveCamera(), solids, time: 0, dt: DT,
    splash() {}, puff() {},
  }
  const run = (seconds: number, look: () => void = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      around.time += DT
      life.update(around)
      look()
    }
  }
  return { life, around, run, solids }
}

describe('giant clams', () => {
  it('snap shut for a passing dolphin and open slowly', () => {
    const { life, around, run } = start()
    const clam = life.clams.clams[0]
    around.velocity.set(9.5, 0, 0)
    around.dolphin.copy(clam.at).add(new Vector3(0, 3, 0))
    run(1)
    expect(clam.shut).toBeGreaterThan(0.95)
    around.dolphin.x += 20
    run(4)
    expect(clam.shut).toBeGreaterThan(0.9)
    let last = clam.shut
    run(12, () => {
      expect(last - clam.shut).toBeLessThan(0.01)
      last = clam.shut
    })
    expect(clam.shut).toBe(0)
  })

  it('are solid', () => {
    const { life, solids } = start()
    for (const { at, size } of life.clams.clams) {
      expect(solids.push(at.clone().setY(at.y + 0.5 * size), 0.5)).toBeDefined()
    }
  })
})

describe('scallops', () => {
  it('jump up, zigzag off and settle on the sand again', () => {
    const { life, around, run } = start()
    const one = life.scallops.scallops[0]
    run(1)
    around.dolphin.copy(one.at).add(new Vector3(-1, 1.5, 0))
    around.velocity.set(9.5, 0, 0)
    const from = one.at.clone()
    let [highest, turns, side] = [0, 0, 0]
    let last = one.at.clone()
    run(26, () => {
      if (around.time > 2.5) around.dolphin.y = 30
      highest = Math.max(highest, one.at.y - from.y)
      if (one.mode === 'swim' && one.way !== side) [turns, side] = [turns + 1, one.way]
      expect(one.at.distanceTo(last)).toBeLessThan(0.2)
      expect(one.at.y).toBeGreaterThanOrEqual(floorAt(one.at.x, one.at.z))
      last = one.at.clone()
    })
    expect(highest).toBeGreaterThan(0.6)
    expect(turns).toBeGreaterThan(1)
    expect(one.mode).toBe('rest')
    expect(one.at.distanceTo(from)).toBeGreaterThan(1)
    expect(one.at.y - floorAt(one.at.x, one.at.z)).toBeLessThan(0.3)
  })

  it('do not wander off, however often they are chased', () => {
    const { life, around, run } = start()
    const one = life.scallops.scallops[0]
    around.velocity.set(9.5, 0, 0)
    run(120, () => {
      around.dolphin.copy(one.at)
      around.dolphin.x += 2
      expect(one.at.distanceTo(one.home)).toBeLessThan(12)
      expect(one.at.y).toBeLessThan(-1)
    })
  })
})

import { PerspectiveCamera, Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { Hoops } from '@/hoops'
import { rampPoint } from '@/ramps'
import { Solids } from '@/solids'
import { newSwimmer, swim } from '@/swim'

const spot = { x: 10, y: 3, z: 5, yaw: Math.PI / 2 }

describe('Hoops', () => {
  it('counts a pass through the middle once, from either side', () => {
    const hoops = new Hoops(new Scene(), [spot], new Solids())
    expect(hoops.pass({ x: 9, y: 3, z: 5 }, { x: 11, y: 3, z: 5 })).toBe(spot)
    expect(hoops.pass({ x: 11, y: 3, z: 5 }, { x: 9, y: 3, z: 5 })).toBeUndefined()
    hoops.update(2, new PerspectiveCamera())
    expect(hoops.pass({ x: 11, y: 3, z: 5 }, { x: 9, y: 3, z: 5 })).toBe(spot)
  })

  it('ignores a miss and swimming alongside', () => {
    const hoops = new Hoops(new Scene(), [spot], new Solids())
    expect(hoops.pass({ x: 9, y: 7, z: 5 }, { x: 11, y: 7, z: 5 })).toBeUndefined()
    expect(hoops.pass({ x: 9, y: 3, z: 4 }, { x: 9, y: 3, z: 6 })).toBeUndefined()
  })

  it.each([['green', 3.4, 0], ['green', 3.4, 1], ['gold', 10.5, 0], ['gold', 10.5, 1]])(
    'has ramps that lead a sprint through a %s one (height %d, momentum %d)', (_, y, momentum) => {
      for (const side of [1, -1]) {
        const [solids, high] = [new Solids(), { x: 10, y, z: 5, yaw: 0.8 }]
        const hoops = new Hoops(new Scene(), [high], solids)
        const s = { ...newSwimmer(), ...rampPoint(high, side, 13), yaw: 0.8 + (side < 0 ? Math.PI : 0), pitch: 1.1 }
        Object.assign(s, { vx: Math.sin(s.yaw) * 6, vy: 12, vz: Math.cos(s.yaw) * 6 })
        let through
        for (let i = 0; i < 240 && !through; i++) {
          if (!s.airborne) s.momentum = momentum
          const from = { ...s }
          swim(s, { turn: 0, climb: s.airborne ? 0 : 1 }, true, 1 / 60, () => -40, solids)
          through = hoops.pass(from, s)
        }
        expect(through).toBe(high)
      }
    })

  it('helps a near miss through the middle, and leaves other leaps alone', () => {
    const hoops = new Hoops(new Scene(), [{ x: 0, y: 3.4, z: 8, yaw: 0 }], new Solids())
    const [from, speed] = [{ x: 1.5, y: 0, z: 0 }, { x: 0, y: 9, z: 8 }]
    const help = hoops.help(from, speed)!
    const time = 8 / (speed.z + help.z)
    expect(from.x + help.x * time).toBeCloseTo(0)
    expect((speed.y + help.y) * time - 7 * time * time).toBeCloseTo(3.4)
    expect(hoops.help({ x: 14, y: 0, z: 0 }, speed)).toBeUndefined()
    expect(hoops.help(from, { x: 0, y: 9, z: -8 })).toBeUndefined()
  })

  it('has a solid rim and an open middle', () => {
    const solids = new Solids()
    new Hoops(new Scene(), [spot], solids)
    expect(solids.push({ x: 10, y: 3, z: 5 }, 0.45)).toBeUndefined()
    expect(solids.push({ x: 10, y: 5.6, z: 5 }, 0.45)).toBeDefined()
  })
})

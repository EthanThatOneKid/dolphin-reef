import { Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { Hoops } from '@/hoops'
import { Solids } from '@/solids'

const spot = { x: 10, y: 3, z: 5, yaw: Math.PI / 2 }

describe('Hoops', () => {
  it('counts a pass through the middle once, from either side', () => {
    const hoops = new Hoops(new Scene(), [spot], new Solids())
    expect(hoops.pass({ x: 9, y: 3, z: 5 }, { x: 11, y: 3, z: 5 })).toBe(spot)
    expect(hoops.pass({ x: 11, y: 3, z: 5 }, { x: 9, y: 3, z: 5 })).toBeUndefined()
    hoops.update(2)
    expect(hoops.pass({ x: 11, y: 3, z: 5 }, { x: 9, y: 3, z: 5 })).toBe(spot)
  })

  it('ignores a miss and swimming alongside', () => {
    const hoops = new Hoops(new Scene(), [spot], new Solids())
    expect(hoops.pass({ x: 9, y: 7, z: 5 }, { x: 11, y: 7, z: 5 })).toBeUndefined()
    expect(hoops.pass({ x: 9, y: 3, z: 4 }, { x: 9, y: 3, z: 6 })).toBeUndefined()
  })

  it('has a solid rim and an open middle', () => {
    const solids = new Solids()
    new Hoops(new Scene(), [spot], solids)
    expect(solids.push({ x: 10, y: 3, z: 5 }, 0.45)).toBeUndefined()
    expect(solids.push({ x: 10, y: 5.6, z: 5 }, 0.45)).toBeDefined()
  })
})

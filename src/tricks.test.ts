import { describe, expect, it } from 'vitest'
import { nameTrick } from '@/tricks'

const name = (flips: number, rolls: number) => nameTrick(flips, rolls, 5)?.name
const points = (flips: number, rolls: number, peak = 5) => nameTrick(flips, rolls, peak)!.points

describe('nameTrick', () => {
  it('names flips, rolls and both', () => {
    expect(name(1, 0)).toBe('Backflip')
    expect(name(-2, 0)).toBe('Double frontflip')
    expect(name(3, 0)).toBe('Triple backflip')
    expect(name(0, -1)).toBe('Barrel roll')
    expect(name(1, 1)).toBe('Backflip with a barrel roll')
    expect(name(-1, 2)).toBe('Frontflip with a double barrel roll')
    expect(name(5, 0)).toBe('5x backflip')
  })

  it('gives nothing for no whole turn', () => {
    expect(nameTrick(0, 0, 20)).toBeUndefined()
  })

  it('pays more for more turns, both kinds at once, and height', () => {
    expect(points(2, 0, 0)).toBeGreaterThan(2 * points(1, 0, 0))
    expect(points(1, 1, 0)).toBeGreaterThan(points(1, 0, 0) + points(0, 1, 0))
    expect(points(1, 0, 14)).toBeGreaterThan(points(1, 0, 3))
    expect(points(-1, 0)).toBe(points(1, 0))
    expect(points(2, 1, 7.3) % 10).toBe(0)
  })
})

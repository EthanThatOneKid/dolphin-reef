import { describe, expect, it } from 'vitest'
import { Sharpness } from '@/sharpness'

/** play feeds it some seconds of frames and returns every resolution it went through. */
function play(sharpness: Sharpness, seconds: number, frame: () => number) {
  const seen = [sharpness.value]
  for (let t = 0, dt = 0; t < seconds; t += dt) {
    dt = frame()
    if (sharpness.frame(dt)) seen.push(sharpness.value)
  }
  return seen
}

describe('Sharpness', () => {
  it('shrugs off freezes', () => {
    const sharpness = new Sharpness(1.5)
    let n = 0
    expect(play(sharpness, 60, () => ++n % 200 === 0 ? 2.5 : n % 50 === 0 ? 0.2 : 1 / 60)).toEqual([1.5])
  })

  it('goes down within a few seconds when everything is slow, but not below the least', () => {
    const sharpness = new Sharpness(1.5)
    play(sharpness, 4, () => 1 / 25)
    expect(sharpness.value).toBeLessThan(1.5)
    play(sharpness, 60, () => 1 / 25)
    expect(sharpness.value).toBe(0.5)
  })

  it('is sharp again within 15 seconds of a bad spell', () => {
    const sharpness = new Sharpness(1.5)
    play(sharpness, 20, () => 0.12)
    expect(sharpness.value).toBe(0.5)
    play(sharpness, 15, () => 1 / 60)
    expect(sharpness.value).toBe(1.5)
  })

  it('seldom changes on graphics that can only just not manage', () => {
    const sharpness = new Sharpness(1.5)
    play(sharpness, 30, () => sharpness.value > 1.1 ? 1 / 38 : 1 / 60)
    const changes = play(sharpness, 60, () => sharpness.value > 1.1 ? 1 / 38 : 1 / 60).length - 1
    expect(changes).toBeLessThanOrEqual(8)
  })
})

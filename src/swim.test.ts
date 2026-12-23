import { describe, expect, it } from 'vitest'
import { tiltFromGravity } from '@/tilt'
import { leanOnScreen, newSwimmer, REACH, steerFromTilt, swim } from '@/swim'

const deep = () => -30
const still = { turn: 0, climb: 0 }

/** held gives the tilt of a device turned clockwise and leaned back, starting from upright. */
function held(turn: number, lean: number) {
  const [t, l] = [turn * Math.PI / 180, lean * Math.PI / 180]
  return tiltFromGravity(-Math.sin(t) * Math.cos(l) * 9.8, Math.cos(t) * Math.cos(l) * 9.8, Math.sin(l) * 9.8)!
}

describe('steerFromTilt', () => {
  it('goes straight at the level lean', () => {
    const steering = steerFromTilt(held(0, 40), 0, 40)
    expect(steering.turn).toBeCloseTo(0)
    expect(steering.climb).toBeCloseTo(0)
  })

  it('turns right when turned clockwise and rises when the top comes closer', () => {
    expect(steerFromTilt(held(20, 0), 0, 0).turn).toBeGreaterThan(0.5)
    expect(steerFromTilt(held(-20, 0), 0, 0).turn).toBeLessThan(-0.5)
    expect(steerFromTilt(held(0, 25), 0, 40).climb).toBeGreaterThan(0.5)
    expect(steerFromTilt(held(0, 55), 0, 40).climb).toBeLessThan(-0.5)
  })

  it('gives both at once', () => {
    const steering = steerFromTilt(held(20, 20), 0, 40)
    expect(steering.turn).toBeGreaterThan(0.4)
    expect(steering.climb).toBeGreaterThan(0.5)
  })

  it('stays the same when the picture has flipped with the device', () => {
    // A phone turned counterclockwise into landscape reports a screen angle of 90.
    const steering = steerFromTilt(held(-90 + 20, 30), 90, leanOnScreen(held(-90, 30), 90))
    expect(steering.turn).toBeGreaterThan(0.4)
    expect(Math.abs(steering.climb)).toBeLessThan(0.15)
  })
})

describe('swim', () => {
  it('turns toward screen right, which is -x when facing +z', () => {
    const s = newSwimmer()
    for (let i = 0; i < 60; i++) swim(s, { turn: 1, climb: 0 }, false, 1 / 60, deep)
    expect(s.x).toBeLessThan(-1)
    expect(s.y).toBeCloseTo(-7)
  })

  it('leaps from a fast climb and comes back down', () => {
    const s = newSwimmer()
    const events = []
    let top = 0
    for (let i = 0; i < 300; i++) {
      const event = swim(s, { turn: 0, climb: events.length ? -0.5 : 1 }, true, 1 / 60, deep)
      if (event) events.push(event)
      top = Math.max(top, s.y)
    }
    expect(events).toEqual(['leap', 'dive'])
    expect(top).toBeGreaterThan(4)
  })

  it('swims up by itself when the air runs out', () => {
    const s = newSwimmer()
    s.y = -20
    s.air = 0.01
    for (let i = 0; i < 60 * 8 && s.air < 0.5; i++) swim(s, { turn: 0, climb: -1 }, false, 1 / 60, deep)
    expect(s.air).toBeGreaterThanOrEqual(0.5)
  })

  it('stays above the floor, off the islands and inside the reef', () => {
    const island = (x: number, z: number) => Math.max(-30, 12 - Math.hypot(x, z - 40))
    const s = newSwimmer()
    for (let i = 0; i < 60 * 90; i++) {
      swim(s, i < 1200 ? still : { turn: 0, climb: -1 }, true, 1 / 60, island)
      expect(s.y).toBeGreaterThan(-29)
      expect(Math.hypot(s.x, s.z)).toBeLessThan(REACH + 45)
      expect(island(s.x, s.z)).toBeLessThan(3)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { tiltFromGravity } from '@/tilt'
import { boost, leanOnScreen, newSwimmer, REACH, steerFromTilt, swim, type Steering, type Swimmer } from '@/swim'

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
      if (event) events.push(event.kind)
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

/** untilLanding climbs flat out from the deep, then steers the leap with "fly" until the dive. */
function untilLanding(
  { sprint = true, momentum = 0, tuck = false }, fly: (s: Swimmer, left: number) => Steering,
) {
  const s = { ...newSwimmer(), y: -14 }
  let [flip, spin] = [0, 0]
  for (let i = 0; i < 900; i++) {
    if (!s.airborne) s.momentum = momentum
    else [flip, spin] = [s.flip / Math.PI / 2, s.spin / Math.PI / 2]
    const left = (s.vy + Math.sqrt(Math.max(0, s.vy ** 2 + 28 * s.y))) / 14
    const event = swim(s, s.airborne ? fly(s, left) : { turn: 0, climb: 1 }, s.airborne ? tuck : sprint, 1 / 60, deep)
    if (event?.kind === 'dive') return { s, event, flip, spin }
  }
  throw new Error('never landed')
}

const up = { turn: 0, climb: 1 }

describe('tricks', () => {
  it('flips more the faster the leap', () => {
    const normal = untilLanding({ sprint: false }, () => up)
    const sprint = untilLanding({}, () => up)
    const full = untilLanding({ momentum: 1 }, () => up)
    expect(normal.flip).toBeGreaterThan(0.75)
    expect(normal.flip).toBeLessThan(1)
    expect(sprint.flip).toBeGreaterThan(1.8)
    expect(sprint.flip).toBeLessThan(2.2)
    expect(full.flip).toBeGreaterThan(2.8)
    expect(full.flip).toBeLessThan(3.2)
    expect(untilLanding({ tuck: true }, () => up).flip).toBeGreaterThan(sprint.flip + 0.1)
  })

  it('finishes the turn and lands clean when the player lets go in time', () => {
    const { event } = untilLanding({}, (_, left) => left > 0.5 ? up : still)
    expect(event).toMatchObject({ clean: true, trick: { name: 'Double backflip', flips: 2, rolls: 0 } })
    const down = untilLanding({}, (_, left) => left > 0.5 ? { turn: 0, climb: -1 } : still)
    expect(down.event).toMatchObject({ clean: true, trick: { name: 'Double frontflip' } })
  })

  it('rolls with a turn, and does both at once', () => {
    const roll = untilLanding({}, (_, left) => left > 0.6 ? { turn: 1, climb: 0 } : still)
    expect(roll.event).toMatchObject({ clean: true, trick: { flips: 0, rolls: 2 } })
    const both = untilLanding({}, (_, left) => left > 0.6 ? { turn: -1, climb: 1 } : still)
    expect(both.event).toMatchObject({ clean: true, trick: { flips: 2, rolls: -2 } })
  })

  it('eases into and out of a turn', () => {
    let [last, lastRate] = [0, 0]
    untilLanding({}, (s, left) => {
      expect(Math.abs(s.flip - last - lastRate)).toBeLessThan(0.03)
      ;[lastRate, last] = [s.flip - last, s.flip]
      return left > 1 ? up : still
    })
  })

  it('leaves a leap alone when steering is gentle or centred', () => {
    for (const climb of [0, 0.3, 0.5, -0.5]) {
      const { event, flip } = untilLanding({}, () => ({ turn: 0, climb }))
      expect(event).toMatchObject({ clean: true, trick: undefined })
      expect(Math.abs(flip)).toBeLessThan(0.14)
    }
  })

  it('belly flops halfway through a turn, losing speed and momentum', () => {
    // Spinning only for the last moments leaves the body upside down.
    const { s, event } = untilLanding({ momentum: 1 }, (_, left) => left < 0.55 ? up : still)
    expect(event).toMatchObject({ clean: false })
    expect(event).not.toHaveProperty('trick')
    expect(Math.hypot(s.vx, s.vy, s.vz)).toBeLessThan(event.speed * 0.3)
    expect(s.momentum).toBeLessThan(0.25)
  })

  it('never calls a tiny hop a belly flop', () => {
    const s = { ...newSwimmer(), airborne: true, y: 0.4, peak: 0.4, vy: 0, flip: 2 }
    let event
    while (!event) event = swim(s, up, false, 1 / 60, deep)
    expect(event).toMatchObject({ kind: 'dive', clean: true, trick: undefined })
  })

  it('gains momentum from a clean trick, and drains it in about 8 seconds', () => {
    const { s } = untilLanding({}, (_, left) => left > 0.5 ? up : still)
    expect(s.momentum).toBeGreaterThan(0.3)
    Object.assign(s, { ...newSwimmer(), momentum: 1 })
    for (let i = 0; i < 60 * 3; i++) swim(s, still, true, 1 / 60, deep)
    expect(Math.hypot(s.vx, s.vy, s.vz)).toBeGreaterThan(20)
    expect(s.momentum).toBeCloseTo(1 - 3 / 8)
    for (let i = 0; i < 60 * 5.5; i++) swim(s, still, true, 1 / 60, deep)
    expect(s.momentum).toBe(0)
  })

  it('is boosted along the way it is going, up to a limit', () => {
    const s = newSwimmer()
    boost(s, 0.3)
    expect(s.momentum).toBeCloseTo(0.3)
    expect(s.vz).toBeGreaterThan(9)
    expect(s.vx).toBe(0)
    for (let i = 0; i < 20; i++) boost(s, 0.5)
    expect(s.momentum).toBe(1)
    expect(s.vz).toBeLessThanOrEqual(30)
  })
})

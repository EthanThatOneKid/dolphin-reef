import { describe, expect, it } from 'vitest'
import { Solids } from '@/solids'
import { newSwimmer, swim, type Swimmer } from '@/swim'

const deep = () => -30
const ahead = { turn: 0, climb: 0 }

/** wall fills the plane z = 0 with thin bars, too close together for the body to fit between. */
function wall(solids: Solids) {
  for (let y = -31; y < 25; y += 0.6) solids.add({ a: { x: -90, y, z: 0 }, b: { x: 90, y, z: 0 }, radius: 0.2 })
}

/** racing gives a swimmer at top speed, "distance" away from the point 0, -10, 0 and heading for it. */
function racing(yaw: number, pitch: number, distance: number): Swimmer {
  const [x, y, z] = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
  return {
    ...newSwimmer(), yaw, pitch, momentum: 1,
    x: -x * distance, y: -10 - y * distance, z: -z * distance, vx: x * 24.3, vy: y * 24.3, vz: z * 24.3,
  }
}

describe('push', () => {
  it('moves a ball straight out and says which way', () => {
    const solids = new Solids()
    solids.ball(0, 0, 0, 2)
    const point = { x: 2.1, y: 0, z: 0 }
    expect(solids.push(point, 0.5)).toEqual({ x: 1, y: 0, z: 0 })
    expect(point.x).toBeCloseTo(2.5)
    expect(solids.push({ x: 2.6, y: 0, z: 0 }, 0.5)).toBeUndefined()
  })
})

describe('swimming into things', () => {
  const angles = [-1.2, -0.7, -0.3, 0, 0.02, 0.5, 1.1]
  const pitches = [-0.6, 0, 0.6]
  const times = [1 / 144, 1 / 60, 1 / 31, 0.05]

  it('never gets through a wall of thin bars', () => {
    const solids = new Solids()
    wall(solids)
    for (const yaw of angles) for (const pitch of pitches) for (const dt of times) {
      const s = racing(yaw, pitch, 6)
      for (let t = 0; t < 2; t += dt) {
        swim(s, { turn: 0, climb: pitch }, true, dt, deep, solids)
        expect(s.z).toBeLessThan(0)
      }
    }
  })

  it.each([['a single bar', 0.2, 30], ['a big ball', 6, 0]])('never sinks into %s', (_, radius, half) => {
    const solids = new Solids()
    solids.add({ a: { x: -half, y: -10, z: 0 }, b: { x: half, y: -10, z: 0 }, radius })
    let [hits, deepest] = [0, 0]
    const watched: Pick<Solids, 'push'> = {
      push(point, girth) {
        const x = Math.max(0, Math.abs(point.x) - half)
        deepest = Math.max(deepest, radius + girth - Math.hypot(x, point.y + 10, point.z))
        const hit = solids.push(point, girth)
        if (hit) hits++
        return hit
      },
    }
    for (const yaw of angles) for (const pitch of pitches) for (const dt of times) {
      hits = 0
      const s = racing(yaw, pitch, radius + 6)
      for (let t = 0; t < 1.5; t += dt) swim(s, { turn: 0, climb: pitch }, true, dt, deep, watched)
      expect(hits).toBeGreaterThan(0)
    }
    // Any deeper than the bar's radius plus the body's, and it would come out on the far side.
    expect(deepest).toBeLessThan(0.45)
  })

  it('slides along a wall instead of sticking to it, without jitter', () => {
    const solids = new Solids()
    wall(solids)
    for (const sprint of [false, true]) for (const yaw of [0, 0.01, -0.4]) {
      const s = { ...newSwimmer(), y: -10, z: -6, yaw }
      const speed = sprint ? 18 : 9.5
      for (let i = 0; i < 300; i++) {
        const before = { ...s }
        swim(s, ahead, sprint, 1 / 60, deep, solids)
        expect(Math.hypot(s.x - before.x, s.y - before.y, s.z - before.z)).toBeLessThan(speed / 60 + 0.05)
      }
      expect(Math.hypot(s.x, s.z)).toBeGreaterThan(speed * 2)
    }
  })

  it('finds the way out of a corner', () => {
    const solids = new Solids()
    wall(solids)
    for (const x of [-8, 8]) {
      for (let y = -31; y < 0; y += 0.6) solids.add({ a: { x, y, z: 0 }, b: { x, y, z: -20 }, radius: 0.2 })
    }
    for (const yaw of [0, 0.4, -0.8, 1.2]) {
      const s = { ...newSwimmer(), y: -10, z: -6, yaw }
      let out = false
      for (let i = 0; i < 600 && !out; i++) {
        swim(s, ahead, false, 1 / 60, deep, solids)
        out = s.z < -20
      }
      expect(out).toBe(true)
    }
  })

  it('reports one bump for a hard hit and none for sliding', () => {
    const solids = new Solids()
    wall(solids)
    const s = racing(0, 0, 6)
    const events = []
    for (let i = 0; i < 180; i++) {
      const event = swim(s, ahead, false, 1 / 60, deep, solids)
      if (event) events.push(event)
      if (events.length === 1 && i < 30) expect(s.vz).toBeLessThan(9.5)
    }
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: 'bump' })
  })

  it('is never pushed through the floor', () => {
    const solids = new Solids()
    solids.ball(0, -25, 0, 4)
    const s = racing(0, 0, 9)
    s.y = -28
    for (let i = 0; i < 300; i++) {
      swim(s, { turn: 0, climb: -1 }, true, 1 / 60, deep, solids)
      expect(s.y).toBeGreaterThanOrEqual(-28.81)
    }
    expect(Math.hypot(s.x, s.z)).toBeGreaterThan(10)
  })

  it('works in the air, and slips off whatever it lands on', () => {
    const solids = new Solids()
    solids.add({ a: { x: 0, y: 1, z: -4 }, b: { x: 0, y: 1, z: 4 }, radius: 2 })
    const s = { ...newSwimmer(), airborne: true, takeoff: 10, peak: 9, y: 9, z: 0, vz: 0 }
    let landed = 0
    for (let i = 1; i < 600 && !landed; i++) {
      const event = swim(s, ahead, false, 1 / 60, deep, solids)
      if (Math.hypot(s.x, s.z) < 1) expect(s.y).toBeGreaterThan(3)
      if (event?.kind === 'dive') landed = i
    }
    expect(landed).toBeGreaterThan(60)
  })
})

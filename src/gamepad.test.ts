import { describe, expect, it } from 'vitest'
import { nextSpot, Pad } from '@/gamepad'

/** fake is a gamepad with some buttons held. */
function fake(held: number[] = [], axes = [0, 0], more = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i), touched: false, value: 0 }))
  return { index: 0, connected: true, mapping: 'standard', axes, buttons, ...more } as unknown as Gamepad
}

describe('Pad', () => {
  let now: (Gamepad | null)[] = []
  const pad = () => new Pad(() => now)

  it('steers with the stick, ignores a stick at rest, and prefers the cross', () => {
    const it = pad()
    now = [null, fake([], [0.08, -0.1])]
    it.read(0)
    expect(it.steers).toBe(false)
    now = [fake([], [0, -1])]
    it.read(0)
    expect(it.steering.climb).toBeCloseTo(1)
    now = [fake([14], [1, 0])]
    it.read(0)
    expect(it.steering).toEqual({ turn: -1, climb: 0 })
  })

  it('reports each press once, and nothing that was held from the start', () => {
    const it = pad()
    now = [fake([0])]
    it.read(0)
    expect([...it.hit]).toEqual([])
    expect(it.sprint).toBe(false)
    now = [fake([0, 2])]
    it.read(0)
    expect([...it.hit]).toEqual(['X'])
    expect(it.sprint).toBe(true)
    it.read(0)
    expect([...it.hit]).toEqual([])
  })

  it('lets go when it is unplugged, and leaves unknown kinds alone', () => {
    const it = pad()
    now = [fake()]
    it.read(0)
    now = [fake([7], [1, 0])]
    it.read(0)
    expect(it.sprint && it.steers).toBe(true)
    now = [null]
    it.read(0)
    expect(it.sprint || it.steers).toBe(false)
    now = [fake([0], [1, 1], { mapping: '' })]
    it.read(0)
    expect(it.steers).toBe(false)
  })

  it('walks through a menu: at once, then again after a while', () => {
    const it = pad()
    now = [fake([], [0, 1])]
    const steps = [0, 0.1, 0.3, 0.41, 0.45, 0.56].map((time) => {
      it.read(time)
      return it.step?.y ?? 0
    })
    expect(steps).toEqual([1, 0, 0, 1, 0, 1])
  })
})

it('nextSpot goes to the nearest button that way', () => {
  const spot = (x: number, y: number) => ({ left: x, right: x + 10, top: y, bottom: y + 10 })
  const spots = [spot(0, 0), spot(20, 0), spot(0, 20), spot(40, 20)]
  expect(nextSpot(spots[0], spots, { x: 1, y: 0 })).toBe(1)
  expect(nextSpot(spots[0], spots, { x: 0, y: 1 })).toBe(2)
  expect(nextSpot(spots[2], spots, { x: 1, y: 0 })).toBe(3)
  expect(nextSpot(spots[0], spots, { x: 0, y: -1 })).toBeUndefined()
})

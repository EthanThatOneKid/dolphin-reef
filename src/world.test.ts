import { Scene } from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { seeded } from '@/ground'
import { isOpen } from '@/hoops'
import { Solids } from '@/solids'
import { World } from '@/world'

// The towers paint their windows on a canvas, which only browsers have.
const pen = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) }
const anyPen = new Proxy(pen, { get: (known, key) => Reflect.get(known, key) ?? (() => {}) })
vi.stubGlobal('document', { createElement: () => ({ getContext: () => anyPen }) })
afterAll(() => vi.unstubAllGlobals())

describe('World', () => {
  // The seed of the real game.
  const solids = new Solids()
  const world = new World(new Scene(), seeded(2007), solids)

  it('hangs every hoop clear of bubbles, the dome and everything else solid', () => {
    expect(world.hoops.length).toBeGreaterThan(15)
    for (const hoop of world.hoops) {
      expect(isOpen(hoop, solids)).toBe(true)
      expect(Math.abs(hoop.y)).toBeGreaterThan(2.7)
    }
  })

  it('puts every pearl where the dolphin can get to it', () => {
    expect(world.pearls).toHaveLength(52)
    for (const { x, y, z } of world.pearls) expect(solids.push({ x, y, z }, 0.5)).toBeUndefined()
  })
})

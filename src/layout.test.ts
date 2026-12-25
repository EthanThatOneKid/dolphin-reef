import { InstancedMesh, Scene } from 'three'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { CREATURES } from '@/album/creatures'
import { Fish } from '@/fish'
import { CITY, floorAt, ISLANDS, seeded } from '@/ground'
import { Hoops, isOpen } from '@/hoops'
import { bubbles, CLASSIC, layOut, place, placed } from '@/layout'
import { newLife } from '@/life/all'
import { Hammerheads } from '@/life/hammerheads'
import { Sharks } from '@/life/sharks'
import { tour, trial } from '@/life/trial'
import { Whales } from '@/life/whales'
import { Solids } from '@/solids'
import { World } from '@/world'

const pen = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) }
const anyPen = new Proxy(pen, { get: (known, key) => Reflect.get(known, key) ?? (() => {}) })
vi.stubGlobal('document', { createElement: () => ({ getContext: () => anyPen }) })
afterAll(() => vi.unstubAllGlobals())
afterEach(() => layOut(CLASSIC))

const SEEDS = Array.from({ length: 150 }, (_, i) => i < 5 ? i : 100000 + i * 5987)

describe('layOut', () => {
  it('leaves the classic reef alone', () => {
    layOut(5)
    layOut(CLASSIC)
    expect(place(12, 34)).toEqual([12, 34])
    expect(floorAt(CITY.x, CITY.z)).toBeCloseTo(-24)
    expect(ISLANDS[0]).toEqual([-95, 95, 42, 30])
  })

  it('gives the same world for the same seed and another for another', () => {
    const look = (seed: number) => {
      layOut(seed)
      return JSON.stringify([ISLANDS, CITY, bubbles, floorAt(10, 10), place(12, 34), place(-80, 40)])
    }
    expect(look(77)).toBe(look(77))
    expect(new Set(SEEDS.map(look)).size).toBe(SEEDS.length)
  })

  it.each(SEEDS)('has room for everything in world %d', (seed) => {
    layOut(seed)
    for (const [x, z] of ISLANDS) {
      expect(floorAt(x, z)).toBeGreaterThan(4)
      expect(Math.hypot(x - CITY.x, z - CITY.z)).toBeGreaterThan(55)
    }
    // The first swim, from the start to the arch.
    for (let z = -38; z < 32; z += 2) expect(floorAt(0, z)).toBeLessThan(-9.5)
    bubbles.forEach(([x, y, z, radius], i) => {
      expect(y + radius).toBeLessThan(1)
      expect(Math.hypot(x - CITY.x, z - CITY.z)).toBeGreaterThan(17 + radius)
      for (const [ox, , oz, other] of bubbles.slice(0, i)) expect(Math.hypot(x - ox, z - oz)).toBeGreaterThan(radius + other)
    })
    for (const [x, z] of [[8, 2], [-31, 57], [64, -34], [-96, -10], [88, 44], [-66, 22]]) {
      expect(floorAt(...place(x, z))).toBeLessThan(-5.9)
    }
    for (const spot of [[66, -13, 8], [-116, -14, 14], [40, -14, 132], [140, -9, -10]] as const) {
      const [x, y, z] = placed(spot)
      expect(y - floorAt(x, z)).toBeGreaterThan(1.9)
    }
  })
})

describe('a whole world', () => {
  // Many, because one that never finishes would freeze the page. 314159 once did.
  it.each([314159, ...SEEDS.slice(0, 60)])('can be built, with hoops and pearls in reach (seed %d)', (seed) => {
    layOut(seed)
    const solids = new Solids()
    const world = new World(new Scene(), seeded(seed), solids)
    expect(world.pearls.length).toBeGreaterThan(40)
    expect(world.hoops.length).toBeGreaterThan(11)
    expect(world.hoops.some(({ y }) => y > 4.5)).toBe(true)
    for (const hoop of world.hoops) expect(isOpen(hoop, solids)).toBe(true)
    for (const { x, y, z } of world.pearls) {
      expect(solids.push({ x, y, z }, 0.5)).toBeUndefined()
      expect(y).toBeGreaterThan(floorAt(x, z))
    }
  })

  it.each([3, 314159, 555555, 987654])('has every animal (seed %d)', (seed) => {
    layOut(seed)
    const [scene, random, solids] = [new Scene(), seeded(seed), new Solids()]
    const world = new World(scene, random, solids)
    new Hoops(scene, world.hoops, solids)
    new Fish(scene, random, floorAt)
    newLife(scene, random, solids, () => {})
    const living = scene.children.filter((child) => child instanceof InstancedMesh).map(({ name }) => name).filter(Boolean)
    expect(new Set(living).size).toBe(CREATURES.size)
  })

  it.each([3, 123456, 555555])('lets the big travellers get round (seed %d)', (seed) => {
    for (const Species of [Sharks, Hammerheads, Whales]) {
      layOut(seed)
      expect(trial(new Species(new Scene(), seeded(seed)), 60, { quickest: 0.5, sunk: 0.3 }, tour, () => {}).problems).toEqual([])
    }
  })
})

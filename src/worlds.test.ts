import { describe, expect, it } from 'vitest'
import { seedNumber, tidySeed, Worlds, type Save, type Shelf } from '@/worlds'

/** newShelf is storage that lasts as long as the test. */
function newShelf(start: Record<string, string> = {}): Shelf {
  const kept = new Map(Object.entries(start))
  return {
    getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  }
}
const progress = (more: Partial<Save> = {}): Save => ({ found: [], tricks: {}, pearls: [], points: 0, played: 1, ...more })

describe('seeds', () => {
  it('are numbers or words, and the same text is always the same world', () => {
    expect(tidySeed(' 007 ')).toBe('7')
    expect(tidySeed('')).toBeUndefined()
    expect(tidySeed(null)).toBeUndefined()
    expect(seedNumber('2007')).toBe(2007)
    expect(seedNumber('dolphin')).toBe(seedNumber('dolphin'))
    expect(seedNumber('dolphin')).not.toBe(seedNumber('dolphins'))
  })
})

describe('Worlds', () => {
  it('keeps progress apart for each seed, also after a reload, with the last played first', () => {
    const shelf = newShelf()
    const at = { x: 1, y: -5, z: 2, yaw: 0.5 }
    new Worlds(shelf).save('1', progress({ points: 300, pearls: [0, 4], found: ['octopus'], at }))
    new Worlds(shelf).save('2', progress({ played: 2 }))
    const worlds = new Worlds(shelf)
    expect(worlds.list.map(([seed]) => seed)).toEqual(['2', '1'])
    expect(worlds.load('1')).toEqual(progress({ points: 300, pearls: [0, 4], found: ['octopus'], at }))
    expect(worlds.load('3')).toBeUndefined()
  })

  it('does not lose a world saved by another tab', () => {
    const shelf = newShelf()
    const [one, other] = [new Worlds(shelf), new Worlds(shelf)]
    one.save('1', progress())
    other.save('2', progress())
    expect(new Worlds(shelf).list).toHaveLength(2)
  })

  it('deletes one world for good, also when another tab still knew it', () => {
    const shelf = newShelf()
    new Worlds(shelf).save('1', progress())
    new Worlds(shelf).save('2', progress())
    const [one, other] = [new Worlds(shelf), new Worlds(shelf)]
    one.remove('1')
    other.save('2', progress({ points: 5 }))
    expect(new Worlds(shelf).list).toEqual([['2', { ...progress({ points: 5 }), at: undefined }]])
  })

  it('keeps the best scores, and still knows the tricks from before there were any', () => {
    const shelf = newShelf({ 'dolphin-reef worlds': '{"1":{"found":["octopus"],"tricks":["Backflip","5x backflip"],"played":1}}' })
    expect(new Worlds(shelf).load('1')).toMatchObject({ found: ['octopus'], tricks: { Backflip: 0, '5x backflip': 0 } })
    new Worlds(shelf).save('1', progress({ tricks: { Backflip: 250 } }))
    expect(new Worlds(shelf).load('1')?.tricks).toEqual({ Backflip: 250 })
  })

  it('makes up seeds that are not taken', () => {
    const worlds = new Worlds()
    worlds.save('100000', progress())
    const dice = [0, 0.5]
    expect(worlds.unused(() => dice.shift()!)).toBe('550000')
  })

  it('gives an old album to the classic reef', () => {
    const shelf = newShelf({ 'dolphin-reef album': '["octopus"]' })
    expect(new Worlds(shelf).load('2007')?.found).toEqual(['octopus'])
    expect(shelf.getItem('dolphin-reef album')).toBeNull()
  })

  it('survives nonsense and blocked storage', () => {
    expect(new Worlds(newShelf({ 'dolphin-reef worlds': '{"a"' })).list).toEqual([])
    const odd = new Worlds(newShelf({ 'dolphin-reef worlds': '{"5":{"found":[1,"octopus"],"points":"x","at":{"x":1}},"6":3}' }))
    expect(odd.list).toEqual([['5', { ...progress({ found: ['octopus'], played: 0 }), at: undefined }]])
    const refuse = () => { throw new Error('blocked') }
    const blocked = new Worlds({ getItem: refuse, setItem: refuse, removeItem: refuse })
    blocked.save('1', progress())
    expect(blocked.list).toHaveLength(1)
  })

  it('receives saves from the old address, without losing any that are here', () => {
    const worlds = JSON.stringify({ 1: progress({ found: ['octopus'], tricks: { Backflip: 90 }, points: 5 }), 2: progress() })
    const hash = `#saves=${encodeURIComponent(JSON.stringify({ worlds, album: '["manta-ray"]' }))}`
    const here = new Worlds(newShelf())
    here.save('1', progress({ found: ['turtle'], tricks: { Backflip: 100 }, points: 9, played: 7 }))
    here.receive(hash)
    expect(here.list.map(([seed]) => seed).sort()).toEqual(['1', '2', '2007'])
    expect(here.load('1')).toMatchObject({ found: ['turtle', 'octopus'], tricks: { Backflip: 100 }, points: 9, played: 7 })
    expect(here.load('2007')?.found).toEqual(['manta-ray'])
  })

  it('ignores anything else after the #', () => {
    const worlds = new Worlds(newShelf())
    for (const hash of ['', '#', '#top', '#saves=', '#saves=%7B', '#saves=null', '#saves=%7B%22worlds%22%3A3%7D']) worlds.receive(hash)
    expect(worlds.list).toEqual([])
  })
})

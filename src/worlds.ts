import { CLASSIC } from '@/layout'

/** The part of localStorage the saves use. */
export type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Save is how far the player got in one world. */
export type Save = {
  /** Creatures by name, and pearls by their number. */
  found: string[]; pearls: number[]
  /** The best score of each trick that was landed. */
  tricks: Record<string, number>
  points: number
  at?: { x: number; y: number; z: number; yaw: number }
  /** When it was last played, in milliseconds. */
  played: number
}

const KEY = 'dolphin-reef worlds'
/** Where the album was kept when there was only one world. */
const OLD_ALBUM = 'dolphin-reef album'
const LONGEST = 24

/** tidySeed turns what is written in the address into a seed, or undefined if there is nothing usable. */
export function tidySeed(text: string | null): string | undefined {
  const seed = text?.trim().slice(0, LONGEST)
  if (!seed) return undefined
  // 007 and 7 are the same world.
  return /^\d{1,9}$/.test(seed) ? String(Number(seed)) : seed
}

/** seedNumber is the number a world grows from. Words work too. */
export function seedNumber(seed: string): number {
  if (/^\d{1,9}$/.test(seed)) return Number(seed)
  let hash = 2166136261
  for (const letter of seed) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619)
  // Out of reach of the plain numbers.
  return (hash >>> 0) + 1e9
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const only = <T>(value: unknown, type: 'string' | 'number') =>
  Array.isArray(value) ? value.filter((item): item is T => typeof item === type) : []
const number = (value: unknown) => Number.isFinite(value) ? value as number : 0

/** scores reads the tricks. Saves from before there were scores only have a list of names. */
function scores(value: unknown): Save['tricks'] {
  const names = only<string>(value, 'string')
  if (names.length || !isRecord(value)) return Object.fromEntries(names.map((name) => [name, 0]))
  return Object.fromEntries(Object.entries(value).map(([name, best]) => [name, number(best)]))
}

/** read makes a save of whatever was stored, leaving out what makes no sense. */
function read(value: unknown): Save | undefined {
  if (!isRecord(value)) return undefined
  const { at } = value
  const place = isRecord(at) && [at.x, at.y, at.z, at.yaw].every(Number.isFinite) ? at as Save['at'] : undefined
  return {
    found: only<string>(value.found, 'string'), tricks: scores(value.tricks),
    pearls: only<number>(value.pearls, 'number'), points: number(value.points), played: number(value.played), at: place,
  }
}

/** join keeps the most of two saves of one world. */
function join(here: Save, other: Save): Save {
  const tricks = { ...here.tricks }
  for (const [name, best] of Object.entries(other.tricks)) tricks[name] = Math.max(best, tricks[name] ?? 0)
  return {
    found: [...new Set([...here.found, ...other.found])], pearls: [...new Set([...here.pearls, ...other.pearls])],
    tricks, points: Math.max(here.points, other.points), played: here.played, at: here.at ?? other.at,
  }
}

/** Worlds keeps a save for every world that was started, also after the page is closed. */
export class Worlds {
  #shelf: Shelf | undefined
  /** What was saved, for when storage is blocked. */
  #kept = new Map<string, Save>()

  constructor(shelf?: Shelf) {
    this.#shelf = shelf
    this.#read()
    this.#adopt()
  }

  /** list is every world that was started, the last played first. */
  get list(): [seed: string, save: Save][] {
    return [...this.#kept].sort(([, a], [, b]) => b.played - a.played)
  }

  load(seed: string): Save | undefined {
    return this.#kept.get(seed)
  }

  save(seed: string, save: Save) {
    // Another tab may be playing another world.
    this.#read()
    this.#kept.set(seed, save)
    this.#write()
  }

  /**
   * receive takes the saves that the old address sends along after the #. Anyone can write such a link,
   * so it only ever adds to a world that is already here.
   */
  receive(hash: string) {
    const sent = new URLSearchParams(hash.slice(1)).get('saves')
    if (!sent) return
    try {
      const { worlds, album } = JSON.parse(sent) as Record<string, string | null>
      const old = new Map([[KEY, worlds], [OLD_ALBUM, album]])
      const shelf: Shelf = {
        getItem: (key) => old.get(key) ?? null, setItem: (key, value) => void old.set(key, value),
        removeItem: (key) => void old.delete(key),
      }
      for (const [seed, save] of new Worlds(shelf).list) {
        const here = this.#kept.get(seed)
        this.save(seed, here ? join(here, save) : save)
      }
    } catch {
      // Not something the old address sent.
    }
  }

  /** remove forgets a world for good. */
  remove(seed: string) {
    this.#read()
    this.#kept.delete(seed)
    this.#write()
  }

  #write() {
    try {
      this.#shelf?.setItem(KEY, JSON.stringify(Object.fromEntries(this.#kept)))
    } catch {
      // It still counts until the page is closed.
    }
  }

  /** unused makes up a seed for a world not seen before. */
  unused(random = Math.random): string {
    for (;;) {
      const seed = String(100000 + Math.floor(random() * 900000))
      if (!this.#kept.has(seed)) return seed
    }
  }

  #read() {
    try {
      const stored: unknown = JSON.parse(this.#shelf?.getItem(KEY) ?? 'null')
      if (!isRecord(stored)) return
      // Start over, so that a world deleted in another tab stays deleted.
      this.#kept.clear()
      for (const [seed, value] of Object.entries(stored)) {
        const save = read(value)
        if (save) this.#kept.set(seed, save)
      }
    } catch {
      // Storage can be blocked, or hold something odd. Go on with what there is.
    }
  }

  /** adopt gives an album from before there were seeds to the world it was filled in. */
  #adopt() {
    try {
      const found = only<string>(JSON.parse(this.#shelf?.getItem(OLD_ALBUM) ?? '[]'), 'string')
      if (!found.length) return
      const classic = String(CLASSIC)
      if (!this.#kept.has(classic)) this.save(classic, { found, tricks: {}, pearls: [], points: 0, played: Date.now() })
      this.#shelf?.removeItem(OLD_ALBUM)
    } catch {
      // Then there is nothing to adopt.
    }
  }
}

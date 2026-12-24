import type { Scene } from 'three'
import type { Around, Life } from '@/life/kit'
import { Octopuses } from '@/life/octopuses'
import { Turtles } from '@/life/turtles'
import { Whales } from '@/life/whales'
import type { Solids } from '@/solids'

/** Wanderers are the ones that keep to themselves: sea turtles, octopuses, and a whale with her calf far out. */
export class Wanderers implements Life {
  #kinds: Life[]

  constructor(scene: Scene, random: () => number, solids: Solids) {
    this.#kinds = [new Turtles(scene, random), new Octopuses(scene, random, solids), new Whales(scene, random)]
  }

  update(around: Around) {
    for (const kind of this.#kinds) kind.update(around)
  }
}

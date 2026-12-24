import type { Scene } from 'three'
import { CownoseRays } from '@/life/cownose-rays'
import { EagleRays } from '@/life/eagle-rays'
import type { Around, Life } from '@/life/kit'
import { Mantas } from '@/life/mantas'
import { Stingrays } from '@/life/stingrays'
import type { Solids } from '@/solids'

/** Rays are manta, spotted eagle, cownose and blue-spotted stingrays. */
export class Rays implements Life {
  #kinds: Life[]

  constructor(scene: Scene, random: () => number, solids: Solids) {
    this.#kinds = [
      new Mantas(scene, random, solids), new EagleRays(scene, random), new CownoseRays(scene, random),
      new Stingrays(scene, random, solids),
    ]
  }

  update(around: Around) {
    for (const kind of this.#kinds) kind.update(around)
  }
}

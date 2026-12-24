import type { Scene } from 'three'
import { Clams } from '@/life/clams'
import type { Around, Life } from '@/life/kit'
import { Scallops } from '@/life/scallops'
import type { Solids } from '@/solids'

/** Shells are the animals that live between two of them: giant clams that stay put, and scallops that swim. */
export class Shells implements Life {
  clams: Clams
  scallops: Scallops

  constructor(scene: Scene, random: () => number, solids: Solids) {
    this.clams = new Clams(scene, random, solids)
    this.scallops = new Scallops(scene, random, solids)
  }

  update(around: Around) {
    this.clams.update(around)
    this.scallops.update(around)
  }
}

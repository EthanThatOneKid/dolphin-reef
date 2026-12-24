import type { Scene } from 'three'
import { Anemones } from '@/life/anemones'
import { Crabs } from '@/life/crabs'
import { Eels } from '@/life/eels'
import type { Around, Life } from '@/life/kit'
import { Lurkers } from '@/life/lurkers'
import type { Solids } from '@/solids'

/** Dwellers are the animals that keep to one small part of the reef: each has a home and stays near it. */
export class Dwellers implements Life {
  anemones: Anemones
  eels: Eels
  crabs: Crabs
  lurkers: Lurkers

  constructor(scene: Scene, random: () => number, solids: Solids) {
    this.anemones = new Anemones(scene, random, solids)
    this.eels = new Eels(scene, random, solids)
    this.crabs = new Crabs(scene, random, solids)
    this.lurkers = new Lurkers(scene, random, solids)
  }

  update(around: Around) {
    this.anemones.update(around)
    this.eels.update(around)
    this.crabs.update(around)
    this.lurkers.update(around)
  }
}

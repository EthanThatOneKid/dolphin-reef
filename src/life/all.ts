import type { Scene } from 'three'
import { Cephalopods } from '@/life/cephalopods'
import { Dwellers } from '@/life/dwellers'
import { FlyingFish } from '@/life/flyers'
import { Gulls } from '@/life/gulls'
import { Hammerheads } from '@/life/hammerheads'
import { Jellies } from '@/life/jellies'
import { Kelp } from '@/life/kelp'
import type { Life } from '@/life/kit'
import { Rays } from '@/life/rays'
import { Seahorses } from '@/life/seahorses'
import { Sharks } from '@/life/sharks'
import { Shells } from '@/life/shells'
import { Shoals } from '@/life/shoals'
import { Shellfish } from '@/life/shellfish'
import { Starfish } from '@/life/starfish'
import { Surfers } from '@/life/surfers'
import { Wanderers } from '@/life/wanderers'
import type { Solids } from '@/solids'

/** newLife fills the reef, and the air above it. */
export function newLife(scene: Scene, random: () => number, solids: Solids, onCry: () => void): Life[] {
  const gulls = new Gulls(scene, random)
  gulls.onCry = onCry
  // New species go last: they all share the dice, so anywhere else would change what comes after.
  const below = [
    Kelp, Seahorses, Shells, Dwellers, Rays, Sharks, Wanderers, Jellies, FlyingFish, Shoals, Cephalopods, Shellfish,
    Starfish, Hammerheads,
  ]
  return [gulls, new Surfers(scene, random), ...below.map((Species) => new Species(scene, random, solids))]
}

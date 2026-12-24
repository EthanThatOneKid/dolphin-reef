import { MathUtils, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { Herd, living, type Around, type Life } from '@/life/kit'
import {
  conch, cowrie, hermitCrab, horseshoeCrab, lobster, mussel, oyster, shrimp, spiderCrab, swimmingCrab,
} from '@/life/shellfish-shapes'
import type { Solids } from '@/solids'

const OWN = 'attribute vec4 aPart;'
const { clamp } = MathUtils

/**
 * aMood is where in its step it is, how briskly it steps, how high the claws are up, and how far it is
 * curled up. "gait" is the way its feet swing, and "curl" what curling up means for it.
 */
const walking = (gait: string, curl: string) => `
  float kind = aPart.z;
  float far = aPart.w;
  if (kind > 0.5 && kind < 1.5) {
    float turn = aMood.x + aPart.y;
    transformed.y += max(sin(turn), 0.0) * 0.17 * far * aMood.y;
    transformed.xz += ${gait} * cos(turn) * 0.15 * far * aMood.y;
  } else if (kind > 1.5 && kind < 2.5) {
    transformed.y += (aMood.z * 0.5 + 0.03 * sin(uTime * 1.4 + aPart.x + instanceMatrix[3].x)) * far;
    transformed.z -= aMood.z * 0.22 * far;
  } else if (kind > 2.5 && kind < 3.5) {
    float wave = uTime * 1.8 + aPart.x * 1.3 + instanceMatrix[3].z;
    transformed.xy += vec2(sin(wave - far * 2.0), cos(wave * 0.8 - far * 2.0)) * 0.14 * far * far;
  }
  ${curl}
`
const [FORWARD, SIDEWAYS] = ['vec2(0.0, 1.0)', 'vec2(1.0, 0.0)']
const INTO_SHELL = 'if (kind > 0.5) transformed = mix(transformed, vec3(0.0, 0.32, 0.05), aMood.w * 0.94);'
const TAIL_FLIP = 'if (kind > 3.5) transformed += vec3(0.0, -0.18, 0.75) * far * aMood.w;'

/** aMood.y is how far it gapes. Each half swings on the hinge. */
const GAPING = `
  if (aPart.w > 0.5) {
    float swing = aPart.x * aMood.y;
    vec2 off = transformed.yz - vec2(aPart.y, 0.0);
    transformed.yz = vec2(aPart.y + off.x * cos(swing) + off.y * sin(swing), off.y * cos(swing) - off.x * sin(swing));
  }
`

type Fright = 'hide' | 'claws' | 'flip' | 'swim' | 'freeze' | 'none'
type Species = {
  id: string; shape: () => BufferGeometry; motion: string
  size: number; speed: number; stride: number; roam: number
  /** The longest it stays put between walks. */
  rest: number
  fright: Fright; wary: number
  /** x, z and how many live there. */
  homes: readonly (readonly [number, number, number])[]
}

const SPECIES: readonly Species[] = [
  // Hermit crabs gather where shells are, and vanish into theirs at a shadow.
  { id: 'hermit-crab', shape: hermitCrab, motion: walking(FORWARD, INTO_SHELL), size: 1.05, speed: 0.55, stride: 11, roam: 5, rest: 5, fright: 'hide', wary: 5, homes: [[5, -18, 3], [12, 31, 3], [-50, 10, 3]] },
  // Blue crabs row themselves off the bottom and away, sideways, on paddle-shaped back legs.
  { id: 'blue-crab', shape: swimmingCrab, motion: walking(SIDEWAYS, ''), size: 1.1, speed: 1.5, stride: 9, roam: 8, rest: 6, fright: 'swim', wary: 6, homes: [[-7, -2, 2], [30, -18, 2], [-82, 58, 3]] },
  // Spider crabs trust their disguise: they stop dead and pass for a rock.
  { id: 'spider-crab', shape: spiderCrab, motion: walking(SIDEWAYS, ''), size: 1.25, speed: 0.5, stride: 4, roam: 9, rest: 4, fright: 'freeze', wary: 8, homes: [[19, 7, 1], [-34, 30, 1], [70, -50, 1]] },
  // Horseshoe crabs plough along the sand in company, and mind nobody.
  { id: 'horseshoe-crab', shape: horseshoeCrab, motion: walking(FORWARD, ''), size: 1.1, speed: 0.45, stride: 5, roam: 7, rest: 3, fright: 'none', wary: 0, homes: [[8, 12, 3], [92, 40, 4]] },
  // Lobsters live alone, feel ahead with their whips, and flee backward with claps of the tail.
  { id: 'lobster', shape: lobster, motion: walking(FORWARD, TAIL_FLIP), size: 1.15, speed: 0.6, stride: 9, roam: 5, rest: 9, fright: 'flip', wary: 5.5, homes: [[-8, 21, 1], [28, -34, 1], [-44, 36, 1], [64, 10, 1]] },
  // Cleaner shrimp keep a station together and wave their whiskers to call in customers, so they stay for a dolphin.
  { id: 'shrimp', shape: shrimp, motion: walking(FORWARD, TAIL_FLIP), size: 0.95, speed: 0.5, stride: 14, roam: 1.8, rest: 8, fright: 'claws', wary: 9, homes: [[10, -8, 4], [-12, 38, 4]] },
  // Conches lurch: the foot plants its hook and heaves the shell forward.
  { id: 'conch', shape: conch, motion: walking(FORWARD, INTO_SHELL), size: 1.2, speed: 0.4, stride: 2.2, roam: 5, rest: 6, fright: 'hide', wary: 4, homes: [[-4, 6, 2], [40, -6, 2], [-20, -52, 2]] },
  // Cowries glide on a mantle that polishes the shell.
  { id: 'cowrie', shape: cowrie, motion: walking(FORWARD, INTO_SHELL), size: 0.95, speed: 0.18, stride: 1, roam: 3, rest: 10, fright: 'hide', wary: 4, homes: [[13, 2, 2], [-18, -26, 2], [-20, 50, 2]] },
]

type Walker = {
  species: Species; herd: Herd; size: number
  home: Vector3; at: Vector3; goal: Vector3; velocity: Vector3
  yaw: number; phase: number; effort: number; claws: number; curl: number
  restUntil: number; fleeUntil: number; calmAt: number
}
type Shell = { herd: Herd; at: Vector3; turn: Quaternion; size: number; gape: number; most: number; openAt: number; wary: number }

const UP = new Vector3(0, 1, 0)
const [probe, normal, turn, spin] = [new Vector3(), new Vector3(), new Quaternion(), new Quaternion()]

const RANGE = 62

/** openSand is the nearest place to x, z with room for a colony, out from under the coral. */
function openSand(solids: Solids, x: number, z: number): Vector3 {
  for (let i = 0; i < 160; i++) {
    const [angle, away] = [i * 2.4, Math.sqrt(i) * 0.9]
    const [px, pz] = [x + Math.cos(angle) * away, z + Math.sin(angle) * away]
    const free = [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([dx, dz]) =>
      !solids.push(probe.set(px + dx, floorAt(px + dx, pz + dz) + 0.9, pz + dz), 0.9))
    if (free) return new Vector3(px, floorAt(px, pz), pz)
  }
  return new Vector3(x, floorAt(x, z), z)
}

/**
 * Crabs, lobsters, shrimp, sea snails, oysters and mussels. The walkers potter about near home, a little way
 * at a time, and each has its own answer to a dolphin. Oysters and mussels stay put, agape to filter
 * the water, and clap shut one after another when a shadow falls on them.
 */
export class Shellfish implements Life {
  #walkers: Walker[] = []
  #shells: Shell[] = []
  #herds: Herd[] = []

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const herd = (shape: BufferGeometry, motion: string, most: number) => {
      const made = new Herd(scene, shape, living(motion, { roughness: 0.25, envMapIntensity: 1.1 }, OWN), most, RANGE)
      this.#herds.push(made)
      return made
    }
    for (const species of SPECIES) {
      const drawn = herd(species.shape(), species.motion, species.homes.reduce((sum, [, , count]) => sum + count, 0)).as(species.id)
      for (const [nearX, nearZ, count] of species.homes) {
        const home = openSand(solids, ...place(nearX, nearZ))
        for (let i = 0; i < count; i++) {
          const at = new Vector3(home.x + (random() - 0.5) * count * 1.3, 0, home.z + (random() - 0.5) * count * 1.3)
          at.y = floorAt(at.x, at.z)
          this.#walkers.push({
            species, herd: drawn, size: species.size * (0.8 + random() * 0.4), home, at, goal: at.clone(),
            velocity: new Vector3(), yaw: random() * 6.283, phase: random() * 6.283, effort: 0, claws: 0, curl: 0,
            restUntil: random() * species.rest, fleeUntil: 0, calmAt: 0,
          })
        }
      }
    }
    const beds = (id: string, shape: BufferGeometry, each: number, spread: number, size: number, most: number, spots: readonly (readonly [number, number])[]) => {
      const drawn = herd(shape, GAPING, each * spots.length).as(id)
      for (const [nearX, nearZ] of spots) {
        const { x, y, z } = openSand(solids, ...place(nearX, nearZ))
        for (let i = 0; i < each; i++) {
          const [angle, away] = [i * 2.4, Math.sqrt(i / each) * spread]
          const at = new Vector3(x + Math.cos(angle) * away, 0, z + Math.sin(angle) * away)
          at.y = floorAt(at.x, at.z) - 0.03
          const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.15 - random() * 0.5)
          const turn = new Quaternion().setFromAxisAngle(UP, random() * 6.283).multiply(tilt)
          this.#shells.push({ herd: drawn, at, turn, size: size * (0.75 + random() * 0.6), gape: most, most, openAt: 0, wary: 5 + random() * 2.5 })
        }
        solids.ball(x, y, z, 0.5)
      }
    }
    beds('oyster', oyster(), 7, 2.1, 1.25, 0.42, [[8, 3], [-16, 14], [34, 30]])
    beds('mussel', mussel(), 13, 1.25, 0.95, 0.16, [[9.5, 24], [-9, 25], [-42, 47], [35, -62]])
  }

  /** places is where the walkers are, for tests. */
  get places(): readonly { at: Vector3; curl: number; species: Species }[] {
    return this.#walkers
  }

  /** gapes is how far each oyster and mussel is open, for tests. */
  get gapes(): number[] {
    return this.#shells.map(({ gape }) => gape)
  }

  update(around: Around) {
    for (const herd of this.#herds) herd.begin(around.camera)
    for (const walker of this.#walkers) this.#walk(walker, around)
    const { dolphin, time, dt } = around
    for (const shell of this.#shells) {
      const near = shell.at.distanceTo(dolphin)
      if (near > RANGE + 10) continue
      if (near < shell.wary) shell.openAt = time + 1.5 + shell.wary * 0.4
      const shut = time < shell.openAt
      shell.gape += ((shut ? 0 : shell.most) - shell.gape) * (1 - Math.exp(-(shut ? 16 : 0.9) * dt))
      shell.herd.draw(shell.at, shell.turn, shell.size, [0, shell.gape * (1 + Math.sin(time * 0.7 + shell.wary * 9) * 0.15)])
    }
    for (const herd of this.#herds) herd.end()
  }

  #walk(walker: Walker, { dolphin, velocity: wake, solids, time, dt, puff }: Around) {
    const { species, at, goal, home, velocity, size } = walker
    const near = at.distanceTo(dolphin)
    if (near > RANGE + 15) return
    const { fright, wary, speed } = species
    const sideways = species.motion.includes(SIDEWAYS)
    const scared = near < wary
    if (scared) walker.calmAt = time + 2.2
    const upset = time < walker.calmAt

    if (scared && time > walker.fleeUntil + 0.8 && wake.lengthSq() > 25 && (fright === 'flip' || fright === 'swim')) {
      walker.fleeUntil = time + (fright === 'flip' ? 0.7 : 1.8)
      goal.set(at.x - dolphin.x, 0, at.z - dolphin.z).setLength(6).add(at)
      velocity.subVectors(goal, at).setLength(fright === 'flip' ? 7 : 4.5).setY(fright === 'flip' ? 1.6 : 2.4)
      puff(at.x, at.y + 0.2, at.z, 6)
    }
    const fleeing = time < walker.fleeUntil
    if (time > walker.restUntil && !fleeing) {
      const [angle, away] = [Math.random() * 6.283, Math.sqrt(Math.random()) * species.roam]
      goal.set(home.x + Math.cos(angle) * away, 0, home.z + Math.sin(angle) * away)
      walker.restUntil = time + away / speed * 0.8 + Math.random() * species.rest
    }

    const [dx, dz] = [goal.x - at.x, goal.z - at.z]
    const distance = Math.hypot(dx, dz)
    const still = upset && (fright === 'hide' || fright === 'freeze' || fright === 'claws')
    let effort = fleeing ? 1 : still || distance < 0.3 ? 0 : 1
    let wanted = Math.atan2(dx, dz)
    if (upset && fright !== 'none' && fright !== 'hide' && fright !== 'freeze') wanted = Math.atan2(dolphin.x - at.x, dolphin.z - at.z)
    else if (sideways) {
      // Walk with whichever side is nearer to pointing the right way.
      const left = Math.cos(wanted - walker.yaw - Math.PI / 2) > 0 ? -Math.PI / 2 : Math.PI / 2
      wanted += left
    }
    const off = Math.atan2(Math.sin(wanted - walker.yaw), Math.cos(wanted - walker.yaw))
    if (effort > 0 || upset && fright === 'claws') walker.yaw += clamp(off, -(fleeing ? 6 : 1.4) * dt, (fleeing ? 6 : 1.4) * dt)
    // Turn first, then go.
    if (!fleeing && Math.abs(off) > 0.7) effort *= 0.25
    walker.effort += (effort - walker.effort) * (1 - Math.exp(-6 * dt))

    if (fleeing) velocity.multiplyScalar(Math.exp(-(fright === 'flip' ? 2 : 0.8) * dt))
    else {
      // The conch goes in heaves, everyone else steadily.
      const heave = species.stride < 3 ? Math.max(0, Math.sin(walker.phase)) ** 2 * 2 : 1
      const pace = distance > 0.01 ? speed * walker.effort * heave / distance : 0
      velocity.x += (dx * pace - velocity.x) * (1 - Math.exp(-8 * dt))
      velocity.z += (dz * pace - velocity.z) * (1 - Math.exp(-8 * dt))
    }
    velocity.y -= 5 * dt
    at.addScaledVector(velocity, dt)
    // Look for obstacles at body height, not underfoot.
    probe.set(at.x, at.y + 0.5, at.z)
    if (solids.push(probe, 0.45)) {
      const [sx, sz] = [probe.x - at.x, probe.z - at.z]
      const shove = Math.min(1, 3 * dt / Math.max(Math.hypot(sx, sz), 1e-6))
      at.x += sx * shove
      at.z += sz * shove
      walker.restUntil = Math.min(walker.restUntil, time + 0.5)
    }
    const ground = floorAt(at.x, at.z)
    if (at.y <= ground) {
      at.y = ground
      velocity.y = Math.max(0, velocity.y)
    }
    const afloat = at.y > ground + 0.15

    const quick = fleeing && fright === 'swim' ? 2.2 : 1
    walker.phase += species.stride * (0.15 + walker.effort) * quick * dt
    const curl = fright === 'hide' ? Number(upset) : fleeing && fright === 'flip' ? 0.5 + Math.sin(time * 26) * 0.5 : 0
    walker.curl += (curl - walker.curl) * (1 - Math.exp(-(fright === 'hide' && !upset ? 1.5 : 18) * dt))
    walker.claws += (Number(upset && fright !== 'hide' && fright !== 'freeze' && !fleeing) - walker.claws) * (1 - Math.exp(-6 * dt))

    // Stand square on the slope.
    normal.set(floorAt(at.x - 0.4, at.z) - floorAt(at.x + 0.4, at.z), 0.8, floorAt(at.x, at.z - 0.4) - floorAt(at.x, at.z + 0.4))
    if (afloat) normal.set(0, 1, 0)
    turn.setFromUnitVectors(UP, normal.normalize()).multiply(spin.setFromAxisAngle(UP, walker.yaw))
    walker.herd.draw(at, turn, size, [walker.phase, afloat ? 1 : walker.effort, walker.claws, walker.curl])
  }
}

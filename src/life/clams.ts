import { Color, SphereGeometry, Vector3, type BufferGeometry, type Quaternion, type Scene } from 'three'
import { sheet } from '@/coral'
import { place } from '@/layout'
import { join, paint } from '@/life/anatomy'
import { between, ease, settle, smooth, threat, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** How far each half of the shell leans out from its hinge when open, in radians. */
const OPEN = 0.36
/** Where the pearl sits, between the lips. */
const PEARL = 0.86
/** folds is the wave along the lip. Both halves share it, so they fit together when shut. */
const folds = (x: number) => Math.cos(x * Math.PI * 2.5)

/** The clam lies on its hinge, and the shells open upward. Parts: 0 is shell, 1 is mantle, 2 is the pearl. */
function clam(): BufferGeometry {
  const parts: BufferGeometry[] = []
  const lip = (x: number) => 0.98 - x * x * 0.3
  for (const side of [-1, 1]) {
    const valve = sheet(20, 5, (u, v, out) => {
      const t = u * 2 - 1
      const wave = folds(t) * v
      const bulge = 0.05 + 0.5 * Math.sin(Math.PI * 0.8 * v ** 0.8)
      // Growth rings make small steps up the outside.
      const ring = Math.round(v * 5) % 2 ? 0.035 : 0
      const y = 0.02 + (lip(t) + wave * 0.11) * v
      out.set(t * (0.5 + 0.52 * Math.sqrt(v)), y, side * (bulge + ring) * (1 - t * t * 0.45) + wave * 0.11)
    })
    parts.push(paint(valve, ({ x, y }) => {
      return y > 0.86 ? '#fffdf2' : folds(x) > 0.3 ? '#ffe9c4' : y > 0.5 ? '#e9c39a' : '#c99a86'
    }, 0, () => side))
  }
  // The mantle is one soft cloth that lies over both lips and dips in the middle, where the pearl is.
  const speckle = ['#1b3cff', '#7a1fe0', '#00c9b7', '#2a7bff', '#12e08a', '#4a1fd0', '#19b9ff']
  let index = 0
  const mantle = sheet(22, 6, (u, v, out) => {
    const [t, across] = [u * 2 - 1, v * 2 - 1]
    const [far, wave] = [Math.abs(across), folds(t) * Math.abs(across)]
    const y = 0.58 + 0.52 * Math.sin(Math.min(1, far * 1.12) * 1.75) * (1 - t * t * 0.4) - smooth(0.8, 1, far) * 0.12
    out.set(t * (0.8 + 0.17 * far), y + wave * 0.1, across * (0.46 * (1 - t * t * 0.4) + 0.05) + wave * 0.1)
  })
  parts.push(paint(mantle, ({ z }) => {
    const [row, spot] = [Math.floor(index / 23), index++ % 23]
    if (row === 3) return '#14062e'
    // Bright rims, then spots, as if someone had spilt ink.
    return row === 0 || row === 6 ? '#9dfff0' : speckle[(spot * 5 + row * 3 + (z > 0 ? 1 : 0)) % speckle.length]
  }, 1))
  const pearl = new SphereGeometry(0.2, 10, 7).translate(0, PEARL, 0)
  parts.push(paint(pearl, ({ x, y }) => y - PEARL > 0.07 ? '#ffffff' : x > 0 ? '#ffe3f2' : '#dff2ff', 2))
  return join(parts)
}

// Mood: phase of the ripple along the mantle, how far shut, how big the pearl is.
const SHUT = `
  if (uv.x < 0.5) {
    float turn = -uv.y * aMood.y * ${OPEN.toFixed(3)};
    float up = position.y - 0.04;
    transformed.y = 0.04 + up * cos(turn) - position.z * sin(turn);
    transformed.z = up * sin(turn) + position.z * cos(turn);
  } else if (uv.x < 1.5) {
    float loose = 1.0 - aMood.y;
    transformed.y += sin(aMood.x + position.x * 7.0 + position.z * 4.0) * 0.025 * loose - aMood.y * 0.32;
    transformed.z *= 0.2 + 0.8 * loose;
    transformed.x *= 0.82 + 0.18 * loose;
  } else {
    transformed.x *= aMood.z;
    transformed.y = ${PEARL.toFixed(3)} - aMood.y * 0.28 + (position.y - ${PEARL.toFixed(3)}) * aMood.z;
    transformed.z *= aMood.z;
  }
`

/** How far shut each jerk brings it, from open to closed. */
const JERKS = [0, 0.4, 0.75, 1]

export type Clam = {
  at: Vector3; turn: Quaternion; size: number; pearl: number; phase: number; tint: Color
  shut: number
  /** Which jerk it is at, and how long until the next one. */
  jerk: number; wait: number
  /** How much longer it stays shut. */
  wary: number
}

/**
 * Giant clams never move from their place. They sunbathe wide open. A shadow or a wave of water makes them pull shut
 * in a few hard jerks, and they take their time to open again.
 */
export class Clams implements Life {
  clams: Clam[] = []
  #herd: Herd
  #view = new View()

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const near = [[-9, 2], [11, 14], [10, -20], [-13, 28], [14, 46]]
    for (const [x, z] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 7)]) {
      // One large, and sometimes a smaller one beside it.
      const count = random() < 0.45 ? 2 : 1
      for (let n = 0; n < count; n++) {
        const size = n ? between(random, 0.7, 0.95) : between(random, 1.25, 1.65)
        const at = settle(solids, x + n * 3, z + n * 2, Math.min(1.5, size))
        const yaw = random() * 6.283
        const [ax, az] = [Math.cos(yaw) * 0.5 * size, -Math.sin(yaw) * 0.5 * size]
        // The solid ends below the lips, so a curious nose can come close.
        solids.add({
          a: { x: at.x + ax, y: at.y + 0.42 * size, z: at.z + az },
          b: { x: at.x - ax, y: at.y + 0.42 * size, z: at.z - az },
          radius: 0.46 * size,
        })
        this.clams.push({
          at: at.setY(at.y - 0.06 * size), turn: facing(new Vector3(Math.sin(yaw), 0, Math.cos(yaw))), size,
          pearl: n === 0 && this.clams.length % 3 === 0 ? 1 : 0, phase: random() * 6,
          tint: new Color().setHSL(random(), 0.5, 0.88), shut: 0, jerk: 0, wait: 0, wary: 0,
        })
      }
    }
    this.#herd = new Herd(scene, clam(), living(SHUT, { roughness: 0.2 }), this.clams.length, 65).as('giant-clam')
  }

  update({ camera, dolphin, velocity, dt, puff }: Around) {
    this.#view.aim(camera)
    this.#herd.begin(camera)
    for (const clam of this.clams) {
      const { at, size } = clam
      const away = at.distanceTo(dolphin)
      if (away > 110) continue
      // A quick dolphin is felt from further off, and one right overhead throws a shadow.
      const overhead = Math.hypot(at.x - dolphin.x, at.z - dolphin.z) < 2.5 && dolphin.y - at.y < 9
      const alarmed = threat(at, dolphin, velocity, 7) > 0.16 || overhead
      if (alarmed) clam.wary = 3.5 + size
      else clam.wary -= dt
      clam.wait -= dt
      if (alarmed && clam.jerk < JERKS.length - 1 && clam.wait <= 0) {
        clam.jerk++
        clam.wait = 0.26
        if (clam.jerk === 1 && away < 30) puff(at.x, at.y + size, at.z, 4)
      }
      if (clam.wary <= 0) {
        // Opening is a slow, even stretch.
        clam.shut = Math.max(0, clam.shut - dt * 0.16)
        clam.jerk = 0
      } else clam.shut += (Math.max(JERKS[clam.jerk], clam.shut) - clam.shut) * ease(16, dt)
      clam.phase += dt * 1.3
      if (this.#view.shows(at, size * 1.5))
        this.#herd.draw(at, clam.turn, size, [clam.phase, clam.shut, clam.pearl], clam.tint)
    }
    this.#herd.end()
  }
}

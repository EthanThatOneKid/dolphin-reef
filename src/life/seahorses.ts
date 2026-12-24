import { Color, CylinderGeometry, Vector3, type BufferGeometry, type Scene } from 'three'
import { sheet } from '@/coral'
import { place } from '@/layout'
import { ball, curve, join, paint } from '@/life/anatomy'
import { between, ease, settle, smooth, swing, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** How far up a stem of size 1 a tail holds on, and how tall such a stem is. */
const [GRIP, STEM] = [0.75, 1.5]
/** Seahorses are among the slowest fish there are. */
const FASTEST = 0.75
/** The nearest a dolphin may come before they stop dancing and hold on. */
const SHY = 5.5
const DANCE = 15

/** bodyAt is the line from the crown down to the tip of the curled tail: y, z, half as wide, half as deep. */
const BODY = curve([
  [0, 0, 1.02, -0.36, 0.05, 0.05], [1, 0, 0.94, -0.43, 0.075, 0.08], [2, 0, 0.82, -0.46, 0.065, 0.07],
  [3, 0, 0.68, -0.4, 0.1, 0.12], [4, 0, 0.52, -0.33, 0.13, 0.17], [5, 0, 0.36, -0.36, 0.1, 0.11],
  [6, 0, 0.22, -0.38, 0.062, 0.064], [7, 0, 0.09, -0.33, 0.045, 0.045], [8, 0, 0.02, -0.2, 0.038, 0.038],
])

/** The tail ends in a curl round the stem, which stands at x = z = 0. The curl leans, so it shows from every side. */
function curl(t: number, out: Vector3) {
  const [angle, r] = [Math.PI * (1 - t * 2.9), 0.105 - t * 0.025]
  const [along, across] = [Math.cos(angle) * r, Math.sin(angle) * r]
  return out.set(across * 0.7 - t * 0.05, -across * 0.7 - 0.02 + t * 0.03, along)
}

function seahorse(): BufferGeometry {
  const rows = 38
  const [middle, before, after, side, back] = [0, 0, 0, 0, 0].map(() => new Vector3())
  const place = (v: number, out: Vector3) => {
    if (v > 0.68) return curl((v - 0.68) / 0.32, out)
    const [x, y, z] = Array.from(BODY(v / 0.68 * 8))
    // Blend into the start of the curl, which is at z = -0.105.
    const join = smooth(0.58, 0.68, v)
    return out.set(x, y + (-0.02 - y) * join, z + (-0.105 - z) * join)
  }
  const skin = sheet(8, rows, (u, v, out) => {
    place(v, middle)
    place(Math.max(0, v - 0.012), before)
    place(Math.min(1, v + 0.012), after)
    after.sub(before).normalize()
    side.set(1, 0, 0).addScaledVector(after, -after.x).normalize()
    back.crossVectors(after, side)
    const [, , , wide, deep] = Array.from(BODY(Math.min(8, v / 0.68 * 8)))
    // Every other row stands out: seahorses wear bony rings.
    const ring = v < 0.12 ? 1 : (Math.round(v * rows) % 2 ? 1.07 : 0.9) * (v > 0.68 ? 1 - (v - 0.68) * 1.9 : 1)
    const angle = u * Math.PI * 2
    out.copy(middle).addScaledVector(side, Math.cos(angle) * wide * ring)
      .addScaledVector(back, Math.sin(angle) * deep * ring)
  })
  const stripe = ({ x, y, z }: Vector3) => {
    if (y > 0.3 && y < 0.8 && z > -0.33 && Math.abs(x) < 0.09) return '#fffbe0'
    return Math.sin(y * 42 + z * 14) > 0.35 ? '#d88a4a' : '#ffe9b8'
  }
  // The head is held level, at a right angle to the neck.
  const snout = curve([
    [-0.46, 0.92, 0.05], [-0.4, 0.93, 0.085], [-0.31, 0.915, 0.085], [-0.24, 0.885, 0.05], [-0.16, 0.86, 0.031],
    [-0.06, 0.835, 0.028], [-0.015, 0.825, 0.042],
  ])
  const head = sheet(7, 9, (u, v, out) => {
    const z = -0.46 + v * 0.445
    const [y, r] = Array.from(snout(z))
    out.set(Math.cos(u * Math.PI * 2) * r * 0.9, y + Math.sin(u * Math.PI * 2) * r, z)
  })
  const parts = [
    paint(skin, stripe), paint(head, ({ z }) => z > -0.05 ? '#d88a4a' : z > -0.2 && z < -0.17 ? '#d88a4a' : '#ffe9b8'),
  ]
  // The little crown.
  for (const [x, z, lean] of [[0, -0.37, 0], [0.04, -0.4, 0.4], [-0.04, -0.4, -0.4], [0, -0.44, 0]]) {
    const spike = new CylinderGeometry(0.005, 0.026, 0.13, 4, 1, true).rotateZ(-lean).translate(x, 1.05, z)
    parts.push(paint(spike, '#ffcf6a'))
  }
  // The fin on the back does nearly all the pushing, and the ones by the ears steer.
  const fin = sheet(9, 2, (u, v, out) => {
    const y = 0.35 + u * 0.24
    const [, , root, , deep] = Array.from(BODY(4.9 - u * 1.3))
    out.set(0, y + v * 0.05, root - deep * 0.85 - v * 0.2 * Math.sin(Math.PI * (0.14 + u * 0.74)))
  })
  parts.push(paint(fin, ({ z }) => z < -0.6 ? '#ffffff' : '#ffd98a', 1, ({ z }) => smooth(-0.45, -0.66, z)))
  for (const way of [-1, 1]) {
    const ear = sheet(3, 1, (u, v, out) => {
      const angle = (u - 0.5) * 1.7
      out.set(way * (0.065 + v * 0.06), 0.87 + Math.sin(angle) * 0.1 * v, -0.42 - Math.cos(angle) * 0.1 * v)
    })
    parts.push(paint(ear, '#fff6d0', 1, ({ x }) => smooth(0.06, 0.13, Math.abs(x)) * 0.5))
    parts.push(paint(ball(way * 0.07, 0.94, -0.33, 0.034, 7), '#fff3a0'))
    parts.push(paint(ball(way * 0.083, 0.942, -0.322, 0.026, 6), '#0a0d16'))
  }
  return join(parts)
}

// Mood: phase of the fins, how much the body sways, how far it leans back.
const SWIM = `
  transformed.x += uv.x * uv.y * sin(aMood.x + position.y * 34.0) * 0.055;
  float high = max(position.y, 0.0);
  transformed.x += aMood.y * high * high * 0.12;
  transformed.z -= aMood.z * high * high * 0.3;
`

/** stalk is one stem of a seagrass-like plant, with leaves that start low and leave the top half bare. */
function stalk(): BufferGeometry {
  const green = ({ y }: Vector3) => y > 1.2 ? '#e2ff8a' : y > 0.7 ? '#9be23c' : y > 0.3 ? '#4fbf2a' : '#2a8f2a'
  const stem = sheet(5, 7, (u, v, out) => {
    const r = 0.042 - v * 0.018
    out.set(Math.cos(u * Math.PI * 2) * r, -0.1 + v * (STEM + 0.1), Math.sin(u * Math.PI * 2) * r)
  })
  const parts = [paint(stem, green)]
  for (let i = 0; i < 6; i++) {
    const [angle, tall, far] = [i * 2.4, 0.55 + (i * 7 % 5) * 0.13, 0.25 + (i * 3 % 4) * 0.08]
    const leaf = sheet(1, 4, (u, v, out) => {
      const wide = (u - 0.5) * 0.12 * Math.sin(Math.PI * (0.12 + v * 0.82))
      const away = 0.03 + far * v * v
      out.set(
        Math.cos(angle) * away - Math.sin(angle) * wide, tall * v, Math.sin(angle) * away + Math.cos(angle) * wide,
      )
    })
    parts.push(paint(leaf, green))
  }
  return join(parts)
}

// The same bend is worked out in "bend" below, so that a tail stays on its stem.
const SWAY = `
  float tall = max(position.y, 0.0);
  transformed.x += sin(aMood.x) * 0.075 * tall * tall;
  transformed.z += cos(aMood.x * 0.8) * 0.05 * tall * tall;
`

type Stem = { at: Vector3; size: number; phase: number }

type Horse = {
  at: Vector3; velocity: Vector3; yaw: number; stem: number
  /** How firmly the tail holds on, from 0 to 1. */
  grip: number
  phase: number; effort: number; lean: number; glow: number
  size: number; tint: Color
}

/** Pair is two seahorses who stay together for life, and the bed of stems that is their home. */
type Pair = { middle: Vector3; stems: Stem[]; horses: [Horse, Horse]; danceAt: number; danced: number; spin: number }

const TINTS = ['#ffd21a', '#ff8a1f', '#ff6fae', '#b98cff', '#ff5a4a', '#8fe04a']

/**
 * Seahorses live in pairs. They spend the day holding on to a stem and swaying with it. Every so often the two let go
 * and greet each other: they meet, brighten, and circle face to face as they rise, then sink back to the stems.
 */
export class Seahorses implements Life {
  /** For looking and testing. */
  pairs: Pair[] = []
  #horses: Herd
  #stems: Herd
  #goal = new Vector3()
  #want = new Vector3()
  #view = new View()
  #way = new Vector3()
  #middle = new Vector3()
  #still = facing(new Vector3(0, 0, 1))
  #turn = facing(new Vector3(0, 0, 1))
  #shade = new Color()

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const near = [[9, -8], [-11, 6], [12, 34], [-24, -14]]
    for (const [x, z] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 5)]) {
      const middle = settle(solids, x, z, 1.4)
      const stems = Array.from({ length: 9 }, (_, i): Stem => {
        const [angle, away] = [i * 2.4 + random() * 0.5, 0.62 * Math.sqrt(i + 0.3)]
        return {
          at: settle(solids, middle.x + Math.cos(angle) * away, middle.z + Math.sin(angle) * away, 0.2),
          size: between(random, 0.95, 1.45), phase: random() * 6,
        }
      })
      const tint = Math.floor(random() * TINTS.length)
      const horses = [0, 1].map((i): Horse => ({
        at: this.#hold(stems[i], 0, new Vector3()), velocity: new Vector3(), yaw: random() * 6.283, stem: i, grip: 1,
        phase: random() * 6, effort: 0, lean: 0, glow: 0,
        // The female is a little larger.
        size: i ? 1 : 1.12, tint: new Color(TINTS[(tint + i) % TINTS.length]),
      })) as [Horse, Horse]
      this.pairs.push(
        { middle, stems, horses, danceAt: between(random, 4, 16), danced: -1, spin: random() < 0.5 ? 1 : -1 },
      )
    }
    this.#horses = new Herd(scene, seahorse(), living(SWIM), this.pairs.length * 2, 42).as('seahorse')
    this.#stems = new Herd(scene, stalk(), living(SWAY, { roughness: 0.4 }), this.pairs.length * 9, 50)
  }

  /** The place on a stem where a tail goes, now that the stem bends. */
  #hold({ at, size, phase }: Stem, time: number, out: Vector3) {
    const bend = size * GRIP * GRIP
    const sway = time * 1.1 + phase
    return out.set(at.x + Math.sin(sway) * 0.075 * bend, at.y + size * GRIP, at.z + Math.cos(sway * 0.8) * 0.05 * bend)
  }

  /** think says when a pair starts or stops dancing. */
  #think(pair: Pair, near: number, dt: number) {
    if (pair.danced >= 0) {
      pair.danced += dt
      if (pair.danced < DANCE && near > SHY) return
      pair.danced = -1
      pair.danceAt = between(Math.random, 14, 30)
      // They often come down on other stems, still side by side.
      const first = Math.floor(Math.random() * pair.stems.length)
      const [one, other] = pair.horses
      one.stem = first
      const { at } = pair.stems[first]
      other.stem = pair.stems.reduce((best, stem, i) => {
        return i !== first && (best === first || stem.at.distanceTo(at) < pair.stems[best].at.distanceTo(at)) ? i : best
      }, first)
    } else if (near > SHY + 2) {
      pair.danceAt -= dt
      if (pair.danceAt < 0) pair.danced = 0
    }
  }

  #move(pair: Pair, horse: Horse, index: number, near: number, { dolphin, time, dt, solids }: Around) {
    const { at, velocity } = horse
    const other = pair.horses[1 - index]
    const dancing = pair.danced >= 0
    let yaw: number
    let reached = false
    if (dancing) {
      const share = pair.danced / DANCE
      const angle = pair.danced * 0.95 * pair.spin + index * Math.PI
      // Up slowly, and part of the way down again together.
      const rise = 1.5 * smooth(0.08, 0.7, share) * (1 - 0.6 * smooth(0.75, 1, share))
      this.#goal.set(
        pair.middle.x + Math.cos(angle) * 0.3, pair.middle.y + 1.55 + rise, pair.middle.z + Math.sin(angle) * 0.3,
      )
      yaw = Math.atan2(other.at.x - at.x, other.at.z - at.z)
      horse.grip = Math.max(0, horse.grip - dt * 1.2)
    } else {
      this.#hold(pair.stems[horse.stem], time, this.#goal)
      reached = at.distanceTo(this.#goal) < 0.12
      horse.grip = Math.min(1, Math.max(0, horse.grip + (reached ? 0.8 : -1) * dt))
      // Hold on, and turn the back to whoever is staring. Otherwise face more or less toward the partner.
      yaw = near < SHY ? Math.atan2(at.x - dolphin.x, at.z - dolphin.z)
        : horse.grip < 0.5 ? Math.atan2(this.#goal.x - at.x, this.#goal.z - at.z)
          : Math.atan2(other.at.x - at.x, other.at.z - at.z) + Math.sin(time * 0.13 + index * 2) * 0.9
    }
    this.#want.subVectors(this.#goal, at).multiplyScalar(1.6).clampLength(0, FASTEST)
    velocity.lerp(this.#want, ease(2.2, dt))
    at.addScaledVector(velocity, dt * (1 - horse.grip))
    // A firm tail goes wherever its stem goes.
    if (reached) at.lerp(this.#goal, horse.grip * ease(8, dt))
    else if (horse.grip === 0) solids.push(at, 0.25)
    horse.yaw = swing(horse.yaw, yaw, ease(near < SHY ? 3 : 1.6, dt), 2.6 * dt)
    // The fin never quite stops, and whirrs when the animal swims.
    horse.effort += ((1 - horse.grip) * 0.7 + (near < SHY ? 0.3 : 0) - horse.effort) * ease(3, dt)
    horse.phase += (7 + horse.effort * 26) * dt
    horse.lean += ((near < SHY ? 0.5 : dancing ? -0.12 : 0.1) - horse.lean) * ease(2, dt)
    horse.glow += (Number(dancing) - horse.glow) * ease(0.9, dt)
  }

  update(around: Around) {
    const { camera, dolphin, time } = around
    this.#view.aim(camera)
    this.#horses.begin(camera)
    this.#stems.begin(camera)
    for (const pair of this.pairs) {
      if (pair.middle.distanceTo(dolphin) > 80) continue
      const near = this.#middle.addVectors(pair.horses[0].at, pair.horses[1].at).multiplyScalar(0.5).distanceTo(dolphin)
      this.#think(pair, near, around.dt)
      pair.horses.forEach((horse, i) => {
        this.#move(pair, horse, i, near, around)
        facing(this.#way.set(Math.sin(horse.yaw), 0, Math.cos(horse.yaw)), 0, this.#turn)
        const pulse = horse.glow * (0.42 + 0.14 * Math.sin(time * 3))
        this.#shade.copy(horse.tint).multiplyScalar(1 + pulse)
        if (this.#view.shows(horse.at, 1.6))
          this.#horses.draw(
            horse.at, this.#turn, horse.size, [horse.phase, Math.sin(time * 1.1 + i), horse.lean], this.#shade,
          )
      })
      if (!this.#view.shows(pair.middle, 5)) continue
      for (const { at, size, phase } of pair.stems) this.#stems.draw(at, this.#still, size, [time * 1.1 + phase])
    }
    this.#horses.end()
    this.#stems.end()
  }
}

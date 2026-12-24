import { Color, MathUtils, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { floorAt } from '@/ground'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { ball, surface } from '@/life/parts'
import type { Solids } from '@/solids'

const { clamp, smoothstep } = MathUtils

/**
 * aPart is the direction of an arm and, last, how far out along it. aMood is a phase, how much the arms
 * snake from side to side, how much they lift, and how hard they beat up and down for swimming.
 */
const MOTION = `
  float out1 = aPart.w;
  float each = aPart.x * 5.0;
  float snake = sin(aMood.x * 2.0 + each - out1 * 5.0) * out1 * out1 * aMood.y;
  transformed.xz += vec2(-sin(aPart.x), cos(aPart.x)) * snake * 0.35;
  transformed.y += out1 * out1 * aMood.z * (0.5 + 0.5 * sin(aMood.x + each)) * 0.3;
  // Every other arm goes up while its neighbours come down.
  transformed.y += out1 * aMood.w * sin(aMood.x * 6.0 + aPart.y * 3.1416) * 0.5;
`

const mix = new Color()

type Look = {
  arms: number
  /** How far the notch between two arms reaches, against 1 for the tips, and how sharply arms taper. */
  notch: number; taper: number
  height: number
  paint: (arm: number, out: number, ridge: number) => Color
}

/** star is a cushion with arms. */
function star({ arms, notch, taper, height, paint }: Look): BufferGeometry {
  const ridge = (u: number) => Math.abs(Math.cos(u * arms * Math.PI))
  const reach = (u: number) => notch + (1 - notch) * ridge(u) ** taper
  // The number of columns is a multiple of the arms, so that every tip gets a point.
  return surface(arms * 8, 9, (u, v, out) => {
    // Up over the back from the middle to the rim, then a little way under.
    const away = Math.min(1, v / 0.85) * (v > 0.85 ? 1 - (v - 0.85) * 1.4 : 1)
    const angle = u * Math.PI * 2
    const far = away * reach(u)
    const dome = v > 0.85 ? 0.02 : height * Math.sqrt(1 - away ** 2.4) * (0.45 + 0.55 * ridge(u)) + 0.05
    out.set(Math.cos(angle) * far, dome, Math.sin(angle) * far)
  }, (u, v) => paint(u * arms, Math.min(1, v / 0.85), ridge(u)), (u, v, out) => {
    const arm = Math.round(u * arms)
    out[0] = arm / arms * Math.PI * 2
    out[1] = arm % 2
    out[3] = Math.max(0, Math.min(1, v / 0.85) * reach(u) - notch * 0.6)
  })
}

const between = (from: string, to: string) => {
  const [a, b] = [new Color(from), new Color(to)]
  return (share: number) => mix.lerpColors(a, b, clamp(share, 0, 1))
}

function common() {
  const tone = between('#ff6a1f', '#ffe2a0')
  // Pale knobs in rows.
  return star({ arms: 5, notch: 0.34, taper: 1.6, height: 0.26, paint: (_, out, ridge) => tone(ridge ** 10 * (0.5 + 0.5 * Math.sin(out * 34))) })
}

function blue() {
  const tone = between('#1838e8', '#4fd0ff')
  return star({ arms: 5, notch: 0.2, taper: 3.4, height: 0.2, paint: (_, out, ridge) => tone(out * 0.7 + ridge ** 14 * 0.3) })
}

function cushion() {
  const [tone, spots] = [between('#ff3f8e', '#ffd0e4'), between('#ff3f8e', '#ffe14d')]
  return star({ arms: 5, notch: 0.8, taper: 1, height: 0.46, paint: (arm, out, ridge) =>
    Math.sin(arm * 12.566) * Math.sin(out * 22) > 0.4 ? spots(1) : tone(ridge ** 6 * 0.6) })
}

function sunflower() {
  const tone = between('#8a2be2', '#ffb13d')
  return star({ arms: 20, notch: 0.5, taper: 1.4, height: 0.2, paint: (_, out) => tone(1.15 - out * 1.2) })
}

function crown() {
  const tone = between('#5a2a8f', '#ff5a4f')
  const body = star({ arms: 14, notch: 0.62, taper: 1.2, height: 0.24, paint: (_, out, ridge) => tone(ridge * out) })
  // Long poisonous spines, all over the back.
  const thorns = Array.from({ length: 70 }, (_, i) => {
    const [angle, far] = [i * 2.4, Math.sqrt((i + 0.5) / 70) * 0.88]
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far]
    return surface(3, 1, (u, v, out) => {
      const [turn, width] = [u * Math.PI * 2, 0.028 * (1 - v)]
      out.set(x * (1 + v * 0.2) + Math.cos(turn) * width, 0.18 - far * 0.1 + v * 0.3, z * (1 + v * 0.2) + Math.sin(turn) * width)
    }, (_, v) => v > 0.5 ? new Color('#ffd34d') : new Color('#e8325a'), (_, __, out) => {
      out[0] = angle
      out[3] = Math.max(0, far - 0.37)
    })
  })
  return mergeGeometries([body, ...thorns])
}

function brittle() {
  const bands = between('#2a1a4a', '#7dffd8')
  const arms = Array.from({ length: 5 }, (_, i) => {
    const angle = i / 5 * Math.PI * 2
    return surface(4, 22, (u, v, out) => {
      const [turn, width] = [u * Math.PI * 2, 0.055 * (1 - v * 0.85)]
      const [far, side] = [0.12 + v * 1.15, Math.sin(turn) * width]
      out.set(Math.cos(angle) * far - Math.sin(angle) * side, 0.08 + Math.cos(turn) * width, Math.sin(angle) * far + Math.cos(angle) * side)
    }, (_, v) => bands(smoothstep(Math.sin(v * 50), -0.2, 0.2)), (_, v, out) => {
      out[0] = angle
      out[1] = i % 2
      out[3] = v
    })
  })
  return mergeGeometries([ball(0.17, 0, 0.09, 0, '#3f2a70'), ball(0.1, 0, 0.2, 0, '#7dffd8'), ...arms])
}

/** feather is a crinoid: ten or twenty fern-like arms held up in a bowl to comb the current. */
function feather() {
  const tone = between('#ff2f5e', '#ffe14d')
  const fronds = Array.from({ length: 14 }, (_, i) => {
    const [angle, tall] = [i / 14 * Math.PI * 2, i % 2 ? 1.05 : 0.8]
    return surface(4, 26, (u, v, out) => {
      const across = u * 2 - 1
      // Combs of fine side branches, drawn as a jagged edge.
      const width = Math.abs(across) < 0.6 ? 0.03 : (0.05 + 0.12 * Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.08))) * (Math.round(v * 26) % 2 ? 1 : 0.45)
      const far = 0.06 + Math.sin(v * 1.9) * 0.72
      out.set(
        Math.cos(angle) * far - Math.sin(angle) * across * width,
        0.24 + v * tall - v * v * 0.2 + Math.abs(across) * width * 0.4,
        Math.sin(angle) * far + Math.cos(angle) * across * width,
      )
    }, (u, v) => tone(Math.abs(u * 2 - 1) * 0.75 + v * 0.25), (_, v, out) => {
      out[0] = angle
      out[1] = i % 2
      out[3] = v
    })
  })
  return mergeGeometries([ball(0.12, 0, 0.2, 0, '#8a1030'), ...fronds])
}

type Species = {
  id: string; shape: () => BufferGeometry; count: number; size: number; speed: number
  /** How much its arms snake and lift as it goes. */
  snake: number; lift: number
  swims?: boolean
}
const SPECIES: readonly Species[] = [
  { id: 'common-star', shape: common, count: 12, size: 0.75, speed: 0.05, snake: 0.12, lift: 0.5 },
  { id: 'blue-star', shape: blue, count: 9, size: 0.85, speed: 0.05, snake: 0.3, lift: 0.4 },
  { id: 'cushion-star', shape: cushion, count: 7, size: 0.7, speed: 0.03, snake: 0, lift: 0.1 },
  // The sprinter among them, on fifteen thousand tube feet.
  { id: 'sunflower-star', shape: sunflower, count: 5, size: 1.35, speed: 0.28, snake: 0.35, lift: 0.5 },
  { id: 'crown-of-thorns', shape: crown, count: 5, size: 1.1, speed: 0.07, snake: 0.1, lift: 0.3 },
  // Brittle stars row themselves along with their arms, never still.
  { id: 'brittle-star', shape: brittle, count: 14, size: 0.85, speed: 0.4, snake: 1, lift: 0.4 },
  { id: 'feather-star', shape: feather, count: 9, size: 1.05, speed: 0.04, snake: 0.18, lift: 0.3, swims: true },
]

type Star = {
  species: Species; herd: Herd; size: number
  at: Vector3; home: Vector3; goal: Vector3; velocity: Vector3
  yaw: number; phase: number; going: number; beat: number
  restUntil: number; swimUntil: number
}

/**
 * Starfish. They creep over the bottom on tube feet, alone, feeling ahead with the tips of their arms, for
 * minutes at a time. None of them can run from a dolphin, except feather stars, which let go of the bottom
 * and swim by beating every other arm in turn, then parachute down.
 */
export class Starfish implements Life {
  #stars: Star[] = []
  #herds: Herd[] = []

  constructor(scene: Scene, random: () => number, solids: Solids) {
    for (const [kind, species] of SPECIES.entries()) {
      const herd = new Herd(scene, species.shape(), living(MOTION, { roughness: 0.4 }, 'attribute vec4 aPart;'), species.count, 55).as(species.id)
      this.#herds.push(herd)
      for (let i = 0; i < species.count; i++) {
        const at = new Vector3()
        // The first few of each live near the start. Only open ground will do.
        for (let tries = 0; tries < 30; tries++) {
          const [angle, away] = [(kind + i * 1.7) * 2.4 + random(), i < 4 ? 8 + random() * 26 : 35 + random() * 90]
          at.set(Math.cos(angle) * away, 0, 5 + Math.sin(angle) * away)
          at.y = floorAt(at.x, at.z)
          if (at.y < -3 && !solids.push(probe.copy(at).setY(at.y + 0.7), 0.8)) break
        }
        this.#stars.push({
          species, herd, at, home: at.clone(), goal: at.clone(), velocity: new Vector3(), size: species.size * (0.75 + random() * 0.5),
          yaw: random() * 6.283, phase: random() * 40, going: 0, beat: 0, restUntil: random() * 8, swimUntil: 0,
        })
      }
    }
  }

  /** places is where they all are, for tests. */
  get places(): readonly { at: Vector3; swims: boolean }[] {
    return this.#stars.map(({ at, species }) => ({ at, swims: Boolean(species.swims) }))
  }

  update(around: Around) {
    for (const herd of this.#herds) herd.begin(around.camera)
    for (const star of this.#stars) this.#creep(star, around)
    for (const herd of this.#herds) herd.end()
  }

  #creep(star: Star, { dolphin, velocity: wake, solids, time, dt }: Around) {
    const { species, at, goal, home, velocity } = star
    const near = at.distanceTo(dolphin)
    if (near > 70) return
    if (species.swims && near < 4.5 && wake.lengthSq() > 25 && time > star.swimUntil + 3) {
      star.swimUntil = time + 3 + Math.random() * 2
      goal.set(at.x - dolphin.x, 0, at.z - dolphin.z).setLength(6).add(at)
    }
    const swimming = time < star.swimUntil
    if (!swimming && time > star.restUntil) {
      const [angle, away] = [Math.random() * 6.283, Math.random() * 3]
      goal.set(home.x + Math.cos(angle) * away, 0, home.z + Math.sin(angle) * away)
      star.restUntil = time + 6 + Math.random() * 14
    }
    const ground = floorAt(at.x, at.z)
    const afloat = at.y > ground + 0.05
    const [dx, dz] = [goal.x - at.x, goal.z - at.z]
    const distance = Math.hypot(dx, dz)
    const moving = distance > 0.15 && (swimming || !afloat)
    star.going += (Number(moving) - star.going) * (1 - Math.exp(-2 * dt))
    star.beat += (Number(swimming) - star.beat) * (1 - Math.exp(-3 * dt))
    const pace = moving ? (swimming ? 1.2 : species.speed) / distance : 0
    const ease = 1 - Math.exp(-3 * dt)
    velocity.x += (dx * pace - velocity.x) * ease
    velocity.z += (dz * pace - velocity.z) * ease
    // Up while it beats its arms, then down like a parachute.
    velocity.y += ((swimming ? 0.9 : -0.6) - velocity.y) * ease
    at.addScaledVector(velocity, dt)
    if (swimming) solids.push(at, 0.6)
    at.y = Math.max(at.y, floorAt(at.x, at.z))
    star.phase += dt * (0.35 + star.going * (0.5 + species.snake))
    normal.set(floorAt(at.x - 0.5, at.z) - floorAt(at.x + 0.5, at.z), 1, floorAt(at.x, at.z - 0.5) - floorAt(at.x, at.z + 0.5))
    if (afloat) normal.set(velocity.x * 0.25, 1, velocity.z * 0.25)
    wanted.setFromUnitVectors(UP, normal.normalize()).multiply(spin.setFromAxisAngle(UP, star.yaw))
    star.herd.draw(at, wanted, star.size, [star.phase, species.snake * (0.25 + star.going * 0.75), species.lift, star.beat])
  }
}

const UP = new Vector3(0, 1, 0)
const [probe, normal, wanted, spin] = [new Vector3(), new Vector3(), new Quaternion(), new Quaternion()]

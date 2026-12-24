import {
  Color, ConeGeometry, MathUtils, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'
import { floorAt, ISLANDS } from '@/ground'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'

/** aMood is phase of the beat, how hard it beats, and how far the wings are folded. */
const MOTION = `
  float wing = max(abs(position.x) - 0.17, 0.0);
  if (wing > 0.0) {
    float side = sign(position.x);
    float open = 1.0 - aMood.z;
    // The tip trails the shoulder through each beat, and gliding wings are held in a shallow M.
    transformed.y += (sin(aMood.x - wing * 1.3) * wing * 0.62 * aMood.y + 0.22 * sin(wing * 2.4)) * open;
    transformed.x = side * (0.17 + wing * open);
    transformed.z -= wing * 0.75 * aMood.z;
    transformed.y += (0.06 - wing * 0.05) * aMood.z;
  }
`

function gullShape(): BufferGeometry {
  const [white, grey, black] = ['#ffffff', '#b4c6d6', '#1b222c'].map((hex) => new Color(hex))
  const [yellow, red] = ['#ffb400', '#e8351c'].map((hex) => new Color(hex))
  const parts = [
    painted(new SphereGeometry(1, 14, 10).scale(0.17, 0.17, 0.5), (p) => p.y > 0.07 && p.z < 0.2 ? grey : white),
    painted(new SphereGeometry(0.13, 12, 9).translate(0, 0.12, 0.5), () => white),
    painted(new ConeGeometry(0.04, 0.2, 6).rotateX(Math.PI / 2 + 0.15).translate(0, 0.1, 0.7), (p) => p.z > 0.72 && p.y < 0.1 ? red : yellow),
    // The tail is a flat fan.
    painted(sheet(4, 2, (u, v, out) => out.set((u - 0.5) * (0.1 + v * 0.28), 0.03, -0.38 - v * 0.34)), () => white),
  ]
  for (const side of [-1, 1]) {
    parts.push(painted(new SphereGeometry(0.022, 6, 4).translate(side * 0.105, 0.16, 0.56), () => black))
    // Wings sweep back from the wrist, and have the herring gull's black tips.
    parts.push(painted(sheet(10, 3, (u, v, out) => {
      const wrist = u < 0.45 ? u * 0.3 : 0.135 - (u - 0.45) * 0.85
      const chord = 0.36 * (1 - u ** 2.4) + 0.03
      out.set(side * (0.12 + u * 1.32), 0.07, 0.17 + wrist - v * chord)
    }), (p) => Math.abs(p.x) > 1.14 ? black : p.z < -0.14 + Math.abs(p.x) * 0.02 ? white : grey))
  }
  return mergeGeometries(parts)
}

type Gull = {
  flock: number
  at: Vector3; velocity: Vector3; goal: Vector3
  /** Up in the air, coming down to rest, or resting on water or sand. */
  doing: 'soar' | 'dip' | 'land' | 'rest'
  until: number
  angle: number; height: number; reach: number
  phase: number; beat: number; fold: number; roll: number; size: number
}
type Flock = { home: Vector3; center: Vector3; follows: boolean }

const CRUISE = 7.5

/**
 * Gulls. They ride rising air in lazy circles with only a few wing beats, drop to pick food off the surface,
 * and rest together, on the water or on a beach, all facing the wind. One flock trails the dolphins,
 * because hunting dolphins drive fish up. A dolphin bursting out close by puts a resting flock to flight.
 */
export class Gulls implements Life {
  /** Set this to hear them. */
  onCry?: () => void
  #herd: Herd
  #flocks: Flock[]
  #gulls: Gull[] = []
  #cryAt = 4

  constructor(scene: Scene, random: () => number) {
    this.#herd = new Herd(scene, gullShape(), living(MOTION, { roughness: 0.55 }), 32, 260).as('gull')
    const beaches = ISLANDS.slice(0, 2).map(([x, z, , width]) => {
      // The side of the island that faces the reef, just above the waterline.
      const [far, shore] = [Math.hypot(x, z), new Vector3()]
      for (let out = width * 1.4; out > 0; out -= 0.5) {
        shore.set(x - x / far * out, 0, z - z / far * out)
        if (floorAt(shore.x, shore.z) > 0.5) break
      }
      return shore
    })
    this.#flocks = [new Vector3(0, 0, 10), ...beaches].map((home, i) => ({ home, center: home.clone(), follows: i === 0 }))
    for (let i = 0; i < 28; i++) {
      const flock = i < 12 ? 0 : 1 + i % 2
      const [angle, reach, height] = [random() * 6.283, 7 + random() * 12, 7 + random() * 9]
      const { home } = this.#flocks[flock]
      this.#gulls.push({
        flock, angle, reach, height, doing: 'soar', until: 4 + random() * 24, goal: new Vector3(),
        at: new Vector3(home.x + Math.cos(angle) * reach, height, home.z + Math.sin(angle) * reach),
        velocity: new Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(CRUISE),
        phase: random() * 6.283, beat: 0, fold: 0, roll: 0, size: 0.9 + random() * 0.25,
      })
    }
  }

  /** places is where they all are, for tests. */
  get places(): readonly Readonly<Pick<Gull, 'at' | 'doing'>>[] {
    return this.#gulls
  }

  update(around: Around) {
    const { camera, dolphin, velocity, time, dt } = around
    for (const { center, home, follows } of this.#flocks) {
      if (!follows) continue
      wish.set(dolphin.x + velocity.x * 1.5, 0, dolphin.z + velocity.z * 1.5).sub(center)
      // Trail along at an easy pace, and never leave the reef.
      if (wish.length() > 14) center.addScaledVector(wish.normalize(), 6 * dt)
      if (center.distanceTo(home) > 150) center.lerp(home, dt * 0.2)
    }
    this.#herd.begin(camera)
    let near = Infinity
    for (const gull of this.#gulls) {
      this.#live(gull, around)
      near = Math.min(near, gull.at.distanceToSquared(camera.position))
      const way = gull.doing === 'rest' ? heading.set(gull.velocity.x, 0, gull.velocity.z) : gull.velocity
      this.#herd.draw(gull.at, facing(way, gull.roll, turn), gull.size, [gull.phase, gull.beat, gull.fold])
    }
    this.#herd.end()
    if (time < this.#cryAt) return
    this.#cryAt = time + 3 + Math.random() * 7
    if (near < 45 ** 2 && camera.position.y > 0) this.onCry?.()
  }

  #live(gull: Gull, { dolphin, velocity, time, dt, splash }: Around) {
    const { at, goal } = gull
    const { center } = this.#flocks[gull.flock]
    const scare = Math.hypot(at.x - dolphin.x, at.z - dolphin.z) < 10 && dolphin.y > -2.5 && velocity.lengthSq() > 60
    if (gull.doing === 'rest') {
      gull.fold += (1 - gull.fold) * (1 - Math.exp(-5 * dt))
      gull.beat *= Math.exp(-6 * dt)
      gull.roll *= Math.exp(-6 * dt)
      const ground = floorAt(at.x, at.z)
      const level = ground > 0 ? ground + 0.17 : Math.sin(time * 1.3 + at.x * 0.4) * 0.12 + 0.12
      at.y += (level - at.y) * (1 - Math.exp(-6 * dt))
      // Rest facing the wind.
      gull.velocity.lerp(WIND, 1 - Math.exp(-1.5 * dt))
      if (!scare && time < gull.until) return
      gull.doing = 'soar'
      gull.until = time + 14 + Math.random() * 26
      gull.velocity.y = 3
    }
    const landing = gull.doing === 'land'
    if (gull.doing === 'soar') {
      gull.angle += dt * CRUISE / gull.reach
      goal.set(
        center.x + Math.cos(gull.angle) * gull.reach,
        gull.height + Math.sin(time * 0.23 + gull.reach) * 2.5 + Math.max(0, floorAt(at.x, at.z)),
        center.z + Math.sin(gull.angle) * gull.reach,
      )
      if (time > gull.until && !scare) {
        gull.doing = Math.random() < 0.6 ? 'dip' : 'land'
        gull.until = time + 12
        // Aim ahead, so that coming down is a long glide.
        const ahead = 9 + Math.random() * 6
        goal.set(at.x + gull.velocity.x / CRUISE * ahead, 0.1, at.z + gull.velocity.z / CRUISE * ahead)
        // Shore flocks gather on the sand, close together.
        if (gull.doing === 'land' && gull.flock > 0) {
          const along = Math.random() * 14 - 7
          goal.set(center.x + center.z / center.length() * along, 0, center.z - center.x / center.length() * along)
        }
        const ground = floorAt(goal.x, goal.z)
        goal.y = Math.max(0.1, ground + 0.17)
        // Food is on the water, and nobody lands on a hill.
        if (ground > (gull.doing === 'dip' ? -0.5 : 3)) gull.doing = 'soar'
      }
    } else if (scare || time > gull.until) {
      gull.doing = 'soar'
      gull.until = time + 10 + Math.random() * 20
    }

    wish.subVectors(goal, at)
    const distance = wish.length()
    if (gull.doing === 'dip' && distance < 0.9) {
      splash(at.x, at.z, 0.08)
      gull.doing = 'soar'
      gull.until = time + 8 + Math.random() * 20
      gull.velocity.y = 2.5
    }
    if (gull.doing === 'land' && distance < 0.5) {
      gull.doing = 'rest'
      gull.until = time + 12 + Math.random() * 25
      return
    }
    const speed = landing ? Math.min(CRUISE, 1.4 + distance * 0.7) : CRUISE + Math.min(3, distance * 0.05)
    wish.multiplyScalar(speed / Math.max(distance, 0.001))
    wish.y = Math.min(wish.y, 2.6)
    before.copy(gull.velocity)
    gull.velocity.lerp(wish, 1 - Math.exp(-(landing ? 3.5 : 1.7) * dt))
    at.addScaledVector(gull.velocity, dt)
    const lowest = Math.max(0, floorAt(at.x, at.z)) + 0.1
    if (at.y < lowest) at.y = lowest

    // Lean into turns.
    const swerve = (before.z * gull.velocity.x - before.x * gull.velocity.z) / (before.length() * gull.velocity.length() * dt + 1e-6)
    gull.roll += (MathUtils.clamp(-swerve * 0.7, -0.9, 0.9) - gull.roll) * (1 - Math.exp(-4 * dt))
    // Beat hard to climb or brake, now and then in level flight, and never on the way down.
    const bout = Math.sin(time * 0.7 + gull.reach * 3) > 0.55 ? 0.7 : 0.06
    const effort = landing && distance < 4 ? 1 : gull.velocity.y > 1 ? 1 : gull.velocity.y < -0.8 ? 0 : bout
    gull.beat += (effort - gull.beat) * (1 - Math.exp(-4 * dt))
    gull.fold *= Math.exp(-7 * dt)
    gull.phase += dt * (9 + gull.beat * 6)
  }
}

const WIND = new Vector3(0.6, 0, 0.8)
const [wish, before, heading, turn] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion()]

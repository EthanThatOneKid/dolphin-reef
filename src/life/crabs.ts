import { Color, SphereGeometry, Vector3, type BufferGeometry, type Scene } from 'three'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { ball, join, paint } from '@/life/anatomy'
import { rod } from '@/coral-shapes'
import { between, ease, settle, swing, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** Parts: 0 is body, 1 to 2 is a leg (what follows the dot is where it is in its step), 3 is a claw. */
function crab(): BufferGeometry {
  const red = ({ y, z }: Vector3) => y > 0.42 ? '#ff6a2a' : y > 0.3 ? '#f03a1a' : z > 0.25 ? '#ffd9a0' : '#ffb06a'
  const back = new SphereGeometry(1, 12, 7).scale(0.46, 0.2, 0.32).translate(0, 0.34, 0)
  const parts = [paint(back, red)]
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const [z, spread, step] = [0.17 - i * 0.12, 0.28 - i * 0.2, (i % 2 + (side > 0 ? 1 : 0)) % 2 * 0.5 + i * 0.06]
      const knee = at(side * 0.68, 0.52 - i * 0.02, z + spread * 0.45)
      const far = ({ x }: Vector3) => Math.min(1, Math.max(0, (Math.abs(x) - 0.36) / 0.6))
      parts.push(paint(rod(at(side * 0.36, 0.32, z), knee, 0.052, 0.045, 4), '#f0451c', 1 + step, far))
      const shin = rod(knee, at(side * 0.95, 0, z + spread), 0.045, 0.012, 4)
      parts.push(paint(shin, ({ y }) => y > 0.3 ? '#f0451c' : '#ffd9a0', 1 + step, far))
    }
    const claw = ({ z }: Vector3) => Math.min(1, Math.max(0, z * 1.5 - 0.2))
    parts.push(
      paint(rod(at(side * 0.34, 0.33, 0.18), at(side * 0.52, 0.34, 0.42), 0.055, 0.065, 5), '#f0451c', 3, claw),
    )
    // One claw is larger than the other.
    const big = side > 0 ? 1.25 : 0.95
    const palm = new SphereGeometry(0.14 * big, 7, 5).scale(0.8, 0.75, 1.25).translate(side * 0.5, 0.36, 0.54)
    parts.push(paint(palm, ({ y }) => y > 0.36 ? '#ff5a24' : '#ffc48a', 3, claw))
    for (const [lift, thick] of [[0.09, 0.055], [-0.05, 0.045]]) {
      const tip = at(side * 0.4, 0.37 + lift * 0.6, 0.62 + 0.26 * big)
      const finger = rod(at(side * 0.5, 0.36 + lift * 0.7, 0.62), tip, thick * big, 0.01, 5)
      parts.push(paint(finger, ({ z }) => z > 0.75 ? '#fff6e6' : '#ff5a24', 3, claw))
    }
    parts.push(paint(rod(at(side * 0.13, 0.42, 0.25), at(side * 0.16, 0.64, 0.3), 0.028, 0.024, 4), '#ff8a4a'))
    parts.push(paint(ball(side * 0.16, 0.67, 0.31, 0.062, 7), '#0a0d16'))
    parts.push(paint(ball(side * 0.175, 0.7, 0.352, 0.022, 4), '#ffffff'))
  }
  return join(parts)
}

// Mood: phase of the steps, how much it walks, how high the claws are, and how much it is feeding.
const WALK = `
  if (uv.x > 2.5) {
    float side = position.x < 0.0 ? -1.0 : 1.0;
    float bite = max(sin(aMood.x * 0.35 + side * 1.6), 0.0) * aMood.w;
    transformed.y += uv.y * (aMood.z * (0.62 + 0.06 * sin(aMood.x * 0.8 + side)) + bite * 0.16);
    transformed.z -= uv.y * (aMood.z * 0.3 + bite * 0.12);
    transformed.x += uv.y * side * (aMood.z * 0.14 - bite * 0.16);
  } else if (uv.x > 0.5) {
    float turn = aMood.x + (uv.x - 1.0) * 6.2832;
    transformed.y += max(sin(turn), 0.0) * 0.16 * uv.y * aMood.y;
    transformed.x += cos(turn) * 0.13 * uv.y * aMood.y;
  }
  transformed.y += (1.0 - min(uv.x, 1.0)) * abs(sin(aMood.x)) * 0.03 * aMood.y;
`

export type Crab = {
  at: Vector3; home: Vector3; yaw: number; size: number; tint: Color; phase: number
  /** Which side goes first, and how fast it goes that way. */
  way: number; speed: number
  mode: 'feed' | 'run' | 'guard'; until: number
  walk: number; claws: number; feeding: number
}

/**
 * Crabs keep to themselves. They pick at the sand with both claws, then scuttle sideways and stop dead to look round. A
 * dolphin that comes near is met with raised claws, and one that comes too near makes them run, still facing it.
 */
export class Crabs implements Life {
  crabs: Crab[] = []
  #herd: Herd
  #view = new View()
  #way = new Vector3()
  #up = new Vector3()
  #turn = facing(new Vector3(0, 0, 1))
  #tilt = facing(new Vector3(0, 0, 1))

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const near = [[-5, -11], [7, 10], [-7, 24], [10, 40], [19, -16], [-18, 9]]
    for (const [x, z] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 9)]) {
      const home = settle(solids, x, z, 0.9)
      this.crabs.push({
        at: home.clone(), home, yaw: random() * 6.283, size: between(random, 0.8, 1.2), phase: random() * 6,
        tint: new Color(['#ffffff', '#ffd0a8', '#e0c8ff', '#ffe08a'][Math.floor(random() * 4)]),
        way: 1, speed: 0, mode: 'feed', until: random() * 4, walk: 0, claws: 0, feeding: 1,
      })
    }
    this.#herd = new Herd(scene, crab(), living(WALK), this.crabs.length, 42).as('red-crab')
  }

  #decide(crab: Crab, away: number, dash: number, dolphin: Vector3) {
    const { at, home } = crab
    // Only sideways, so there are two ways to choose from: +x is to its left, as it looks along +z.
    const toward = (x: number, z: number) => Math.cos(crab.yaw) * x - Math.sin(crab.yaw) * z
    if (away < 2.4 + dash * 0.12) {
      crab.mode = 'run'
      crab.until = between(Math.random, 0.7, 1.4)
      const side = toward(at.x - dolphin.x, at.z - dolphin.z)
      crab.way = Math.abs(side) > 0.4 ? Math.sign(side) : crab.way
    } else if (away < 6.5) {
      crab.mode = 'guard'
      crab.until = between(Math.random, 0.3, 0.7)
    } else if (crab.mode === 'run') {
      crab.mode = 'feed'
      crab.until = between(Math.random, 1.5, 6)
    } else {
      crab.mode = 'run'
      crab.until = between(Math.random, 0.5, 1.6)
      const lost = at.distanceTo(home) > 3.5
      crab.way = lost ? Math.sign(toward(home.x - at.x, home.z - at.z)) || 1 : Math.random() < 0.5 ? 1 : -1
    }
  }

  #step(crab: Crab, { dolphin, velocity, solids, dt }: Around) {
    const { at, home } = crab
    const away = at.distanceTo(dolphin)
    crab.until -= dt
    const startled = crab.mode === 'feed' && away < 6.5
      || crab.mode === 'guard' && away < 2.4 + velocity.length() * 0.12
    if (crab.until < 0 || startled) this.#decide(crab, away, velocity.length(), dolphin)
    const wary = away < 8
    // It faces the danger. At peace, it turns a little as it feeds, or so that home lies to one side.
    let yaw = crab.yaw
    if (wary) yaw = Math.atan2(dolphin.x - at.x, dolphin.z - at.z)
    else if (at.distanceTo(home) > 3.5) yaw = Math.atan2(home.x - at.x, home.z - at.z) + Math.PI / 2 * -crab.way
    crab.yaw = swing(crab.yaw, yaw, ease(4, dt), 2.4 * dt)
    const top = crab.mode === 'run' ? wary ? 3.4 : 1.7 : 0
    // They start and stop almost at once.
    crab.speed += (top * crab.way - crab.speed) * ease(14, dt)
    const step = crab.speed * dt
    at.x += Math.cos(crab.yaw) * step
    at.z -= Math.sin(crab.yaw) * step
    if (Math.abs(crab.speed) > 0.05) {
      this.#up.set(at.x, floorAt(at.x, at.z) + 0.5, at.z)
      if (solids.push(this.#up, 0.45)) at.set(this.#up.x, at.y, this.#up.z)
      at.y = floorAt(at.x, at.z)
    }
    crab.phase += (Math.abs(crab.speed) * 8 + 2.4) * dt
    crab.walk += (Math.min(1, Math.abs(crab.speed)) - crab.walk) * ease(12, dt)
    crab.claws += ((away < 6.5 ? 1 : 0) - crab.claws) * ease(6, dt)
    crab.feeding += ((crab.mode === 'feed' && !wary ? 1 : 0) - crab.feeding) * ease(4, dt)
  }

  update(around: Around) {
    this.#view.aim(around.camera)
    this.#herd.begin(around.camera)
    for (const crab of this.crabs) {
      const { at } = crab
      if (at.distanceTo(around.dolphin) > 65) continue
      this.#step(crab, around)
      facing(this.#way.set(Math.sin(crab.yaw), 0, Math.cos(crab.yaw)), 0, this.#turn)
      // Lie along the slope.
      const slope = floorAt(at.x - 0.4, at.z) - floorAt(at.x + 0.4, at.z)
      this.#up.set(slope, 0.8, floorAt(at.x, at.z - 0.4) - floorAt(at.x, at.z + 0.4))
      this.#turn.premultiply(this.#tilt.setFromUnitVectors(Y, this.#up.normalize()))
      if (this.#view.shows(at, 1.4))
        this.#herd.draw(at, this.#turn, crab.size, [crab.phase, crab.walk, crab.claws, crab.feeding], crab.tint)
    }
    this.#herd.end()
  }
}
const Y = new Vector3(0, 1, 0)

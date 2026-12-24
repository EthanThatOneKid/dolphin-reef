import { Color, SphereGeometry, Vector3, type BufferGeometry, type Scene } from 'three'
import { sheet } from '@/coral'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { join, paint } from '@/life/anatomy'
import { between, ease, settle, swing, threat, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** Where the hinge is, behind the middle. The shells open toward +z. */
const HINGE = -0.46
/** How long one clap takes, and at which part of it the shells slam. */
const [CLAP, SLAM] = [0.52, 0.68]

/** A scallop is two ribbed fans that meet at a hinge, with a row of small blue eyes along each lip. */
function scallop(): BufferGeometry {
  const parts: BufferGeometry[] = []
  const rim = (u: number, r = 1): [number, number] => {
    const angle = (u - 0.5) * 4.7
    const far = 0.52 * (1 + 0.045 * Math.cos(u * Math.PI * 22)) * r
    return [Math.sin(angle) * far, Math.cos(angle) * far]
  }
  for (const side of [1, -1]) {
    const shell = sheet(22, 3, (u, v, out) => {
      const [x, z] = rim(u)
      const dome = Math.sin(Math.PI * Math.min(1, v * 1.02) ** 0.75) * (side > 0 ? 0.17 : 0.12)
      const rib = Math.cos(u * Math.PI * 22) * 0.022 * v
      out.set(x * v, side * (dome + rib + 0.008), HINGE + (z - HINGE) * v)
    })
    // Rows of colour across the ribs, as if painted by hand.
    let index = 0
    parts.push(paint(shell, () => {
      const [row, rib] = [Math.floor(index / 23), index++ % 23]
      if (side < 0) return rib % 2 ? '#fff4e4' : '#ffd9c2'
      return row === 0 ? '#fff2dc' : row === 1 ? '#ffb27a' : rib % 2 ? '#e8432e' : '#ff8a52'
    }, side))
    // The flat ears beside the hinge.
    const ears = sheet(4, 1, (u, v, out) => out.set((u - 0.5) * 0.56, side * 0.02, HINGE - 0.03 + v * 0.17))
    parts.push(paint(ears, '#ffb27a', side))
    // A soft frill just inside the lip, and the eyes in it.
    const frill = sheet(14, 1, (u, v, out) => {
      const [x, z] = rim(0.1 + u * 0.8, 0.8 + v * 0.16)
      out.set(x, side * (0.05 - v * 0.045), z)
    })
    parts.push(paint(frill, '#ffcf9a', side))
    for (let i = 0; i < 7; i++) {
      const [x, z] = rim(0.17 + i * 0.11, 0.97)
      const eye = new SphereGeometry(0.036, 4, 3).translate(x, side * 0.028, z)
      parts.push(paint(eye, ({ y }) => side * y > 0.03 ? '#8fe6ff' : '#0a4dff', side))
    }
  }
  return join(parts)
}

// Mood: how wide open the shells are. Part 1 is the upper shell and -1 the lower.
const GAPE = `
  float turn = uv.x * aMood.x * 0.21;
  float reach = position.z - (${HINGE.toFixed(2)});
  transformed.y = position.y * cos(turn) + reach * sin(turn);
  transformed.z = ${HINGE.toFixed(2)} + reach * cos(turn) - position.y * sin(turn);
`

export type Scallop = {
  at: Vector3; home: Vector3; velocity: Vector3; yaw: number; pitch: number; roll: number; size: number; tint: Color
  mode: 'rest' | 'swim' | 'sink'
  gape: number
  /** How many claps are left, how far through this one, and whether its slam has happened. */
  claps: number; beat: number; slammed: boolean
  /** Before it starts swimming, or may swim again. */
  wait: number
  course: number; way: number; phase: number
}

/**
 * Scallops lie on sand in loose groups and watch with their many eyes. When something large comes close they swim: they
 * clap their shells, squirt water out beside the hinge, and jerk along in a zigzag with the open side first. After a
 * few claps they give up and flutter down like a dropped coin.
 */
export class Scallops implements Life {
  scallops: Scallop[] = []
  #herd: Herd
  #view = new View()
  #way = new Vector3()
  #turn = facing(new Vector3(0, 0, 1))

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const near = [[4, -14], [-8, 17], [8, 27], [-7, 44]]
    for (const [x, z] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 5)]) {
      const middle = settle(solids, x, z, 1.5)
      const count = 4 + Math.floor(random() * 4)
      for (let i = 0; i < count; i++) {
        const [angle, away] = [i * 2.4 + random(), 1.1 * Math.sqrt(i + 0.2)]
        const home = settle(solids, middle.x + Math.cos(angle) * away, middle.z + Math.sin(angle) * away, 0.5)
        const size = between(random, 0.75, 1.05)
        home.y += 0.14 * size
        this.scallops.push({
          at: home.clone(), home, velocity: new Vector3(), yaw: random() * 6.283, pitch: 0.08, roll: 0, size,
          tint: new Color().setHSL(between(random, 0.95, 1.12) % 1, 0.7, between(random, 0.78, 0.95)),
          mode: 'rest', gape: 0.3, claps: 0, beat: 0, slammed: false, wait: 0, course: 0, way: 1, phase: random() * 6,
        })
      }
    }
    this.#herd = new Herd(scene, scallop(), living(GAPE), this.scallops.length, 48).as('scallop')
  }

  /** #start picks a course away from the dolphin, bending toward home for one that has strayed. */
  #start(one: Scallop, dolphin: Vector3) {
    const [awayX, awayZ] = [one.at.x - dolphin.x, one.at.z - dolphin.z]
    const far = Math.hypot(awayX, awayZ) || 1
    const pull = Math.min(2, Math.hypot(one.home.x - one.at.x, one.home.z - one.at.z) / 3)
    const [homeX, homeZ] = [one.home.x - one.at.x, one.home.z - one.at.z]
    const back = Math.hypot(homeX, homeZ) || 1
    one.course = Math.atan2(
      awayX / far + homeX / back * pull, awayZ / far + homeZ / back * pull,
    ) + (Math.random() - 0.5) * 0.7
    one.claps = 4 + Math.floor(Math.random() * 4)
    one.way = Math.random() < 0.5 ? 1 : -1
    one.beat = 0
    one.slammed = false
    one.mode = 'swim'
  }

  #swim(one: Scallop, { dt, puff, dolphin }: Around) {
    const { at, velocity } = one
    one.beat += dt / CLAP
    // Open wide, then slam. The slam gives the push.
    const wide = one.beat < SLAM ? Math.sin(one.beat / SLAM * Math.PI / 2) : Math.max(0, 1 - (one.beat - SLAM) / 0.14)
    one.gape += (0.1 + wide * 1.5 - one.gape) * ease(30, dt)
    if (one.beat > SLAM && !one.slammed) {
      one.slammed = true
      const course = one.course + one.way * 0.62
      velocity.x += Math.sin(course) * 3.4
      velocity.z += Math.cos(course) * 3.4
      velocity.y += at.y - floorAt(at.x, at.z) > 3 ? 1.1 : 2.3
      if (at.distanceTo(dolphin) < 30) puff(at.x - Math.sin(one.yaw) * 0.4, at.y, at.z - Math.cos(one.yaw) * 0.4, 2)
      one.way = -one.way
    }
    if (one.beat >= 1) {
      one.beat -= 1
      one.slammed = false
      if (--one.claps <= 0) one.mode = 'sink'
    }
  }

  #step(one: Scallop, around: Around) {
    const { dolphin, velocity: dash, dt, time, solids } = around
    const { at, velocity } = one
    const ground = floorAt(at.x, at.z) + 0.14 * one.size
    if (one.mode === 'rest') {
      one.gape += (0.3 + 0.06 * Math.sin(time * 0.9 + one.phase) - one.gape) * ease(2, dt)
      one.roll *= 1 - ease(6, dt)
      one.pitch += (0.08 - one.pitch) * ease(6, dt)
      const alarm = threat(at, dolphin, dash, 5.5)
      one.wait -= dt
      if (alarm > 0.12 && one.wait < 0) {
        // Not all at the same moment: the nearest goes first.
        if (one.wait > -1) this.#start(one, dolphin)
        else one.wait = 0.05 + (1 - alarm) * 0.5
      }
      return
    }
    if (one.mode === 'swim') this.#swim(one, around)
    // Water stops a light shell quickly. Sinking, it rocks from side to side.
    velocity.multiplyScalar(Math.exp(-3 * dt))
    velocity.y -= (one.mode === 'swim' ? 1.6 : 2.6) * dt
    const flutter = one.mode === 'sink' ? Math.sin(time * 4.2 + one.phase) : 0
    at.addScaledVector(velocity, dt)
    at.x += Math.cos(one.yaw) * flutter * 0.55 * dt
    at.z -= Math.sin(one.yaw) * flutter * 0.55 * dt
    solids.push(at, 0.35)
    const height = at.y - ground
    one.roll += (flutter * 0.5 * Math.min(1, height) - one.roll) * ease(5, dt)
    one.pitch += ((one.mode === 'swim' ? 0.35 : 0) - one.pitch) * ease(4, dt)
    one.yaw = swing(one.yaw, one.course + one.way * -0.45, ease(5, dt), 5 * dt)
    if (one.mode === 'sink') one.gape += (0.12 - one.gape) * ease(5, dt)
    if (height > 0) return
    at.y = ground
    velocity.y = Math.max(0, velocity.y)
    if (one.mode !== 'sink') return
    velocity.set(0, 0, 0)
    one.mode = 'rest'
    one.wait = 2.5 + Math.random() * 3
    if (at.distanceTo(dolphin) < 30) around.puff(at.x, at.y, at.z, 3)
  }

  update(around: Around) {
    this.#view.aim(around.camera)
    this.#herd.begin(around.camera)
    for (const one of this.scallops) {
      if (one.home.distanceTo(around.dolphin) > 75) continue
      this.#step(one, around)
      const flat = Math.cos(one.pitch)
      facing(
        this.#way.set(Math.sin(one.yaw) * flat, Math.sin(one.pitch), Math.cos(one.yaw) * flat), one.roll, this.#turn,
      )
      if (this.#view.shows(one.at, 1)) this.#herd.draw(one.at, this.#turn, one.size, [one.gape], one.tint)
    }
    this.#herd.end()
  }
}

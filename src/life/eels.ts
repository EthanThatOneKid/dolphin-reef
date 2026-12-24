import { Vector3, type BufferGeometry, type Scene } from 'three'
import { sheet } from '@/coral'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { ball, curve, join, paint } from '@/life/anatomy'
import { between, ease, settle, smooth, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** How tall an eel of size 1 stands out of its hole. */
const TALL = 1.5

/** An eel stands like a question mark: straight up from the sand, with the head bent over into the current. */
function eel(): BufferGeometry {
  const line = curve([
    [0, -0.4, 0], [1, 0, 0], [2, 0.45, -0.06], [3, 0.9, -0.1], [4, 1.22, -0.03], [5, 1.42, 0.1], [6, 1.47, 0.26],
    [7, 1.4, 0.42],
    [8, 1.36, 0.47],
  ])
  const body = sheet(4, 17, (u, v, out) => {
    const [y, z] = Array.from(line(v * 8))
    const [lowY, lowZ] = Array.from(line(Math.max(0, v * 8 - 0.1)))
    const [highY, highZ] = Array.from(line(Math.min(8, v * 8 + 0.1)))
    // The body only bends forward and back, so one side always points along x.
    const [upY, upZ, angle] = [highY - lowY, highZ - lowZ, u * Math.PI * 2]
    const far = (v > 0.99 ? 0.03 : 0.052 + v * 0.012) / Math.hypot(upY, upZ) * Math.sin(angle)
    out.set(Math.cos(angle) * (v > 0.99 ? 0.03 : 0.052 + v * 0.012), y - upZ * far, z + upY * far)
  })
  const rows = [7, 9, 11, 13]
  let index = 0
  const parts = [paint(body, ({ z }) => {
    const row = 17 - Math.floor(index++ / 5)
    // Orange bands, and a dark spot near the gills.
    if (z > 0.36) return '#ffe9c9'
    if (row === 14) return '#2a1408'
    return rows.includes(row) || row < 6 && row % 2 ? '#ff9a1f' : '#ffffff'
  })]
  // Wide eyes for spotting specks of food.
  for (const side of [-1, 1]) {
    parts.push(paint(ball(side * 0.055, 1.435, 0.39, 0.034, 5), '#07090f'))
  }
  return join(parts)
}

// Mood: phase, how deep it has sunk, and how far it is into a snap at some food. Only what is above the sand moves.
const SWAY = `
  float above = max(position.y - aMood.y, 0.0);
  transformed.x += sin(aMood.x + position.y * 1.6) * 0.09 * above;
  transformed.z += sin(aMood.x * 0.7 + position.y * 2.2) * 0.1 * above + aMood.z * 0.16 * above;
  transformed.y -= aMood.z * 0.1 * above;
`

export type Eel = {
  hole: Vector3; size: number; phase: number; out: number; nerve: number; snap: number; snapAt: number
}
export type Colony = { middle: Vector3; eels: Eel[] }

/**
 * Garden eels live in crowds, each in its own hole, all facing the current and picking food out of it. They hardly ever
 * leave. As something big comes near they sink into the sand, the nearest first, so a wave runs through the colony.
 * They come up again little by little, long after it has gone.
 */
export class Eels implements Life {
  colonies: Colony[] = []
  #herd: Herd
  #at = new Vector3()
  #view = new View()
  #way = new Vector3()
  #turn = facing(new Vector3(0, 0, 1))

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const near = [[-3, 9], [18, 38], [-19, -30]]
    for (const [x, z] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 4)]) {
      const middle = settle(solids, x, z, 1.5)
      const eels: Eel[] = []
      const count = 27 + Math.floor(random() * 12)
      for (let i = 0; eels.length < count && i < 120; i++) {
        const [angle, away] = [i * 2.39996 + random() * 0.5, 0.78 * Math.sqrt(i + random())]
        const [px, pz] = [middle.x + Math.cos(angle) * away * 1.25, middle.z + Math.sin(angle) * away]
        const hole = new Vector3(px, floorAt(px, pz), pz)
        if (hole.y > -4 || solids.push(this.#at.copy(hole).setY(hole.y + 0.6), 0.5)) continue
        eels.push({
          hole, size: between(random, 0.8, 1.25), phase: random() * 1.5 + px * 0.4, out: 1, nerve: random(),
          snap: 0, snapAt: random() * 8,
        })
      }
      this.colonies.push({ middle, eels })
    }
    const most = Math.max(...this.colonies.map(({ eels }) => eels.length)) * 3
    this.#herd = new Herd(scene, eel(), living(SWAY), most, 42).as('garden-eel')
  }

  update({ camera, dolphin, velocity, time, dt }: Around) {
    this.#view.aim(camera)
    this.#herd.begin(camera)
    // The current swings round slowly, and every eel with it.
    const current = 2.4 + Math.sin(time * 0.05) * 0.6
    const alarm = 6 + Math.min(4, velocity.length() * 0.22)
    for (const { middle, eels } of this.colonies) {
      if (middle.distanceTo(dolphin) > 75) continue
      for (const eel of eels) {
        const away = eel.hole.distanceTo(dolphin)
        // Shy ones go first, and nobody goes further out than the danger allows.
        const dare = smooth(alarm - 2.5, alarm + 1.5, away + (eel.nerve - 0.5) * 1.6)
        if (dare < eel.out) eel.out += (dare - eel.out) * ease(7, dt)
        else eel.out = Math.min(dare, eel.out + dt * (0.1 + 0.1 * eel.nerve))
        eel.phase += dt * 1.15
        eel.snapAt -= dt
        if (eel.snapAt < 0) eel.snapAt = between(Math.random, 2, 9)
        eel.snap += ((eel.snapAt < 0.22 ? 1 : 0) - eel.snap) * ease(12, dt)
        const sunk = (1 - eel.out) * (TALL + 0.06)
        this.#at.copy(eel.hole).y -= sunk * eel.size
        const yaw = current + (eel.nerve - 0.5) * 0.5
        facing(this.#way.set(Math.sin(yaw), 0, Math.cos(yaw)), 0, this.#turn)
        if (eel.out > 0.02 && this.#view.shows(eel.hole, 1.8))
          this.#herd.draw(this.#at, this.#turn, eel.size, [eel.phase, sunk, eel.snap * eel.out])
      }
    }
    this.#herd.end()
  }
}

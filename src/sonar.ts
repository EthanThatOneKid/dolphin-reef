import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import type { Album } from '@/album/album'
import { CREATURES, type Creature } from '@/album/creatures'
import { census } from '@/life/kit'
import { ring } from '@/water'

/** How far the ring lights things up, and how fast it goes. */
export const RANGE = 75
const SPEED = 42
/** How long the marks stay, and how many there are at most. */
const LASTS = 8
const MOST = 3
/** Seconds between two looks at where everything is. */
const AGAIN = 0.25

/** Echo is the nearest animal of a kind that is not in the album yet. */
export type Echo = { creature: Creature; at: Vector3; distance: number }

/** echoes lists the nearest of each kind still missing, closest first. Animals out of view need a census. */
export function echoes(album: Album, from: Vector3): Echo[] {
  const nearest = new Map<string, Echo>()
  album.each((id, at) => {
    if (album.found.has(id)) return
    const distance = at.distanceTo(from)
    if (distance > Math.min(RANGE, nearest.get(id)?.distance ?? RANGE)) return
    nearest.set(id, { creature: CREATURES.get(id)!, at: at.clone(), distance })
  })
  return [...nearest.values()].sort((a, b) => a.distance - b.distance).slice(0, MOST)
}

/**
 * onScreen is where a place appears, from -1 to 1 each way with y up. Whatever is out of view is put on the edge,
 * and "off" is the way to turn: 0 is right, a quarter turn is up.
 */
export function onScreen(at: Vector3, camera: PerspectiveCamera, edge: { x: number; y: number }) {
  const { x, y, z } = seen.copy(at).applyMatrix4(camera.matrixWorldInverse)
  const tall = Math.tan(MathUtils.degToRad(camera.fov / 2))
  const depth = Math.max(Math.abs(z), 0.01)
  const [right, up] = [x / (depth * tall * camera.aspect), y / (depth * tall)]
  const over = Math.max(Math.abs(right) / edge.x, Math.abs(up) / edge.y)
  if (z < 0 && over <= 1) return { x: right, y: up }
  // Behind, being a little above or below matters less than which side to turn to.
  const [wayX, wayY] = z < 0 ? [right, up] : [Math.sign(right || 1) * Math.max(Math.abs(right), 1), up * 0.3]
  const scale = 1 / Math.max(Math.abs(wayX) / edge.x, Math.abs(wayY) / edge.y)
  return { x: wayX * scale, y: wayY * scale, off: Math.atan2(wayY, wayX) }
}
const seen = new Vector3()

/** wayTo is the direction of a place from the camera: side from left (-1) to right (1), front from behind to ahead. */
export function wayTo(at: Vector3, camera: PerspectiveCamera) {
  const { x, z } = seen.copy(at).applyMatrix4(camera.matrixWorldInverse)
  const away = Math.max(Math.hypot(x, z), 0.01)
  return { side: x / away, front: -z / away }
}

type Mark = Echo & { element: HTMLElement; label: HTMLElement; heard: boolean }

/** Sonar sends out a ring of light, and marks the creatures that are missing from the album. */
export class Sonar {
  /**
   * onEcho is called when the ring reaches something new, with the way to it (see wayTo) and how far off it is.
   * onSilence is called when there was nothing.
   */
  onEcho?: (side: number, front: number, distance: number) => void
  onSilence?: () => void
  #album: Album
  #layer: HTMLElement
  #marks = new Map<string, Mark>()
  /** Seconds since the call, or undefined when it is over. */
  #age: number | undefined
  #lookAt = 0

  constructor(album: Album, layer: HTMLElement) {
    this.#album = album
    this.#layer = layer
  }

  /** ping calls out, unless the last ring is still on its way. */
  ping(from: Vector3): boolean {
    if (this.#age !== undefined && this.#age * SPEED < RANGE) return false
    this.stop()
    this.#age = 0
    // Everybody has to be there when update looks, and they move in between.
    census.on = true
    ring.from.copy(from)
    return true
  }

  stop() {
    this.#age = undefined
    this.#lookAt = 0
    ring.reach = 0
    census.on = false
    for (const { element } of this.#marks.values()) element.remove()
    this.#marks.clear()
  }

  /** update moves the ring and the marks. Call it after the animals have moved. */
  update(dt: number, dolphin: Vector3, camera: PerspectiveCamera) {
    if (this.#age === undefined) return
    const before = this.#age
    this.#age += dt
    ring.reach = this.#age * SPEED
    if (census.on) {
      this.#place(echoes(this.#album, dolphin))
      census.on = false
      this.#lookAt = this.#age + AGAIN
    } else if (this.#age > this.#lookAt) census.on = true

    const end = RANGE / SPEED
    if (before < end && this.#age >= end && !this.#marks.size) this.onSilence?.()
    if (this.#age > LASTS) return this.stop()
    const taken: { x: number; y: number }[] = []
    for (const mark of this.#marks.values()) this.#show(mark, dolphin, camera, dt, taken)
  }

  #place(found: Echo[]) {
    for (const [id, { element }] of this.#marks) {
      if (found.some(({ creature }) => creature.id === id)) continue
      element.remove()
      this.#marks.delete(id)
    }
    for (const echo of found) {
      const old = this.#marks.get(echo.creature.id)
      if (old) {
        old.at.copy(echo.at)
        continue
      }
      const [element, label] = [document.createElement('i'), document.createElement('b')]
      element.className = `mark ${echo.creature.rarity}`
      element.hidden = true
      element.append(label)
      this.#layer.append(element)
      this.#marks.set(echo.creature.id, { ...echo, element, label, heard: false })
    }
  }

  #show(mark: Mark, dolphin: Vector3, camera: PerspectiveCamera, dt: number, taken: { x: number; y: number }[]) {
    const { element, label, at } = mark
    if (!mark.heard && mark.distance > this.#age! * SPEED) return
    const { clientWidth: width, clientHeight: height } = this.#layer
    const { x, y, off } = onScreen(at, camera, { x: 1 - 64 / width, y: 1 - 64 / height })
    if (!mark.heard) {
      mark.heard = true
      element.hidden = false
      const { side, front } = wayTo(at, camera)
      this.onEcho?.(side, front, mark.distance)
    }
    const left = (x + 1) / 2 * width
    let top = (1 - y) / 2 * height
    if (off !== undefined) {
      // Stay above the bar with the buttons, which is taller on a phone.
      top = Math.min(top, height - (width > 620 ? 130 : 200))
      // Two on the same edge go one above the other.
      const way = top > height / 2 ? -10 : 10
      while (taken.some((other) => Math.abs(other.x - left) < 40 && Math.abs(other.y - top) < 58)) top += way
      taken.push({ x: left, y: top })
    }
    element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`
    element.style.setProperty('--turn', `${(-(off ?? 0)).toFixed(3)}rad`)
    element.classList.toggle('off', off !== undefined)
    mark.distance += (at.distanceTo(dolphin) - mark.distance) * (1 - Math.exp(-6 * dt))
    const text = `${Math.round(mark.distance)} m`
    if (label.textContent !== text) label.textContent = text
  }
}

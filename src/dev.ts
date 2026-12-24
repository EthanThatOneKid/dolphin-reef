import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'
import type { Swimmer } from '@/swim'
import { tuning } from '@/tuning'

const KEY = 'dolphin-reef tuning'
type Group = Record<string, number>
type Changes = Record<string, Group>
const groups = tuning as unknown as Changes
const original: Changes = structuredClone(groups)

/** changes is every number that differs from the game's own. */
export function changes(): Changes {
  const found: Changes = {}
  for (const [name, group] of Object.entries(groups)) {
    for (const [key, value] of Object.entries(group)) if (value !== original[name][key]) (found[name] ??= {})[key] = value
  }
  return found
}

/** apply sets the numbers it knows, and ignores anything else. */
export function apply(wanted: unknown): void {
  if (!wanted || typeof wanted !== 'object') return
  for (const [name, group] of Object.entries(wanted as Changes)) {
    if (!Object.hasOwn(groups, name) || !group || typeof group !== 'object') continue
    for (const [key, value] of Object.entries(group)) {
      if (Object.hasOwn(groups[name], key) && Number.isFinite(value)) groups[name][key] = value
    }
  }
}

/** spaced turns "cruiseSpeed" into "Cruise speed". */
const spaced = (key: string) => key[0].toUpperCase() + key.slice(1).replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)

/** Game is what the panel can see and do besides the tuning. */
export type Game = { swimmer: Swimmer; goldHoop(): void }

/** DevPanel shows what the dolphin is doing and changes any number in the tuning while playing. */
export class DevPanel {
  #gui = new GUI({ title: 'Developer', width: 290 })
  #game: Game
  #live = { fps: 0, speed: 0, depth: 0, pitch: 0, state: '' }
  #cheats = { fullMomentum: false, endlessAir: false }
  #frames = 0
  #since = performance.now()

  constructor(game: Game) {
    this.#game = game
    try {
      apply(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
    } catch {
      // Storage can be blocked. Start from the game's own numbers.
    }
    const gui = this.#gui
    const live = gui.addFolder('Live')
    for (const key of Object.keys(this.#live)) {
      live.add(this.#live, key as 'fps').name(spaced(key)).disable()
    }
    const cheats = gui.addFolder('Cheats')
    cheats.add(this.#cheats, 'fullMomentum').name('Full momentum')
    cheats.add(this.#cheats, 'endlessAir').name('Endless air')
    cheats.add(game, 'goldHoop').name('Go to a gold hoop')
    for (const [name, group] of Object.entries(groups)) {
      const folder = gui.addFolder(spaced(name)).close()
      for (const [key, value] of Object.entries(original[name])) {
        // Room to go well past, in steps fine enough for small numbers.
        folder.add(group, key, 0, value * 3, 10 ** (Math.floor(Math.log10(value)) - 1)).name(spaced(key))
      }
    }
    gui.onChange(() => this.#save())
    const actions = {
      copy: () => void navigator.clipboard?.writeText(JSON.stringify(changes(), null, 2)).catch(() => {}),
      reset: () => {
        apply(original)
        gui.controllersRecursive().forEach((controller) => controller.updateDisplay())
        this.#save()
      },
    }
    gui.add(actions, 'copy').name('Copy my changes')
    gui.add(actions, 'reset').name('Reset everything')
  }

  toggle() {
    this.#gui.show(this.#gui._hidden)
  }

  update() {
    const { swimmer } = this.#game
    if (this.#cheats.fullMomentum) swimmer.momentum = 1
    if (this.#cheats.endlessAir) swimmer.air = 1
    this.#frames++
    const now = performance.now()
    if (now - this.#since < 250) return
    const live = this.#live
    live.fps = Math.round(this.#frames * 1000 / (now - this.#since))
    live.speed = Number(Math.hypot(swimmer.vx, swimmer.vy, swimmer.vz).toFixed(1))
    live.depth = Number((-swimmer.y).toFixed(1))
    live.pitch = Math.round(swimmer.pitch * 180 / Math.PI)
    live.state = swimmer.beached ? 'sliding off land' : swimmer.airborne ? 'in the air' : swimmer.loop ? 'looping' : 'swimming'
    this.#frames = 0
    this.#since = now
    this.#gui.folders[0].controllers.forEach((controller) => controller.updateDisplay())
  }

  #save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(changes()))
    } catch {
      // The changes still last until the page is closed.
    }
  }
}

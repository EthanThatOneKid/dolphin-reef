import type { Steering } from '@/swim'

/** The buttons the game uses, by their place on a standard gamepad. The names are those of an Xbox one. */
const NAMES = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 8: 'Back', 9: 'Start' } as const
export type Button = typeof NAMES[keyof typeof NAMES]
const [UP, DOWN, LEFT, RIGHT] = [12, 13, 14, 15]
const SPRINTS = [0, 7]

/** Sticks never rest at exactly 0. */
const DEAD = 0.16
/** Seconds until holding a direction moves on through a menu, and between moves after that. */
const [WAIT, AGAIN] = [0.4, 0.14]

type Step = { x: number; y: number }

/** Pad reads whichever gamepad was used last. It has to be asked every frame, as browsers only tell when asked. */
export class Pad {
  steering: Steering = { turn: 0, climb: 0 }
  sprint = false
  /** The buttons that went down since the last frame. */
  hit = new Set<Button>()
  /** One move through a menu, with y down as on the screen. */
  step: Step | undefined
  /** The gamepad itself, for shaking it. */
  source: Gamepad | undefined
  #held = new Map<number, Set<number>>()
  #way = ''
  #nextStep = 0
  #list: () => readonly (Gamepad | null)[]

  constructor(list = () => navigator.getGamepads?.() ?? []) {
    this.#list = list
  }

  read(now: number): void {
    this.hit.clear()
    // Others number their buttons any way they like.
    const pads = this.#list().filter((pad): pad is Gamepad => !!pad?.connected && pad.mapping === 'standard')
    for (const pad of pads) {
      const down = new Set(pad.buttons.flatMap(({ pressed }, i) => pressed ? [i] : []))
      // What is held when it is first seen was not pressed for the game.
      const before = this.#held.get(pad.index) ?? down
      this.#held.set(pad.index, down)
      const fresh = [...down].filter((i) => !before.has(i))
      if (fresh.length || moved(pad)) this.source = pad
      for (const i of fresh) if (i in NAMES) this.hit.add(NAMES[i as keyof typeof NAMES])
    }
    const pad = pads.find(({ index }) => index === this.source?.index)
    this.source = pad
    const down = pad && this.#held.get(pad.index)
    const cross = {
      turn: Number(!!down?.has(RIGHT)) - Number(!!down?.has(LEFT)),
      climb: Number(!!down?.has(UP)) - Number(!!down?.has(DOWN)),
    }
    this.steering = cross.turn || cross.climb ? cross : pad ? stick(pad.axes[0], pad.axes[1]) : { turn: 0, climb: 0 }
    this.sprint = SPRINTS.some((i) => down?.has(i))
    this.#walk(now)
  }

  get steers(): boolean {
    return this.steering.turn !== 0 || this.steering.climb !== 0
  }

  #walk(now: number) {
    const { turn, climb } = this.steering
    const sideways = Math.abs(turn) > Math.abs(climb)
    const x = sideways && Math.abs(turn) > 0.5 ? Math.sign(turn) : 0
    const y = !sideways && Math.abs(climb) > 0.5 ? -Math.sign(climb) : 0
    const way = `${x} ${y}`
    this.step = undefined
    if ((x || y) && (way !== this.#way || now >= this.#nextStep)) {
      this.step = { x, y }
      this.#nextStep = now + (way === this.#way ? AGAIN : WAIT)
    }
    this.#way = way
  }
}

const moved = ({ axes }: Gamepad) => Math.hypot(axes[0], axes[1]) > DEAD * 2

/** stick turns the left stick into steering: nothing near the middle, and gentle just beyond it. */
function stick(x = 0, y = 0): Steering {
  const far = Math.hypot(x, y)
  if (far < DEAD) return { turn: 0, climb: 0 }
  const push = Math.min(1, (far - DEAD) / (1 - DEAD)) ** 1.4 / far
  return { turn: x * push, climb: -y * push }
}

/** Spot is where a button is on the screen. */
export type Spot = Readonly<{ left: number; right: number; top: number; bottom: number }>

/** nextSpot is the index of the nearest spot in a direction, or undefined if there is none. */
export function nextSpot(from: Spot, spots: readonly Spot[], { x, y }: Step): number | undefined {
  const middle = ({ left, right, top, bottom }: Spot) => [(left + right) / 2, (top + bottom) / 2]
  const [fx, fy] = middle(from)
  let [best, least]: [number | undefined, number] = [undefined, Infinity]
  spots.forEach((spot, i) => {
    const [dx, dy] = [middle(spot)[0] - fx, middle(spot)[1] - fy]
    const along = dx * x + dy * y
    if (along < 4) return
    // Straight on beats close by.
    const cost = along + Math.abs(dx * y - dy * x) * 2.5
    if (cost < least) [best, least] = [i, cost]
  })
  return best
}

/** moveFocus goes to the next button of a menu in a direction. */
export function moveFocus(menu: HTMLElement, step: Step): void {
  const buttons = [...menu.querySelectorAll('button')].filter((button) => button.offsetParent && !button.disabled)
  const now = buttons.find((button) => button === document.activeElement)
  const spots = buttons.map((button) => button.getBoundingClientRect())
  const next = now && nextSpot(now.getBoundingClientRect(), spots, step)
  const target = now ? next !== undefined && buttons[next] : menu.querySelector<HTMLElement>('.gel') ?? buttons[0]
  // Browsers may hide the outline when a script moves the focus, unless told not to.
  if (target) target.focus({ focusVisible: true } as FocusOptions)
}

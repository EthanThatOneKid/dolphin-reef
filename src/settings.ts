import type { Steering } from '@/swim'
import type { Shelf } from '@/worlds'

/** Settings are the player's own choices. They count in every world. */
export type Settings = {
  /** Steer left to go right, and right to go left. */
  invertTurn: boolean
  /** Steer up to go down, and down to go up. */
  invertClimb: boolean
  sound: boolean
}

const KEY = 'dolphin-reef settings'

/** loadSettings reads what was chosen before, and leaves the rest as the game has it. */
export function loadSettings(shelf?: Shelf): Settings {
  const settings: Settings = { invertTurn: false, invertClimb: false, sound: true }
  try {
    const stored = JSON.parse(shelf?.getItem(KEY) ?? 'null') as Partial<Record<string, unknown>> | null
    for (const key of Object.keys(settings) as (keyof Settings)[]) {
      const value = stored?.[key]
      if (typeof value === 'boolean') settings[key] = value
    }
  } catch {
    // Storage can be blocked, or hold something odd. Go on with the game's own.
  }
  return settings
}

/** saveSettings keeps the choices for the next visit. */
export function saveSettings(settings: Settings, shelf?: Shelf): void {
  try {
    shelf?.setItem(KEY, JSON.stringify(settings))
  } catch {
    // They still count until the page is closed.
  }
}

/** invert turns the steering round, for players who like it that way. */
export function invert({ turn, climb }: Steering, { invertTurn, invertClimb }: Settings): Steering {
  return { turn: invertTurn ? -turn : turn, climb: invertClimb ? -climb : climb }
}

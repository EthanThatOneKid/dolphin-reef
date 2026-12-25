import type { Button } from '@/gamepad'

/** Command is something the player can ask for with one press. "codes" are its keys, and the first is the one shown. */
type Command = Readonly<{ name: string; codes: readonly string[]; pad?: Button }>

/** COMMANDS are named after their buttons in the page. The labels, the settings and the keys themselves all come from here. */
export const COMMANDS = {
  sonar: { name: 'Sonar', codes: ['KeyE'], pad: 'X' },
  watch: { name: 'Watch the reef', codes: ['KeyV'], pad: 'Back' },
  book: { name: 'Album', codes: ['KeyB'], pad: 'Y' },
  // C was the only key for this at first.
  center: { name: 'Recenter tilt', codes: ['KeyR', 'KeyC'] },
  sound: { name: 'Sound', codes: ['KeyM'] },
  full: { name: 'Full screen', codes: ['KeyF'] },
  settings: { name: 'Settings', codes: ['KeyO'], pad: 'Start' },
} as const satisfies Record<string, Command>
export type CommandId = keyof typeof COMMANDS

/** COMMAND_LIST is every command with its name in the page. */
export const COMMAND_LIST = Object.entries(COMMANDS) as [CommandId, Command][]

/** keyLabel is what is printed on a letter key. */
export const keyLabel = (code: string) => code.replace(/^Key/, '')

/** commandForKey finds what a key asks for. */
export const commandForKey = (code: string) => COMMAND_LIST.find(([, { codes }]) => codes.includes(code))?.[0]

/** commandForButton finds what a gamepad button asks for. */
export const commandForButton = (button: Button) => COMMAND_LIST.find(([, { pad }]) => pad === button)?.[0]

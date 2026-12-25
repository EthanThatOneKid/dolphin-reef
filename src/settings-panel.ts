import { COMMAND_LIST, keyLabel } from '@/controls'
import type { Settings } from '@/settings'

/** What the settings list besides the commands: name, keys, gamepad. */
const HELD = [['Steer', ['Arrows', 'WASD'], 'Left stick'], ['Sprint', ['Space'], 'A or RT']] as const

function newKey(text: string) {
  const key = document.createElement('kbd')
  key.textContent = text
  return key
}

/** labelButtons shows on each button of the bar which key does the same. */
export function labelButtons(): void {
  for (const [id, { codes }] of COMMAND_LIST) {
    const button = document.getElementById(id)!
    const key = newKey(keyLabel(codes[0]))
    // Screen readers get it from the attribute, and the button keeps its plain name.
    key.ariaHidden = 'true'
    button.setAttribute('aria-keyshortcuts', keyLabel(codes[0]))
    button.append(' ', key)
  }
}

/** SettingsPanel is the settings on screen: switches, and a list of all the controls. */
export class SettingsPanel {
  #dialog = document.getElementById('options') as HTMLDialogElement
  #settings: Settings

  /** "change" is told which setting the player wants the other way round. */
  constructor(settings: Settings, change: (key: keyof Settings) => void) {
    this.#settings = settings
    for (const button of this.#switches()) {
      button.addEventListener('click', () => {
        change(button.dataset.setting as keyof Settings)
        this.update()
      })
    }
    this.#dialog.querySelector('.close')!.addEventListener('click', () => this.close())
    // A click beside the panel closes it.
    this.#dialog.addEventListener('click', (event) => event.target === this.#dialog && this.close())
    const table = this.#dialog.querySelector('tbody')!
    for (const [name, keys, pad] of HELD) table.append(newRow(name, keys, pad))
    for (const [, { name, codes, pad }] of COMMAND_LIST) table.append(newRow(name, codes.slice(0, 1).map(keyLabel), pad))
  }

  get open() {
    return this.#dialog.open
  }

  close() {
    this.#dialog.close()
  }

  show() {
    this.update()
    this.#dialog.showModal()
  }

  /** update makes the switches show what is chosen now. */
  update() {
    for (const button of this.#switches()) {
      button.ariaChecked = String(this.#settings[button.dataset.setting as keyof Settings])
    }
  }

  #switches() {
    return this.#dialog.querySelectorAll<HTMLButtonElement>('[role=switch]')
  }
}

function newRow(name: string, keys: readonly string[], pad = '') {
  const row = document.createElement('tr')
  const title = document.createElement('th')
  title.scope = 'row'
  title.textContent = name
  const [keyCell, padCell] = [document.createElement('td'), document.createElement('td')]
  keys.forEach((key, i) => keyCell.append(i ? ' or ' : '', newKey(key)))
  padCell.textContent = pad
  row.append(title, keyCell, padCell)
  return row
}

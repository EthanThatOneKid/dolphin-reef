import { describe, expect, it } from 'vitest'
import { COMMAND_LIST, commandForButton, commandForKey } from '@/controls'
import { invert, loadSettings, saveSettings } from '@/settings'

/** shelfWith is storage that starts with some text under every name. */
function shelfWith(text: string | null) {
  let kept = text
  return { getItem: () => kept, setItem: (_: string, value: string) => void (kept = value), removeItem: () => void (kept = null) }
}
const plain = { invertTurn: false, invertClimb: false, sound: true }

describe('settings', () => {
  it('come back on the next visit', () => {
    const shelf = shelfWith(null)
    expect(loadSettings(shelf)).toEqual(plain)
    saveSettings({ invertTurn: false, invertClimb: true, sound: false }, shelf)
    expect(loadSettings(shelf)).toEqual({ invertTurn: false, invertClimb: true, sound: false })
  })

  it('ignore anything odd, and work without storage', () => {
    for (const text of ['null', '{', '7', '{"sound":"no","other":true}']) expect(loadSettings(shelfWith(text))).toEqual(plain)
    expect(loadSettings()).toEqual(plain)
    const blocked = () => { throw new Error('blocked') }
    const shelf = { getItem: blocked, setItem: blocked, removeItem: blocked }
    expect(loadSettings(shelf)).toEqual(plain)
    expect(() => saveSettings(plain, shelf)).not.toThrow()
  })

  it('invert each way of steering by itself', () => {
    const asked = { turn: 0.5, climb: -1 }
    expect(invert(asked, plain)).toEqual(asked)
    expect(invert(asked, { ...plain, invertTurn: true })).toEqual({ turn: -0.5, climb: -1 })
    expect(invert(asked, { ...plain, invertClimb: true })).toEqual({ turn: 0.5, climb: 1 })
  })
})

describe('commands', () => {
  it('never share a key or a gamepad button, or take one that steers or sprints', () => {
    const codes = COMMAND_LIST.flatMap(([, command]) => command.codes)
    const pads = COMMAND_LIST.flatMap(([, { pad }]) => pad ?? [])
    expect(new Set([...codes, 'KeyW', 'KeyA', 'KeyS', 'KeyD']).size).toBe(codes.length + 4)
    expect(new Set([...pads, 'A']).size).toBe(pads.length + 1)
  })

  it('are found by key and by button', () => {
    expect(commandForKey('KeyR')).toBe('center')
    expect(commandForKey('KeyC')).toBe('center')
    expect(commandForKey('KeyW')).toBeUndefined()
    expect(commandForButton('Start')).toBe('settings')
    expect(commandForButton('LB')).toBeUndefined()
  })
})

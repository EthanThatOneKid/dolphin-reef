import { describe, expect, it } from 'vitest'
import { cardOf, landed, TRICKS } from '@/album/tricks'
import { newSwimmer, swim, type Steering } from '@/swim'
import { nameTrick } from '@/tricks'

describe('the tricks page', () => {
  it('has one place for every trick there can be', () => {
    const used = new Set<string>()
    for (let flips = -9; flips <= 9; flips++) {
      for (let rolls = -9; rolls <= 9; rolls++) {
        const trick = nameTrick(flips, rolls, 5)
        if (!trick) continue
        const card = cardOf(trick.name)!
        used.add(card.id)
        // The picture shows the same kind of turning.
        const both = card.id === 'both-2'
        if (!both) expect(Math.sign(card.flips)).toBe(Math.sign(flips))
        expect(card.rolls > 0).toBe(rolls !== 0)
        expect(both).toBe(Math.abs(flips) > 1 && Math.abs(rolls) > 1)
        if (!flips || !rolls) expect(Math.abs(card.flips) + card.rolls).toBe(Math.min(3, Math.abs(flips) + Math.abs(rolls)))
      }
    }
    expect(used.size).toBe(TRICKS.length)
  })

  it('keeps the best of the tricks that share a card', () => {
    const cards = landed(new Map([['Triple backflip', 900], ['5x backflip', 2300], ['Barrel roll', 0], ['Moonwalk', 5]]))
    expect([...cards].map(([{ id }, best]) => [id, best])).toEqual([
      ['back-3', { trick: '5x backflip', points: 2300 }], ['roll', { trick: 'Barrel roll', points: 0 }],
    ])
  })

  it('asks for nothing the dolphin cannot do', () => {
    const done = new Set<string>()
    for (const momentum of [0, 1]) {
      for (const climb of [-1, 0, 1]) {
        for (const turn of [0, 1]) {
          // Steer for a while, then let go and see what it was.
          for (let hold = 0.2; hold < 4; hold += 0.1) {
            const s = { ...newSwimmer(), y: -1, vy: 16, vz: 16, pitch: Math.PI / 4, momentum }
            if (momentum) Object.assign(s, { vy: 20, vz: 20 })
            const steering: Steering = { turn, climb }
            for (let time = 0, air = 0; time < 8; time += 1 / 60) {
              if (s.airborne) air += 1 / 60
              const steer = s.airborne && air < hold ? steering : { turn: 0, climb: s.airborne ? 0 : 0.5 }
              const event = swim(s, steer, true, 1 / 60, () => -30)
              if (event?.kind !== 'dive') continue
              if (event.trick) done.add(cardOf(event.trick.name)!.id)
              break
            }
          }
        }
      }
    }
    expect(TRICKS.map(({ id }) => id).filter((id) => !done.has(id))).toEqual([])
  })
})

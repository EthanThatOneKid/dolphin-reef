/** Best is the most points earned for each trick, by its full name. 0 means landed before scores were kept. */
export type Best = ReadonlyMap<string, number>

/** TrickCard is one entry on the tricks page. "flips" and "rolls" are how many arrows its picture has. */
export type TrickCard = { id: string; name: string; hint: string; covers: RegExp; flips: number; rolls: number }

/**
 * Names can go on for ever (7x backflip with a 4x barrel roll), so the last card of each kind takes the rest. A trick
 * goes on the first card that covers it.
 */
export const TRICKS: readonly TrickCard[] = [
  { id: 'back', name: 'Backflip', covers: /^backflip$/i, flips: 1, rolls: 0, hint: 'Leap, and keep rising.' },
  { id: 'back-2', name: 'Double backflip', covers: /^double backflip$/i, flips: 2, rolls: 0, hint: 'Sprint out of the water, then once more round.' },
  { id: 'back-3', name: 'Triple backflip', covers: /^\S+ backflip$/i, flips: 3, rolls: 0, hint: 'Three or more. Fill the momentum bar first.' },
  { id: 'front', name: 'Frontflip', covers: /^frontflip$/i, flips: -1, rolls: 0, hint: 'Leap, then dive before the water is there.' },
  { id: 'front-2', name: 'Double frontflip', covers: /^double frontflip$/i, flips: -2, rolls: 0, hint: 'Nose over tail, twice in one leap.' },
  { id: 'front-3', name: 'Triple frontflip', covers: /^\S+ frontflip$/i, flips: -3, rolls: 0, hint: 'Three or more, nose first, with all the momentum you can get.' },
  { id: 'roll', name: 'Barrel roll', covers: /^barrel roll$/i, flips: 0, rolls: 1, hint: 'In the air, lean to one side.' },
  { id: 'roll-2', name: 'Double barrel roll', covers: /^double barrel roll$/i, flips: 0, rolls: 2, hint: 'Lean over and stay there for two.' },
  { id: 'roll-3', name: 'Triple barrel roll', covers: /^\S+ barrel roll$/i, flips: 0, rolls: 3, hint: 'Three or more, round and round like a drill.' },
  { id: 'both-2', name: 'Double double', covers: /^\S+ \S+flip with an? \S+ barrel roll$/i, flips: 2, rolls: 2, hint: 'Two flips or more and two rolls or more, all in one leap.' },
  { id: 'back-roll', name: 'Backflip and roll', covers: /backflip with/i, flips: 1, rolls: 1, hint: 'Rise and lean at the same time.' },
  { id: 'front-roll', name: 'Frontflip and roll', covers: /frontflip with/i, flips: -1, rolls: 1, hint: 'Dive and lean at the same time.' },
]

/** cardOf is where a trick goes in the album. */
export function cardOf(trick: string): TrickCard | undefined {
  return TRICKS.find(({ covers }) => covers.test(trick))
}

/** landed gives the best trick on each card that has any. */
export function landed(best: Best): Map<TrickCard, { trick: string; points: number }> {
  const cards = new Map<TrickCard, { trick: string; points: number }>()
  for (const [trick, points] of best) {
    const card = cardOf(trick)
    if (card && points >= (cards.get(card)?.points ?? 0)) cards.set(card, { trick, points })
  }
  return cards
}

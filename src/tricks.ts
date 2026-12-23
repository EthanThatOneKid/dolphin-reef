/** Trick is what a clean landing earned. flips and rolls are whole turns; positive flips are backflips. */
export type Trick = { name: string; points: number; flips: number; rolls: number }

const COUNTS = ['', '', 'double ', 'triple ', 'quadruple ']

const several = (turns: number, name: string) => (COUNTS[Math.abs(turns)] ?? `${Math.abs(turns)}x `) + name

/** nameTrick names and scores a leap, given its whole turns and its highest point in metres. */
export function nameTrick(flips: number, rolls: number, peak: number): Trick | undefined {
  if (!flips && !rolls) return undefined
  const parts = []
  if (flips) parts.push(several(flips, flips > 0 ? 'backflip' : 'frontflip'))
  if (rolls) parts.push(several(rolls, 'barrel roll'))
  const name = parts.join(' with a ')
  // Each extra turn is harder to fit in than the last, and so is doing both at once.
  const turning = (100 * Math.abs(flips) ** 1.5 + 80 * Math.abs(rolls) ** 1.5) * (flips && rolls ? 1.5 : 1)
  const points = Math.round((turning + Math.max(0, peak) * 5) / 10) * 10
  return { name: name[0].toUpperCase() + name.slice(1), points, flips, rolls }
}

/** The lowest it goes, as pixels drawn for each pixel of the page. */
const LEAST = 0.5
/** Frames slower than this are worth losing sharpness for, and faster than this there is time to spare. */
const [SLOW, QUICK] = [1 / 42, 1 / 55]
/** Slow batches in a row before it goes down, and quick ones before it goes up. */
const [DOWN, UP] = [2, 3]
/** A rise that is undone within this many batches was a mistake. */
const SOON = 5
/** The most that mistakes can stretch the wait for the next rise. */
const LONGEST = 8

/**
 * Sharpness lowers the resolution on slow graphics rather than drop frames, and raises it again when there is time
 * to spare. It looks at the middle frame of a batch, and wants to see the same twice, so that a freeze or the first
 * sight of something new doesn't blur the picture.
 */
export class Sharpness {
  value: number
  #most: number
  #recent: number[] = []
  #slow = 0
  #quick = 0
  #patience = 1
  /** Batches since the last rise. */
  #since = Infinity

  constructor(most: number) {
    this.value = this.#most = most
  }

  /** frame takes the seconds since the last frame, and says whether the resolution should change. */
  frame(elapsed: number): boolean {
    // A gap this long means the tab was hidden.
    if (elapsed > 3) return false
    const recent = this.#recent
    recent.push(elapsed)
    if (recent.length < 45 && recent.reduce((sum, value) => sum + value) < 1.5) return false
    const middle = recent.sort((a, b) => a - b)[recent.length >> 1]
    recent.length = 0
    this.#since++
    this.#slow = middle > SLOW ? this.#slow + 1 : 0
    this.#quick = middle < QUICK ? this.#quick + 1 : 0
    // This rise has held, so the next one needn't wait long.
    if (this.#since === SOON + 1) this.#patience = 1

    if (this.#slow >= DOWN) {
      if (this.#since <= SOON) this.#patience = Math.min(LONGEST, this.#patience * 2)
      this.#slow = 0
      this.#since = Infinity
      return this.#set(this.value * (middle > 0.1 ? 0.6 : 0.82))
    }
    if (this.#quick < UP * this.#patience) return false
    this.#quick = 0
    if (this.value < this.#most) this.#since = 0
    return this.#set(this.value * 1.25)
  }

  #set(value: number) {
    const before = this.value
    this.value = Math.max(Math.min(LEAST, this.#most), Math.min(this.#most, value))
    return this.value !== before
  }
}

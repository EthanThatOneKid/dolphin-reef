/** Tilt is how the device is held, worked out from which way is up. */
export type Tilt = Readonly<{
  /** Clockwise degrees the device is turned from its natural upright, 0 to 360. */
  roll: number
  /** Degrees the screen faces up (90 is face up) or down (-90 is face down). 0 is vertical. */
  lean: number
}>

const RAD = Math.PI / 180

/** normalizeDegrees wraps any angle into 0 to 360. */
function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

/**
 * tiltFromUp splits the "up" direction, as the device sees it, into two angles
 * that can change at the same time without disturbing each other.
 */
function tiltFromUp(x: number, y: number, z: number): Tilt {
  return {
    roll: normalizeDegrees(Math.atan2(-x, y) / RAD),
    lean: Math.atan2(z, Math.hypot(x, y)) / RAD,
  }
}

/** tiltFromAngles reads the beta and gamma of a deviceorientation event. */
export function tiltFromAngles(beta: number, gamma: number): Tilt {
  const [b, g] = [beta * RAD, gamma * RAD]
  return tiltFromUp(-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g))
}

/**
 * tiltFromGravity reads an accelerometer: x to the right of the screen, y to its
 * top, z out of it, with the axis that points up positive. It returns undefined
 * in free fall, when nothing points up.
 */
export function tiltFromGravity(x: number, y: number, z: number): Tilt | undefined {
  const size = Math.hypot(x, y, z)
  return size < 1 ? undefined : tiltFromUp(x / size, y / size, z / size)
}

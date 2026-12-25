/** Rumbles is the part of a gamepad that shakes. Not every one has it. */
type Rumbles = { vibrationActuator?: GamepadHapticActuator | null }

/** buzz shakes the phone, and the gamepad if there is one. "strength" is from 0 to 1. iPhones don't let pages do it. */
export function buzz(strength: number, seconds: number, pad?: Rumbles): void {
  // Before the first touch, browsers refuse and complain in the console.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(seconds * 1000 * strength))
  const effect = { duration: seconds * 1000, strongMagnitude: strength, weakMagnitude: strength * 0.6 }
  void pad?.vibrationActuator?.playEffect?.('dual-rumble', effect).catch(() => undefined)
}

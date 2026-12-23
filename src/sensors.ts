import { tiltFromAngles, tiltFromGravity, type Tilt } from '@/tilt'

type Permissioned = { requestPermission?: () => Promise<'granted' | 'denied'> }
type AccelerometerLike = EventTarget & { x: number | null; y: number | null; z: number | null; start(): void }
type HostWindow = Window & { Accelerometer?: new (options: { frequency: number }) => AccelerometerLike }

/** screenAngle is how far the browser has turned the picture, in degrees. */
export function screenAngle(): number {
  // Safari before 16.4 has no screen.orientation.
  return (screen.orientation as ScreenOrientation | undefined)?.angle ?? (window.orientation as number | undefined) ?? 0
}

/**
 * Sensors keeps the latest device tilt. The same approach as
 * https://github.com/EthanThatOneKid/tilt-scope, which explains the sources.
 */
export class Sensors {
  tilt: Tilt | undefined
  #orientation = false
  #started = false

  /** start must be called from a tap, which iOS needs before it shares motion. */
  async start(): Promise<void> {
    if (this.#started) return
    this.#started = true
    const event = typeof DeviceOrientationEvent === 'undefined' ? undefined : DeviceOrientationEvent as Permissioned
    const ask = event?.requestPermission?.bind(event)
    try {
      if (await ask?.() === 'denied') return
    } catch {
      this.#started = false
      return
    }
    addEventListener('deviceorientation', ({ beta, gamma }) => {
      // Computers without a gyroscope send one event full of nulls.
      if (beta === null || gamma === null) return
      this.#orientation = true
      this.tilt = tiltFromAngles(beta, gamma)
    })
    const Accelerometer = (window as HostWindow).Accelerometer
    // Skip Safari's gravity: it always has orientation too, and reports the opposite sign.
    if (!Accelerometer) return ask ? undefined : this.#useMotionEvent()
    try {
      const accelerometer = new Accelerometer({ frequency: 60 })
      accelerometer.addEventListener('reading', () => this.#gravity(accelerometer))
      accelerometer.addEventListener('error', () => this.#useMotionEvent())
      accelerometer.start()
    } catch {
      // Thrown when the page is framed without access to the sensor.
      this.#useMotionEvent()
    }
  }

  #useMotionEvent() {
    addEventListener('devicemotion', ({ accelerationIncludingGravity: gravity }) => gravity && this.#gravity(gravity))
  }

  #gravity({ x, y, z }: { x: number | null; y: number | null; z: number | null }) {
    if (this.#orientation || x === null || y === null || z === null) return
    this.tilt = tiltFromGravity(x, y, z) ?? this.tilt
  }
}

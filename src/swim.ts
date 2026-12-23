import type { Tilt } from '@/tilt'

/** Steering is what the player asks for: each from -1 to 1, right and up being positive. */
export type Steering = Readonly<{ turn: number; climb: number }>

/** Swimmer is the dolphin's whole physical state. Angles are radians; the water's surface is y = 0. */
export type Swimmer = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  yaw: number; pitch: number; roll: number
  /** Extra roll from spinning in the air. */
  spin: number
  /** 0 to 1. */
  air: number
  /** True from running out of air until the dolphin has breathed. */
  gasping: boolean
  airborne: boolean
}

/** StepEvent is something worth a sound or a splash. */
export type StepEvent = 'leap' | 'dive' | undefined

const RAD = Math.PI / 180
const FULL_TURN = 30
const FULL_CLIMB = 24
const DEAD_ZONE = 0.06
const GRAVITY = 14
const CLEARANCE = 1.2

/** REACH is how far from the middle the reef goes before currents turn the dolphin back. */
export const REACH = 205

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const wrap = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians))
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

function shape(value: number) {
  const size = clamp((Math.abs(value) - DEAD_ZONE) / (1 - DEAD_ZONE), 0, 1)
  return Math.sign(value) * size
}

/** Up as the picture on screen sees it, which stays right when the screen flips. */
function upOnScreen(tilt: Tilt, screenAngle: number) {
  const [roll, lean, angle] = [tilt.roll * RAD, tilt.lean * RAD, screenAngle * RAD]
  const [x, y] = [-Math.sin(roll) * Math.cos(lean), Math.cos(roll) * Math.cos(lean)]
  return {
    right: x * Math.cos(angle) - y * Math.sin(angle),
    top: x * Math.sin(angle) + y * Math.cos(angle),
    out: Math.sin(lean),
  }
}

/** leanOnScreen is how far the picture leans back, in degrees. It is what "Recenter" remembers. */
export function leanOnScreen(tilt: Tilt, screenAngle: number): number {
  const up = upOnScreen(tilt, screenAngle)
  return Math.atan2(up.out, Math.hypot(up.top, up.right) * (up.top < 0 ? -1 : 1)) / RAD
}

/** steerFromTilt turns the way the device is held into steering, given the lean that counts as level. */
export function steerFromTilt(tilt: Tilt, screenAngle: number, levelLean: number): Steering {
  const up = upOnScreen(tilt, screenAngle)
  const turn = Math.asin(clamp(-up.right, -1, 1)) / RAD
  const climb = wrap((levelLean - leanOnScreen(tilt, screenAngle)) * RAD) / RAD
  return { turn: shape(turn / FULL_TURN), climb: shape(climb / FULL_CLIMB) }
}

export function newSwimmer(): Swimmer {
  return {
    x: 0, y: -7, z: -30, vx: 0, vy: 0, vz: 8, yaw: 0, pitch: 0, roll: 0, spin: 0, air: 1, gasping: false, airborne: false,
  }
}

/** swim moves the dolphin forward by dt seconds. floor gives the height of the ground. */
export function swim(
  s: Swimmer, steering: Steering, sprint: boolean, dt: number, floor: (x: number, z: number) => number,
): StepEvent {
  let event: StepEvent
  if (s.airborne) {
    s.vy -= GRAVITY * dt
    s.yaw -= steering.turn * 0.7 * dt
    s.pitch += (Math.atan2(s.vy, Math.hypot(s.vx, s.vz)) - s.pitch) * ease(7, dt)
    if (sprint) s.spin += 7.5 * dt
  } else {
    let climb = s.gasping ? 0.85 : steering.climb * 1.1
    if (s.y < floor(s.x, s.z) + CLEARANCE * 1.6) climb = Math.max(climb, 0.3)
    s.yaw -= steering.turn * 1.45 * dt
    s.pitch += (climb - s.pitch) * ease(3.2, dt)
    s.spin = wrap(s.spin) * (1 - ease(4, dt))
    const speed = sprint ? 18 : 9.5
    const grip = ease(3.5, dt)
    s.vx += (Math.sin(s.yaw) * Math.cos(s.pitch) * speed - s.vx) * grip
    s.vy += (Math.sin(s.pitch) * speed - s.vy) * grip
    s.vz += (Math.cos(s.yaw) * Math.cos(s.pitch) * speed - s.vz) * grip
  }
  s.roll += (steering.turn * 0.75 - s.roll) * ease(4, dt)
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt

  if (Math.hypot(s.x, s.z) > REACH) turnToward(s, Math.atan2(-s.x, -s.z), dt)

  const ground = floor(s.x, s.z) + CLEARANCE
  if (s.y < ground) {
    if (ground > -0.8) {
      // A beach: slide back down the slope instead of up onto it.
      const slopeX = floor(s.x + 1, s.z) - floor(s.x - 1, s.z)
      const slopeZ = floor(s.x, s.z + 1) - floor(s.x, s.z - 1)
      const steep = Math.hypot(slopeX, slopeZ) || 1
      s.x -= slopeX / steep * 22 * dt
      s.z -= slopeZ / steep * 22 * dt
      turnToward(s, Math.atan2(-slopeX, -slopeZ), dt)
    } else {
      s.y = ground
    }
    s.vy = Math.max(s.vy, 0)
  }

  if (!s.airborne && s.y > 0.35) {
    s.airborne = true
    event = 'leap'
  } else if (s.airborne && s.y < 0) {
    s.airborne = false
    event = 'dive'
  }

  const breathing = s.y > -1.6
  s.air = clamp(s.air + (breathing ? 0.8 : sprint ? -1 / 32 : -1 / 55) * dt, 0, 1)
  if (s.air === 0) s.gasping = true
  if (s.air > 0.5) s.gasping = false
  return event
}

function turnToward(s: Swimmer, yaw: number, dt: number) {
  s.yaw += wrap(yaw - s.yaw) * ease(2.2, dt)
}

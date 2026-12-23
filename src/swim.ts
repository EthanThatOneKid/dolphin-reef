import type { Solids } from '@/solids'
import type { Tilt } from '@/tilt'
import { nameTrick, type Trick } from '@/tricks'

/** Steering is what the player asks for: each from -1 to 1, right and up being positive. */
export type Steering = Readonly<{ turn: number; climb: number }>

/** Swimmer is the dolphin's whole physical state. Angles are radians; the water's surface is y = 0. */
export type Swimmer = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  yaw: number; pitch: number; roll: number
  /** Extra pitch from flipping in the air, nose up being positive. The body is drawn at pitch + flip. */
  flip: number
  /** Extra roll from spinning in the air. */
  spin: number
  /** How fast flip and spin are changing, in radians a second. */
  flipRate: number
  spinRate: number
  /** Which way the dolphin is turning to get past something, 1 or -1, times the seconds it keeps to that side. */
  dodge: number
  /** 0 to 1. Clean tricks and hoops add to it, and it makes the dolphin faster. */
  momentum: number
  /** Speed when the last leap began. */
  takeoff: number
  /** The highest y of the last leap. */
  peak: number
  /** 0 to 1. */
  air: number
  /** True from running out of air until the dolphin has breathed. */
  gasping: boolean
  airborne: boolean
}

/** SwimEvent is something worth a sound or a splash. A dive that isn't clean is a belly flop. */
export type SwimEvent =
  | { kind: 'leap'; speed: number }
  | { kind: 'dive'; speed: number; peak: number; clean: boolean; trick?: Trick }
  | { kind: 'bump'; force: number }

const RAD = Math.PI / 180
const TURN = Math.PI * 2
const FULL_TURN = 30
const FULL_CLIMB = 24
const DEAD_ZONE = 0.06
const GRAVITY = 14
const CLEARANCE = 1.2
/** Even on a beach the belly stays this far above the sand. */
const BELLY = 0.4
/** The longest step taken at once. At top speed it covers about 0.25, too little to pass through a thin bar. */
const STEP = 0.01
/** The body is felt as balls of this radius, this far along it from the middle. */
const GIRTH = 0.42
const BODY = [1.05, 0.1, -0.85]
/** Hits faster than this are heard and bounce. Anything softer just slides. */
const HARD = 5
const BOUNCE = 0.35
/** Seconds for full momentum to drain away under water. */
const DRAIN = 8
const TOP_SPEED = 30
/** How far off a landing can be and still be clean. Roll matters less than coming down nose first. */
const CLEAN_FLIP = 50 * RAD
const CLEAN_ROLL = 80 * RAD
/** A turn this close to finished counts. */
const NEARLY = 60 * RAD
/** A hop lower than this is over before anything can be done about it, so it is never a belly flop. */
const HOP = 1.2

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
    x: 0, y: -7, z: -30, vx: 0, vy: 0, vz: 8, yaw: 0, pitch: 0, roll: 0,
    flip: 0, spin: 0, flipRate: 0, spinRate: 0, dodge: 0, momentum: 0, takeoff: 0, peak: 0,
    air: 1, gasping: false, airborne: false,
  }
}

/** boost adds momentum and an instant push the way the dolphin is already going. */
export function boost(s: Swimmer, amount: number): void {
  s.momentum = clamp(s.momentum + amount, 0, 1)
  const speed = Math.hypot(s.vx, s.vy, s.vz)
  if (speed) scaleVelocity(s, Math.max(speed, Math.min(TOP_SPEED, speed + amount * 8)) / speed)
}

/**
 * swim moves the dolphin forward by dt seconds. floor gives the height of the
 * ground, and solids is everything else that can't be swum through.
 */
export function swim(
  s: Swimmer, steering: Steering, sprint: boolean, dt: number, floor: (x: number, z: number) => number,
  solids?: Pick<Solids, 'push'>,
): SwimEvent | undefined {
  let event: SwimEvent | undefined
  let force = 0
  const steps = Math.ceil(dt / STEP)
  for (let i = 0; i < steps; i++) {
    const step = dt / steps
    move(s, steering, sprint, step, floor)
    if (solids) force = Math.max(force, collide(s, solids, step))
    // Last, so that nothing can push the dolphin into the ground.
    stayAbove(s, floor, step)
    event = crossSurface(s) ?? event
    breathe(s, sprint, step)
  }
  return event ?? (force > HARD ? { kind: 'bump', force } : undefined)
}

function move(
  s: Swimmer, steering: Steering, sprint: boolean, dt: number, floor: (x: number, z: number) => number,
) {
  if (s.airborne) {
    s.vy -= GRAVITY * dt
    // The leap bends a little with the steering, and the body with it.
    const bend = -steering.turn * 0.35 * dt
    s.yaw += bend
    const [sin, cos] = [Math.sin(bend), Math.cos(bend)]
    ;[s.vx, s.vz] = [s.vx * cos + s.vz * sin, s.vz * cos - s.vx * sin]
    s.pitch += (arc(s) - s.pitch) * ease(7, dt)
    const pace = (3.5 + s.takeoff * 0.135 + s.momentum * 0.2) * (sprint ? 1.14 : 1)
    s.flipRate = tumble(s.flip, s.flipRate, steering.climb, pace, dt)
    s.spinRate = tumble(s.spin, s.spinRate, steering.turn, pace * 1.2, dt)
    s.flip += s.flipRate * dt
    s.spin += s.spinRate * dt
  } else {
    let climb = s.gasping ? 0.85 : steering.climb * 1.1
    if (s.y < floor(s.x, s.z) + CLEARANCE * 1.6) climb = Math.max(climb, 0.3)
    s.yaw -= steering.turn * 1.45 * dt
    s.pitch += (climb - s.pitch) * ease(3.2, dt)
    s.flip = wrap(s.flip) * (1 - ease(4, dt))
    s.spin = wrap(s.spin) * (1 - ease(4, dt))
    // Kept while in the air, so a long leap doesn't use up what it was made with.
    s.momentum = Math.max(0, s.momentum - dt / DRAIN)
    const speed = (sprint ? 18 : 9.5) * (1 + 0.35 * s.momentum)
    const grip = ease(3.5, dt)
    s.vx += (Math.sin(s.yaw) * Math.cos(s.pitch) * speed - s.vx) * grip
    s.vy += (Math.sin(s.pitch) * speed - s.vy) * grip
    s.vz += (Math.cos(s.yaw) * Math.cos(s.pitch) * speed - s.vz) * grip
  }
  s.roll += (steering.turn * 0.75 - s.roll) * ease(4, dt)
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt

  if (Math.hypot(s.x, s.z) > REACH) turnToward(s, Math.atan2(-s.x, -s.z), 2.2, dt)
}

/** The angle of travel above the horizon. */
const arc = (s: Swimmer) => Math.atan2(s.vy, Math.hypot(s.vx, s.vz))

/**
 * tumble gives the new rate of a flip or roll. Steering hard spins the body, and
 * letting go eases it to the nearest full turn. Steering gently does some of
 * both, which leans the body without ever turning it over.
 */
function tumble(angle: number, rate: number, push: number, pace: number, dt: number) {
  const hard = Math.sign(push) * clamp((Math.abs(push) - 0.35) / 0.65, 0, 1)
  const settle = Math.max(0, 1 - 2 * Math.abs(hard))
  // Looking ahead to where the turn is carrying the body makes it finish that turn rather than undo it.
  const wanted = hard * pace - settle * 5 * wrap(angle + rate * 0.2)
  return rate + (wanted - rate) * ease(8, dt)
}

/** collide pushes the body out of whatever it touches, and returns the speed of the hardest hit. */
function collide(s: Swimmer, solids: Pick<Solids, 'push'>, dt: number) {
  let force = 0
  s.dodge = Math.sign(s.dodge) * Math.max(0, Math.abs(s.dodge) - dt)
  const lift = s.pitch + s.flip
  const [fx, fy, fz] = [Math.sin(s.yaw) * Math.cos(lift), Math.sin(lift), Math.cos(s.yaw) * Math.cos(lift)]
  for (const along of BODY) {
    const [x, y, z] = [s.x + fx * along, s.y + fy * along, s.z + fz * along]
    const ball = { x, y, z }
    const out = solids.push(ball, GIRTH)
    if (!out) continue
    s.x += ball.x - x
    s.y += ball.y - y
    s.z += ball.z - z
    const closing = -(s.vx * out.x + s.vy * out.y + s.vz * out.z)
    if (closing > 0) {
      const back = closing * (closing > HARD ? 1 + BOUNCE : 1)
      s.vx += out.x * back
      s.vy += out.y * back
      s.vz += out.z * back
      force = Math.max(force, closing)
    }
    steerOff(s, out, dt)
  }
  return force
}

/** steerOff turns a dolphin that is nosing into something until it can slide past. */
function steerOff(s: Swimmer, out: { x: number; y: number; z: number }, dt: number) {
  if (s.airborne && out.y > 0.5) {
    // Down on top of something: wriggle off it, as nothing else would end the leap.
    s.vx += Math.sin(s.yaw) * 12 * dt
    s.vz += Math.cos(s.yaw) * 12 * dt
  }
  const [x, y, z] = [Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.yaw) * Math.cos(s.pitch)]
  const facing = x * out.x + y * out.y + z * out.z
  if (facing >= 0) return
  // Keep to one side for a while. In a corner, each wall alone would turn the dolphin back into the other.
  const nearer = Math.cos(s.yaw) * out.x - Math.sin(s.yaw) * out.z < 0 ? -1 : 1
  const side = Math.sign(s.dodge) || nearer
  s.dodge = side * 0.6
  const turn = (0.3 - facing) * 5 * dt
  s.yaw += side * Math.hypot(out.x, out.z) * turn
  if (!s.airborne) s.pitch += out.y * turn
}

function stayAbove(s: Swimmer, floor: (x: number, z: number) => number, dt: number) {
  const ground = floor(s.x, s.z) + CLEARANCE
  if (s.y >= ground) return
  if (ground > -0.8) {
    // A beach: slide back down the slope instead of up onto it.
    const slopeX = floor(s.x + 1, s.z) - floor(s.x - 1, s.z)
    const slopeZ = floor(s.x, s.z + 1) - floor(s.x, s.z - 1)
    const steep = Math.hypot(slopeX, slopeZ) || 1
    s.x -= slopeX / steep * 22 * dt
    s.z -= slopeZ / steep * 22 * dt
    turnToward(s, Math.atan2(-slopeX, -slopeZ), 2.2, dt)
    s.y = Math.max(s.y, floor(s.x, s.z) + BELLY)
  } else {
    s.y = ground
  }
  s.vy = Math.max(s.vy, 0)
}

function crossSurface(s: Swimmer): SwimEvent | undefined {
  if (s.airborne) s.peak = Math.max(s.peak, s.y)
  const speed = Math.hypot(s.vx, s.vy, s.vz)
  if (!s.airborne && s.y > 0.35) {
    s.airborne = true
    s.takeoff = speed
    s.peak = s.y
    // What is left of the last leap's turns must not count toward this one.
    s.flipRate = s.spinRate = 0
    return { kind: 'leap', speed }
  }
  if (s.airborne && s.y < 0) {
    s.airborne = false
    return land(s, speed)
  }
}

function land(s: Swimmer, speed: number): SwimEvent {
  const { peak } = s
  const askew = Math.abs(wrap(s.pitch + s.flip - arc(s))) > CLEAN_FLIP || Math.abs(wrap(s.spin)) > CLEAN_ROLL
  if (askew && peak > HOP) {
    scaleVelocity(s, 0.25)
    s.momentum *= 0.2
    return { kind: 'dive', speed, peak, clean: false }
  }
  const trick = nameTrick(wholeTurns(s.flip), wholeTurns(s.spin), peak)
  if (trick) boost(s, 0.3 + 0.1 * (Math.abs(trick.flips) + Math.abs(trick.rolls)))
  return { kind: 'dive', speed, peak, clean: true, trick }
}

/** Adding 0 turns -0 into 0. */
const wholeTurns = (angle: number) => Math.sign(angle) * Math.floor((Math.abs(angle) + NEARLY) / TURN) + 0

function breathe(s: Swimmer, sprint: boolean, dt: number) {
  const breathing = s.y > -1.6
  s.air = clamp(s.air + (breathing ? 0.8 : sprint ? -1 / 32 : -1 / 55) * dt, 0, 1)
  if (s.air === 0) s.gasping = true
  if (s.air > 0.5) s.gasping = false
}

function scaleVelocity(s: Swimmer, by: number) {
  s.vx *= by
  s.vy *= by
  s.vz *= by
}

function turnToward(s: Swimmer, yaw: number, rate: number, dt: number) {
  s.yaw += wrap(yaw - s.yaw) * ease(rate, dt)
}

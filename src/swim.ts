import type { Solids } from '@/solids'
import type { Tilt } from '@/tilt'
import { nameTrick, type Trick } from '@/tricks'
import { tuning } from '@/tuning'

/**
 * Steering is what the player asks for: each from -1 to 1, right and up being positive.
 * A climb further than that, up to OVER, asks to loop right round.
 */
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
  /** How long the player has kept turning hard one way, or climbing or diving: seconds, right and up being positive. */
  turned: number
  climbed: number
  /** 1 while looping up and over to face the other way, -1 while looping down and under, or 0. */
  loop: number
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
  /** True from touching dry land until the dolphin has slid back into the water. */
  beached: boolean
}

/** SwimEvent is something worth a sound or a splash. A dive that isn't clean is a belly flop. */
export type SwimEvent =
  | { kind: 'leap'; speed: number }
  | { kind: 'dive'; speed: number; peak: number; clean: boolean; trick?: Trick }
  | { kind: 'bump'; force: number }

const RAD = Math.PI / 180
const TURN = Math.PI * 2
/** Tilting this many times past a full climb means "turn me round". */
const OVER = 1.6
/** Steering at least this hard counts as keeping at it. */
const HARD_OVER = 0.9
/** On a beach the belly stays this far above the sand. */
const BELLY = 0.4
/** The longest step taken at once. At top speed it covers about 0.25, too little to pass through a thin bar. */
const STEP = 0.01
/** The body is felt as balls of this radius, this far along it from the middle. */
const GIRTH = 0.42
const BODY = [1.05, 0.1, -0.85]

const { swimming, turning, looping, air, shore, bumps, breath, steering: tilting } = tuning

/** REACH is how far from the middle the reef goes before currents turn the dolphin back. */
export const REACH = 205

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const wrap = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians))
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

function shape(value: number, most = 1) {
  const size = clamp((Math.abs(value) - tilting.deadZone) / (1 - tilting.deadZone), 0, most)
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
  return { turn: shape(turn / tilting.fullTurnDegrees), climb: shape(climb / tilting.fullClimbDegrees, OVER) }
}

export function newSwimmer(): Swimmer {
  return {
    x: 0, y: -7, z: -30, vx: 0, vy: 0, vz: 8, yaw: 0, pitch: 0, roll: 0,
    flip: 0, spin: 0, flipRate: 0, spinRate: 0, turned: 0, climbed: 0, loop: 0, dodge: 0, momentum: 0, takeoff: 0, peak: 0,
    air: 1, gasping: false, airborne: false, beached: false,
  }
}

/** boost adds momentum and an instant push the way the dolphin is already going. */
export function boost(s: Swimmer, amount: number): void {
  s.momentum = clamp(s.momentum + amount, 0, 1)
  const speed = Math.hypot(s.vx, s.vy, s.vz)
  if (speed) scaleVelocity(s, Math.max(speed, Math.min(swimming.topSpeed, speed + amount * 8)) / speed)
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
  return event ?? (force > bumps.hard ? { kind: 'bump', force } : undefined)
}

function move(
  s: Swimmer, steering: Steering, sprint: boolean, dt: number, floor: (x: number, z: number) => number,
) {
  if (s.airborne) {
    s.vy -= air.gravity * dt
    // The leap bends a little with the steering, and the body with it.
    const bend = -steering.turn * air.bend * dt
    s.yaw += bend
    const [sin, cos] = [Math.sin(bend), Math.cos(bend)]
    ;[s.vx, s.vz] = [s.vx * cos + s.vz * sin, s.vz * cos - s.vx * sin]
    s.pitch += (arc(s) - s.pitch) * ease(7, dt)
    const pace = (air.flipPace + s.takeoff * air.flipPerSpeed + s.momentum * air.flipPerMomentum) * (sprint ? air.sprintSpin : 1)
    // No tricks on land.
    const free = Number(!s.beached)
    s.flipRate = tumble(s.flip, s.flipRate, steering.climb * free, pace, dt)
    s.spinRate = tumble(s.spin, s.spinRate, steering.turn * free, pace * air.rollPace, dt)
    s.flip += s.flipRate * dt
    s.spin += s.spinRate * dt
  } else {
    const depth = s.y - floor(s.x, s.z)
    const carve = Math.min(1, Math.abs(s.turned) / turning.carveAfter)
    s.turned = keepAt(s.turned, steering.turn, dt)
    s.climbed = keepAt(s.climbed, steering.climb, dt)
    if (!s.loop && wantsLoop(s, steering, sprint, depth)) s.loop = Math.sign(steering.climb)
    if (s.loop) {
      s.pitch += s.loop * looping.rate * dt
      // Nearly level again, but upside down and facing back.
      if (Math.abs(s.pitch) > 2.9) endLoop(s)
    } else {
      let climb = s.gasping ? 0.85 : clamp(steering.climb, -1, 1) * swimming.steepestClimb
      if (depth < bumps.clearance * 1.6) climb = Math.max(climb, 0.3)
      // A turn that is kept up gets tighter, so facing the other way takes half the time.
      s.yaw -= steering.turn * turning.rate * (1 + turning.carveTighter * carve) * dt
      s.pitch += (climb - s.pitch) * ease(swimming.climbQuickness, dt)
    }
    s.flip = wrap(s.flip) * (1 - ease(4, dt))
    s.spin = wrap(s.spin) * (1 - ease(4, dt))
    // Kept while in the air, so a long leap doesn't use up what it was made with.
    s.momentum = Math.max(0, s.momentum - dt / swimming.momentumLasts)
    const speed = s.loop ? looping.speed
      : (sprint ? swimming.sprintSpeed : swimming.cruiseSpeed) * (1 + swimming.momentumBoost * s.momentum)
    // Hard turns hold the water better, or the dolphin would drift wide of where it points.
    const grip = ease(s.loop ? looping.grip : swimming.grip + turning.carveGrip * carve, dt)
    s.vx += (Math.sin(s.yaw) * Math.cos(s.pitch) * speed - s.vx) * grip
    s.vy += (Math.sin(s.pitch) * speed - s.vy) * grip
    s.vz += (Math.cos(s.yaw) * Math.cos(s.pitch) * speed - s.vz) * grip
  }
  const bank = turning.bank + (s.airborne ? 0 : turning.carveBank * Math.min(1, Math.abs(s.turned) / turning.carveAfter))
  s.roll += (steering.turn * bank - s.roll) * ease(4, dt)
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt

  if (Math.hypot(s.x, s.z) > REACH) turnToward(s, Math.atan2(-s.x, -s.z), 2.2, dt)
}

/** keepAt counts the seconds of steering hard one way. Easing off or changing sides starts again. */
function keepAt(seconds: number, push: number, dt: number) {
  if (Math.abs(push) < HARD_OVER) return Math.abs(seconds) > 2 ? 0 : Math.sign(seconds) * Math.max(0, Math.abs(seconds) - 4 * dt)
  return Math.sign(push) === Math.sign(seconds) ? seconds + Math.sign(push) * dt : Math.sign(push) * dt
}

/**
 * wantsLoop says whether to turn right round: up and over, or down and under. Sprinting
 * always goes straight, for leaping, and so does a climb that is about to reach the surface.
 */
function wantsLoop(s: Swimmer, { climb }: Steering, sprint: boolean, depth: number) {
  if (sprint || s.gasping || climb > 0 && s.air < 0.3) return false
  // After a loop the steering has to ease off before the next one.
  const asked = Math.abs(s.climbed) < LOOPED && (Math.abs(climb) > OVER * 0.93 || Math.abs(s.climbed) > looping.patience)
  if (!asked) return false
  // What is left of a half circle, from the way the dolphin already points.
  const room = looping.speed / looping.rate * (1 + Math.cos(s.pitch)) + 2
  return climb > 0 ? s.y < -Math.max(room, s.vy * 1.3) : depth > room
}

/** LOOPED marks "climbed" after a loop. No one steers one way for this long. */
const LOOPED = 1e6

/** endLoop puts the same pose in other words: facing back and rolled over, which then rolls upright. */
function endLoop(s: Swimmer) {
  s.pitch = Math.sign(s.pitch) * Math.PI - s.pitch
  s.yaw = wrap(s.yaw + Math.PI)
  s.spin = s.roll < 0 ? -Math.PI : Math.PI
  s.climbed = s.loop * LOOPED
  s.loop = 0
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
  const wanted = hard * pace - settle * air.settle * wrap(angle + rate * 0.2)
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
      const back = closing * (closing > bumps.hard ? 1 + bumps.bounce : 1)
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
  if (!s.airborne && !s.loop) s.pitch += out.y * turn
}

/**
 * stayAbove keeps the dolphin off the ground. It only ever changes the way it is going, as slopes do,
 * so the shallows turn it back smoothly and dry land is a slide into the water.
 */
function stayAbove(s: Swimmer, floor: (x: number, z: number) => number, dt: number) {
  const ground = floor(s.x, s.z)
  // 0 in deep water, 1 at the waterline and more above it.
  const shallow = Math.max(0, 1 + ground / 4)
  const lowest = ground + bumps.clearance + (BELLY - bumps.clearance) * Math.min(1, shallow)
  const touching = s.y < lowest
  // Close to the ground the water carries the dolphin along it, so that it never hits the slope hard.
  const near = s.airborne ? 0 : clamp(1 - (s.y - lowest) / bumps.cushion, 0, 1)
  if (!touching && !near && (s.airborne || !shallow)) return
  const slopeX = (floor(s.x + 1, s.z) - floor(s.x - 1, s.z)) / 2
  const slopeZ = (floor(s.x, s.z + 1) - floor(s.x, s.z - 1)) / 2
  const steep = Math.hypot(slopeX, slopeZ) || 1
  const [downX, downZ] = [-slopeX / steep, -slopeZ / steep]
  if (touching) s.y = lowest
  // Lose the part of the speed that goes into the ground, and keep the part along it.
  const upright = 1 / Math.hypot(slopeX, slopeZ, 1)
  const into = Math.min(0, (s.vy - s.vx * slopeX - s.vz * slopeZ) * upright) * (touching ? 1 : ease(12 * near, dt))
  if (into) {
    const before = Math.hypot(s.vx, s.vy, s.vz)
    s.vx += slopeX * upright * into
    s.vy -= upright * into
    s.vz += slopeZ * upright * into
    const after = Math.hypot(s.vx, s.vy, s.vz)
    if (near && after > 1) scaleVelocity(s, before / after)
  }
  if (!shallow) return
  if (touching && s.airborne) s.beached = true
  // Slow whatever goes up the beach, and draw everything back down it.
  const up = Math.max(0, -(s.vx * downX + s.vz * downZ)) * ease(3 * shallow, dt)
  const draw = (s.beached ? shore.slide : shore.push * Math.min(1, shallow) ** 2) * dt
  s.vx += downX * (up + draw)
  s.vz += downZ * (up + draw)
  turnToward(s, Math.atan2(downX, downZ), shore.turn * Math.min(1.5, shallow), dt)
}

function crossSurface(s: Swimmer): SwimEvent | undefined {
  if (s.airborne) s.peak = Math.max(s.peak, s.y)
  const speed = Math.hypot(s.vx, s.vy, s.vz)
  if (!s.airborne && s.y > 0.35) {
    if (Math.abs(s.pitch) > Math.PI / 2) endLoop(s)
    s.loop = 0
    s.beached = false
    s.airborne = true
    s.takeoff = speed
    s.peak = s.y
    // What is left of the last leap's turns must not count toward this one.
    s.flipRate = s.spinRate = 0
    return { kind: 'leap', speed }
  }
  if (s.airborne && s.y < 0) {
    s.airborne = false
    s.turned = s.climbed = 0
    // Sliding in is not a landing.
    if (s.beached) s.peak = s.flip = s.spin = 0
    s.beached = false
    return land(s, speed)
  }
}

function land(s: Swimmer, speed: number): SwimEvent {
  const { peak } = s
  const askew = Math.abs(wrap(s.pitch + s.flip - arc(s))) > air.cleanFlipDegrees * RAD || Math.abs(wrap(s.spin)) > air.cleanRollDegrees * RAD
  if (askew && peak > air.hop) {
    scaleVelocity(s, 0.25)
    s.momentum *= 0.2
    return { kind: 'dive', speed, peak, clean: false }
  }
  const trick = nameTrick(wholeTurns(s.flip), wholeTurns(s.spin), peak)
  if (trick) boost(s, 0.3 + 0.1 * (Math.abs(trick.flips) + Math.abs(trick.rolls)))
  return { kind: 'dive', speed, peak, clean: true, trick }
}

/** Adding 0 turns -0 into 0. */
const wholeTurns = (angle: number) => Math.sign(angle) * Math.floor((Math.abs(angle) + air.nearlyDegrees * RAD) / TURN) + 0

function breathe(s: Swimmer, sprint: boolean, dt: number) {
  const breathing = s.y > -1.6
  s.air = clamp(s.air + (breathing ? breath.refill : -1 / (sprint ? breath.lastsSprinting : breath.lasts)) * dt, 0, 1)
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

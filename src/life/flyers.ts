import { Color, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import { ease, laneAt, openWater, Sight, turnTo } from '@/life/lane'
import { blade, eyes, fork, loft, type Slice } from '@/life/loft'
import type { Solids } from '@/solids'

/**
 * The mood is: tail phase, how far the wings are spread, and how hard the tail beats. uv.x is 1 on the wings and
 * uv.y is where along the body they are rooted. Folded, a wing swings back and closes like a fan.
 */
const MOTION = `
  if (uv.x > 0.5) {
    float side = sign(position.x);
    float spread = aMood.y;
    float outward = abs(position.x) - 0.1;
    float chord = (position.z - uv.y) * mix(0.3, 1.0, spread);
    float fold = (1.0 - spread) * 1.5;
    transformed.x = side * (0.1 + outward * cos(fold) + chord * sin(fold));
    transformed.z = uv.y - outward * sin(fold) + chord * cos(fold);
    // Air lifts the wing tips, and makes the trailing edge flutter.
    transformed.y += spread * outward * (0.14 + 0.1 * outward - 0.12 * chord * sin(uTime * 31.0 + position.x * 5.0));
  } else {
    float behind = max(0.0, 0.25 - position.z);
    transformed.x += sin(aMood.x + position.z * 3.0) * 0.3 * behind * behind * aMood.z;
  }`

/** newFlyer is a blue-backed, silver-bellied fish with two huge wings, two small ones, and a long lower tail lobe. */
export function newFlyer(): BufferGeometry {
  const slices: Slice[] = [
    [-0.95, 0.035, 0.04, 0.03], [-0.6, 0.09, 0.1, 0.075], [-0.1, 0.15, 0.17, 0.125], [0.4, 0.165, 0.18, 0.145],
    [0.75, 0.13, 0.13, 0.115], [1, 0.012, 0.018, 0.014],
  ]
  const color = new Color()
  const parts = [
    loft(slices, [-0.95, -0.7, -0.4, -0.1, 0.2, 0.5, 0.7, 0.88, 1], 12, (_, y) =>
      y > 0.07 ? '#0a3fae' : y > 0.01 ? '#28a4ea' : '#ffffff'),
    fork(-0.9, 0.24, 0.46, 0.4, 0.26, () => '#1c5fc0', 4),
    blade(3, 1, (u, v) => [0.1 + v * 0.17 * (1 - u) ** 0.7, -0.42 - u * 0.3 - v * 0.12], () => '#3a86d8'),
    ...eyes(0.075, 0.04, 0.78, 0.062, '#f4fbff'),
  ]
  const wing = (side: number, root: number, reach: number, width: number, fingers: number) => {
    const shape = sheet(fingers, 3, (u, v, out) => {
      // The front edge runs straight out. The back edge is rounded like a fan.
      const far = v * reach * (1 - 0.32 * u * v)
      out.set(side * (0.1 + far), 0.04, root - v * v * 0.12 * reach - u * (0.12 + width * Math.sin(0.5 + v * 1.9)))
    })
    const uv = shape.getAttribute('uv')
    const ray = Array.from({ length: uv.count }, (_, i) => Math.round(uv.getX(i) * fingers) % 2)
    let n = 0
    painted(shape, ({ x }) => {
      const out = (Math.abs(x) - 0.1) / reach
      color.set(ray[n++] ? '#1f9df2' : '#c9f6ff').lerp(new Color('#a98bff'), Math.max(0, out - 0.45) * 1.1)
      return color
    })
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1, root)
    return shape
  }
  for (const side of [-1, 1]) parts.push(wing(side, 0.42, 1.15, 0.36, 8), wing(side, -0.28, 0.42, 0.16, 4))
  return mergeGeometries(parts)
}

type Stage = 'swim' | 'rush' | 'glide' | 'taxi' | 'dive'
type Flyer = {
  at: Vector3; velocity: Vector3; look: Vector3
  /** Its place in the school, which never turns. */
  slot: Vector3
  stage: Stage
  /** Seconds until it follows the others out, or -1. Then how many more times it will taxi, and for how long. */
  wait: number; taxis: number; taxi: number
  wings: number; beat: number; phase: number; roll: number; drip: number
  size: number; shove: Vector3; ground: number
}
type School = {
  at: Vector3; home: Vector3; velocity: Vector3; yaw: number; aim: number
  /** The speed they leave the water at. */
  pace: number
  flying: boolean
  /** Seconds before they can fly again, and before they fly just because. */
  tired: number; restless: number
  members: Flyer[]
}

/** Seconds between one fish leaving the water and the next. */
const RIPPLE = 0.075
const CRUISE = 2.6
/** Wings carry most of the weight, so a gliding fish falls slowly. */
const [LIFTED, FALLING] = [1.7, 9]
const ASLEEP = 118
/** A tail tip in the water, held at this height, is what makes taxiing possible. */
const SKIM = 0.42

const [WAY, TO, NOSE, TURN] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion()]
const MOOD: [number, number, number, number] = [0, 0, 0, 0]

/**
 * Flying fish live in schools just under the surface. Dolphins hunt them, so when one rushes in they shoot out of
 * the water one after another and glide on spread fins. As a glide runs out, a fish may dip the long lower lobe of
 * its tail and beat it to take off again.
 */
export class FlyingFish implements Life {
  readonly schools: School[]
  #herd: Herd
  #frame = 0
  #sight = new Sight()

  constructor(scene: Scene, random: () => number, _solids: Solids) {
    this.schools = ([[4, 6, 18], [-36, 58, 14], [58, -34, 14]] as const).map(([nearX, nearZ, count]): School => {
      const [x, z] = place(nearX, nearZ, 7, 8)
      const at = new Vector3(x, -1.7, z)
      const yaw = random() * 6.283
      return {
        at, home: at.clone(), velocity: new Vector3(), yaw, aim: yaw, pace: 13, flying: false,
        tired: 0, restless: 25 + random() * 40,
        members: Array.from({ length: count }, (_, i): Flyer => {
          const [angle, away] = [i * 2.4, Math.sqrt((i + 0.5) / count) * 4.4]
          const slot = new Vector3(Math.cos(angle) * away, (random() - 0.5) * 1.1, Math.sin(angle) * away)
          return {
            at: at.clone().add(slot), velocity: new Vector3(), look: new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), slot,
            stage: 'swim', wait: -1, taxis: 0, taxi: 0, wings: 0, beat: 0.4, phase: random() * 6, roll: 0, drip: 0,
            size: 0.62 + random() * 0.16, shove: new Vector3(), ground: -20,
          }
        }),
      }
    })
    const total = this.schools.reduce((sum, { members }) => sum + members.length, 0)
    this.#herd = new Herd(scene, newFlyer(), living(MOTION, { roughness: 0.2 }), total, 120).as('flying-fish')
  }

  update(around: Around) {
    this.#frame++
    this.#sight.look(around.camera)
    this.#herd.begin(around.camera)
    this.schools.forEach((school, n) => {
      // A flight is always finished, or fish would hang in the air until someone came back.
      if (!school.flying && school.at.distanceTo(around.dolphin) > ASLEEP) return
      this.#lead(school, n, around)
      school.members.forEach((fish, i) => {
        this.#move(school, fish, i, around)
        this.#draw(fish, around)
      })
    })
    this.#herd.end()
  }

  #lead(school: School, n: number, { dolphin, velocity, dt }: Around) {
    const { at, home, members } = school
    school.tired -= dt
    school.restless -= dt
    if (!school.flying) {
      TO.subVectors(at, dolphin)
      const distance = TO.length()
      const speed = velocity.length()
      const closing = TO.dot(velocity) / Math.max(distance, 0.1)
      // Only a fast approach looks like a hunt.
      if (school.tired < 0 && distance < 15 && speed > 6 && (closing > 5 || distance < 7)) {
        this.#launch(school, dolphin, velocity)
      } else if (school.restless < 0) this.#launch(school)
    }

    if ((this.#frame + n * 5) % 15 === 0) {
      if (school.flying) school.aim = openWater(at.x, at.z, school.aim, 30, 3.5)
      else {
        const far = Math.hypot(at.x - home.x, at.z - home.z)
        const aim = far > 26 ? Math.atan2(home.x - at.x, home.z - at.z) : school.aim + (Math.random() - 0.5) * 0.5
        school.aim = openWater(at.x, at.z, aim, 18, 5)
      }
    }
    school.yaw = turnTo(school.yaw, school.aim, (school.flying ? 1.1 : 0.5) * dt)

    if (school.flying) {
      TO.set(0, 0, 0)
      for (const fish of members) TO.add(fish.at)
      at.lerp(TO.divideScalar(members.length).setY(-1.7), ease(8, dt))
      if (members.every(({ stage, wait }) => stage === 'swim' && wait < 0)) {
        school.flying = false
        school.tired = 7 + Math.random() * 4
        school.restless = 35 + Math.random() * 45
        // The place they came down is home for now, unless it is too far out.
        if (Math.hypot(at.x, at.z) < 70) home.copy(at)
      }
    }
    TO.set(Math.sin(school.yaw), 0, Math.cos(school.yaw)).multiplyScalar(CRUISE)
    school.velocity.lerp(TO, ease(1.5, dt))
    if (!school.flying) at.addScaledVector(school.velocity, dt)
  }

  /** launch sends the whole school out of the water, the fish nearest the dolphin first. */
  #launch(school: School, dolphin?: Vector3, rush?: Vector3) {
    const { at, members } = school
    // Left to themselves they fly back toward the middle of the reef, where someone may see them.
    let yaw = Math.hypot(at.x, at.z) > 45 ? Math.atan2(-at.x, -at.z) : school.yaw
    school.pace = 12.5
    if (dolphin && rush) {
      // They flee ahead of the hunter and a little to one side, so a leaping dolphin flies along with them.
      const speed = Math.max(0.1, Math.hypot(rush.x, rush.z))
      WAY.subVectors(at, dolphin).setY(0).normalize().multiplyScalar(0.55)
      WAY.x += rush.x / speed
      WAY.z += rush.z / speed
      yaw = Math.atan2(WAY.x, WAY.z)
      school.pace = Math.min(15.5, Math.max(12.5, speed))
    }
    // They are off before they have finished turning, so only the aim changes at once.
    school.aim = openWater(at.x, at.z, yaw, 78, 3.5)
    school.yaw = turnTo(school.yaw, school.aim, 3.2)
    school.flying = true
    const start = dolphin ?? WAY.set(at.x - Math.sin(yaw) * 9, 0, at.z - Math.cos(yaw) * 9)
    const order = [...members].sort((one, other) => one.at.distanceToSquared(start) - other.at.distanceToSquared(start))
    order.forEach((fish, rank) => {
      fish.wait = rank * RIPPLE + Math.random() * 0.08
      fish.taxis = Math.random() < 0.3 ? 2 : Math.random() < 0.75 ? 1 : 0
    })
  }

  #move(school: School, fish: Flyer, i: number, around: Around) {
    const { at, velocity, slot } = fish
    const { dt } = around
    const [sin, cos] = [Math.sin(school.yaw), Math.cos(school.yaw)]
    if (fish.wait >= 0 && (fish.wait -= dt) < 0) {
      fish.wait = -1
      fish.stage = 'rush'
    }
    const pace = school.pace * (0.95 + (i * 7 % 10) / 90)
    // In the air the school spreads out sideways, to make room for the wings.
    const off = (at.x - school.at.x) * cos - (at.z - school.at.z) * sin
    const spot = (slot.x * cos - slot.z * sin) * 1.9
    const sideways = Math.min(2.2, Math.max(-2.2, (spot - off) * 0.5))
    const steer = (speed: number, rate: number) => {
      velocity.x += (sin * speed + cos * sideways - velocity.x) * ease(rate, dt)
      velocity.z += (cos * speed - sin * sideways - velocity.z) * ease(rate, dt)
    }
    const speed = Math.hypot(velocity.x, velocity.z)
    let [wings, beat] = [0, 0.35]

    if (fish.stage === 'swim') {
      TO.copy(school.at).add(slot).sub(at).multiplyScalar(0.8).clampLength(0, 3.5).add(school.velocity)
      TO.y += Math.sin(around.time * 0.8 + i) * 0.12
      velocity.lerp(TO, ease(2.2, dt))
      velocity.y += Math.max(0, fish.ground + 1.2 - at.y) * 6 * dt
      beat = 0.3 + speed * 0.05
    } else if (fish.stage === 'rush') {
      // Fins folded, tail flat out, up and through.
      steer(pace, 5)
      velocity.y += (3.4 - velocity.y) * ease(6, dt)
      beat = 1
      if (at.y > 0.15) {
        fish.stage = 'glide'
        around.splash(at.x, at.z, 0.09)
      }
    } else if (fish.stage === 'glide') {
      steer(Math.max(10.5, speed - 1.1 * dt), 1.6)
      velocity.y = Math.max(-1.25, velocity.y - LIFTED * dt)
      wings = 1
      beat = 0.05
      if (velocity.y < 0 && at.y < SKIM + 0.1) {
        fish.stage = fish.taxis > 0 ? 'taxi' : 'dive'
        fish.taxi = 0.6 + Math.random() * 0.35
        fish.drip = 0
      }
    } else if (fish.stage === 'taxi') {
      steer(pace + 0.5, 2.2)
      velocity.y += ((SKIM - at.y) * 6 - velocity.y) * ease(12, dt)
      wings = 1
      beat = 1.5
      fish.drip -= dt
      if (fish.drip < 0) {
        fish.drip = 0.22
        around.splash(at.x - sin * 0.8, at.z - cos * 0.8, 0.04)
      }
      fish.taxi -= dt
      if (fish.taxi < 0) {
        fish.taxis--
        fish.stage = 'glide'
        velocity.y = 2 + Math.random() * 0.6
      }
    } else {
      velocity.y -= FALLING * 0.5 * dt
      if (at.y < 0) velocity.y = Math.max(velocity.y, -2.6)
      const under = at.y + velocity.y * dt
      if (at.y >= 0 && under < 0) around.splash(at.x, at.z, 0.08)
      if (at.y < -0.7) fish.stage = 'swim'
    }

    const lane = laneAt(at.x, at.y, at.z, around, WAY)
    if (lane) {
      velocity.x += WAY.x * lane * 34 * dt
      velocity.z += WAY.z * lane * 34 * dt
    }
    if ((i + this.#frame) % 8 === 0) this.#feel(fish, around)
    velocity.addScaledVector(fish.shove, dt).clampLength(0, 17)
    at.addScaledVector(velocity, dt)
    // Only a fish that means to leave the water does.
    if (fish.stage === 'swim') at.y = Math.min(at.y, -0.65)

    fish.wings += (wings - fish.wings) * ease(wings ? 11 : 8, dt)
    fish.beat += (beat - fish.beat) * ease(9, dt)
    fish.phase = (fish.phase + (5 + fish.beat * 42) * dt) % (Math.PI * 2)
  }

  /** feel looks a moment ahead for land and for anything solid, and sets the push that keeps a fish off it. */
  #feel(fish: Flyer, { dolphin, solids }: Around) {
    const { at, velocity, shove } = fish
    shove.set(0, 0, 0)
    fish.ground = floorAt(at.x, at.z)
    const [x, z] = [at.x + velocity.x * 0.9, at.z + velocity.z * 0.9]
    const ground = floorAt(x, z)
    if (ground > -3.5) {
      // Turn to where the bottom falls away.
      shove.set(ground - floorAt(x + 1, z), 0, ground - floorAt(x, z + 1))
      shove.normalize().multiplyScalar(Math.min(32, (ground + 3.5) * 9))
    }
    if (at.distanceToSquared(dolphin) > 60 ** 2) return
    const hit = solids.push(WAY.copy(at).addScaledVector(velocity, 0.3), 0.8)
    if (hit) shove.set(hit.x, 0, hit.z).multiplyScalar(40)
  }

  #draw(fish: Flyer, { camera, dt }: Around) {
    const { velocity, look, stage } = fish
    const [x, z] = [look.x, look.z]
    NOSE.copy(velocity)
    if (NOSE.lengthSq() > 0.01) NOSE.normalize()
    // A gliding fish holds its nose up, and more so with its tail in the water.
    NOSE.y += stage === 'taxi' ? 0.3 : stage === 'glide' ? 0.08 : 0
    look.lerp(NOSE, ease(stage === 'swim' ? 4 : 9, dt)).normalize()
    const spin = (z * look.x - x * look.z) / Math.max(dt, 1e-4)
    fish.roll += (Math.min(0.7, Math.max(-0.7, -spin * 0.6)) - fish.roll) * ease(4, dt)
    MOOD[0] = fish.phase
    MOOD[1] = fish.wings
    MOOD[2] = fish.beat
    // Water hides them much sooner than air does.
    if (camera.position.y < 0 && camera.position.distanceToSquared(fish.at) > 75 ** 2) return
    if (this.#sight.sees(fish.at, 1.2)) this.#herd.draw(fish.at, facing(look, fish.roll, TURN), fish.size, MOOD)
  }
}

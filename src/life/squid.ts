import { Color, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Scene } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'
import { floorAt } from '@/ground'
import { placed } from '@/layout'
import { facing, Herd, living, type Around } from '@/life/kit'
import { ease, laneAt, turnTo, type Sight } from '@/life/lane'
import { eyes, loft, mark, type Slice } from '@/life/loft'

/**
 * The mood is: fin phase, squeeze of a jet, colour wave phase, and alarm. uv.x is 1 on the fins and 2 on the arms;
 * uv.y is how far out from the body, or along the arm.
 */
const MOTION = `
  if (uv.x > 1.5) {
    float swing = sin(uTime * 1.3 + position.z * 3.0 + position.x * 9.0) * 0.09;
    transformed.xy *= 1.0 - 0.55 * aMood.y * uv.y;
    transformed.y += (swing - 0.1) * uv.y * uv.y * (1.0 - aMood.y);
    transformed.z += aMood.y * uv.y * 0.12;
  } else if (uv.x > 0.5) {
    // A ripple runs along each fin. In a jet the fins wrap flat against the body.
    transformed.y += sin(aMood.x + position.z * 7.0) * 0.13 * uv.y * (1.0 - aMood.y);
    transformed.x *= 1.0 - 0.45 * aMood.y * uv.y;
    transformed.y -= 0.16 * aMood.y * uv.y;
  } else {
    float mantle = 1.0 - smoothstep(-0.1, 0.35, position.z);
    transformed.xy *= 1.0 - 0.2 * aMood.y * mantle;
  }
  // Skin cells open and close in bands that travel along the body.
  float band = smoothstep(0.1, 0.9, sin(position.z * 5.5 - aMood.z));
  vec3 calm = mix(vec3(1.0), vec3(0.95, 0.5, 0.62), band * 0.75);
  vec3 scared = mix(vec3(1.3, 1.35, 1.4), vec3(0.55, 0.12, 0.3), band);
  vColor.rgb *= mix(calm, scared, aMood.w);`

/** newSquid faces +z with its arms. The pointed end of the body, which leads in a jet, is at -z. */
function newSquid(): BufferGeometry {
  const slices: Slice[] = [
    [-1, 0.015, 0.015, 0.015], [-0.8, 0.1, 0.1, 0.12], [-0.4, 0.18, 0.18, 0.21], [0, 0.21, 0.21, 0.24],
    [0.26, 0.2, 0.2, 0.22], [0.34, 0.135, 0.135, 0.16], [0.52, 0.15, 0.14, 0.18], [0.68, 0.09, 0.09, 0.1],
  ]
  const [pearl, blush, color] = ['#fff1e6', '#ff9fb4', new Color()]
  const parts = [loft(slices, [-1, -0.9, -0.7, -0.5, -0.3, -0.1, 0.1, 0.26, 0.34, 0.43, 0.52, 0.68], 14, (z, y) =>
    y > 0.09 ? blush : z > 0.3 ? '#ffd3cf' : y > -0.02 ? '#ffd9d2' : pearl)]
  for (const side of [-1, 1]) {
    // Reef squid have fins almost all the way along.
    const fin = sheet(10, 2, (u, v, out: Vector3) => {
      const z = 0.2 - u * 1.14
      const reach = 0.3 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.05)) ** 0.7
      out.set(side * (0.2 * Math.sqrt(Math.max(0, 1 - u ** 2.4)) + v * reach), 0.03, z)
    })
    const uv = fin.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1, uv.getY(i))
    parts.push(painted(fin, ({ x }) => color.set(Math.abs(x) > 0.36 ? '#d8f6ff' : '#ffc2cd')))
  }
  // Eight arms, and two longer tentacles with paddles at the tips.
  for (let n = 0; n < 10; n++) {
    const long = n > 7
    const angle = long ? (n === 8 ? 0.15 : Math.PI - 0.15) : (n + 0.5) / 8 * Math.PI * 2
    const [cos, sin, length] = [Math.cos(angle), Math.sin(angle), long ? 0.85 : 0.5 + 0.06 * (n % 3)]
    const arm = sheet(1, 5, (u, v, out: Vector3) => {
      const spread = 0.07 + 0.09 * Math.sin(v * 2.4)
      const thick = long ? (v > 0.75 ? 0.055 : 0.018) : 0.05 * (1 - v * 0.85)
      const across = (u - 0.5) * 2 * thick
      out.set(cos * spread - sin * across, sin * spread * 0.8 + cos * across, 0.6 + v * length)
    })
    const uv = arm.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 2, uv.getY(i))
    parts.push(painted(arm, ({ z }) => color.set(z > 1.2 ? '#ff7f9c' : z > 0.85 ? '#ffb0b8' : '#ffd0cb')))
  }
  parts.push(...eyes(0.15, 0.01, 0.5, 0.085, '#6ff0ff'))
  // The siphon under the neck, which aims the jet.
  const siphon = new SphereGeometry(1, 6, 4).scale(0.05, 0.045, 0.13).translate(0, -0.17, 0.38)
  parts.push(mark(painted(siphon, () => color.set(blush)), 0))
  return mergeGeometries(parts)
}

type Squid = {
  at: Vector3; velocity: Vector3; yaw: number; fins: number; squeeze: number; size: number; lag: number; shove: Vector3
}
type Squad = {
  at: Vector3; yaw: number; home: Vector3; goal: Vector3; velocity: Vector3
  /** Seconds left of hanging still, of fleeing, and until the next jet of water. */
  rest: number; flight: number; jet: number
  /** From 0 to 1. "tint" is where the bands of colour have got to. */
  alarm: number; tint: number
  members: Squid[]
}

const [SIDE, WAY, TO, NOSE] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
const TURN = new Quaternion()
const MOOD: [number, number, number, number] = [0, 0, 0, 0]
const SPACING = 1.35

/**
 * Caribbean reef squid hang in the water in a line, all facing the same way, and flash bands of colour at one
 * another. They keep their eyes on whatever comes near. If it comes too fast they all jet off backward, tail first,
 * in a few hard pulses, pale with fright.
 */
export class Squids {
  squads: Squad[]
  #herd: Herd

  constructor(scene: Scene, random: () => number, homes: readonly (readonly [number, number, number, number])[]) {
    this.squads = homes.map(([x, y, z, count]): Squad => {
      const at = new Vector3(...placed([x, y, z]))
      const yaw = random() * 6.283
      return {
        at, yaw, home: at.clone(), goal: at.clone(), velocity: new Vector3(),
        rest: 8 + random() * 12, flight: 0, jet: 0, alarm: 0, tint: random() * 6,
        members: Array.from({ length: count }, (_, i): Squid => ({
          at: at.clone().addScaledVector(SIDE.set(Math.cos(yaw), 0, -Math.sin(yaw)), (i - (count - 1) / 2) * SPACING),
          velocity: new Vector3(), yaw, fins: random() * 6, squeeze: 0, size: 0.62 + random() * 0.14,
          lag: Math.abs(i - (count - 1) / 2) * 0.05, shove: new Vector3(),
        })),
      }
    })
    const total = homes.reduce((sum, [, , , count]) => sum + count, 0)
    this.#herd = new Herd(scene, newSquid(), living(MOTION, { roughness: 0.18 }), total, 90).as('squid')
  }

  update(around: Around, sight: Sight) {
    this.#herd.begin(around.camera)
    for (const squad of this.squads) {
      if (squad.at.distanceTo(around.dolphin) > 112) continue
      this.#lead(squad, around)
      squad.members.forEach((squid, i) => {
        this.#swim(squad, squid, i, around)
        if (sight.sees(squid.at, 1.5)) this.#draw(squad, squid, i, around.time)
      })
    }
    this.#herd.end()
  }

  #lead(squad: Squad, { dolphin, velocity, dt }: Around) {
    const { at, home, goal } = squad
    TO.subVectors(dolphin, at)
    const distance = TO.length()
    const closing = TO.dot(velocity) / -Math.max(distance, 0.1)
    if (squad.flight <= 0 && (distance < 6 || distance < 13 && closing > 6)) {
      squad.flight = 2.6 + Math.random()
      squad.jet = 0.15
    }
    const fleeing = squad.flight > 0
    squad.alarm += (Number(fleeing) - squad.alarm) * ease(fleeing ? 9 : 0.6, dt)
    squad.tint = (squad.tint + (1.6 + squad.alarm * 9) * dt) % (Math.PI * 2)

    if (fleeing || distance < 22) {
      // Face the visitor. When far from home, lean so that backing away leads home again.
      WAY.copy(TO).divideScalar(Math.max(distance, 0.1))
      const astray = Math.min(1.2, at.distanceTo(home) / 22)
      if (fleeing) WAY.addScaledVector(TO.subVectors(at, home).normalize(), astray)
      squad.yaw = turnTo(squad.yaw, Math.atan2(WAY.x, WAY.z), (fleeing ? 3.4 : 0.9) * dt)
    }
    if (fleeing) {
      squad.flight -= dt
      squad.jet -= dt
      if (squad.jet <= 0 && squad.flight > 0.7) {
        squad.jet = 0.85
        // Everyone fires together, near enough.
        for (const squid of squad.members) squid.squeeze = -squid.lag
        const force = 8.5
        squad.velocity.x -= Math.sin(squad.yaw) * force
        squad.velocity.y += 0.9 * Math.sign(home.y - at.y)
        squad.velocity.z -= Math.cos(squad.yaw) * force
        squad.velocity.clampLength(0, 11)
      }
      if (squad.flight <= 0) {
        squad.rest = 6 + Math.random() * 6
        goal.copy(at)
      }
      squad.velocity.multiplyScalar(Math.exp(-1.3 * dt))
    } else {
      squad.rest -= dt
      if (squad.rest < 0) {
        const [angle, away] = [Math.random() * 6.283, Math.random() * 12]
        goal.set(home.x + Math.cos(angle) * away, home.y + Math.random() * 3 - 1.5, home.z + Math.sin(angle) * away)
        squad.rest = 16 + Math.random() * 14
      }
      // Fins alone push them along slowly, arms first or tail first, whichever is nearer.
      WAY.subVectors(goal, at)
      const left = WAY.length()
      WAY.clampLength(0, Math.min(1.1, left * 0.5))
      squad.velocity.lerp(WAY, ease(0.9, dt))
      if (left > 3 && distance > 22) {
        const ahead = Math.atan2(WAY.x, WAY.z)
        const backward = Math.cos(ahead - squad.yaw) < 0
        squad.yaw = turnTo(squad.yaw, backward ? ahead + Math.PI : ahead, 0.35 * dt)
      }
    }
    at.addScaledVector(squad.velocity, dt)
    at.y = Math.min(-2.5, Math.max(at.y, floorAt(at.x, at.z) + 2.6))
  }

  #swim(squad: Squad, squid: Squid, i: number, around: Around) {
    const { dt, time, solids } = around
    const { at, velocity, shove } = squid
    const place = i - (squad.members.length - 1) / 2
    // A gently bowed line, side by side.
    SIDE.set(Math.cos(squad.yaw), 0, -Math.sin(squad.yaw))
    NOSE.set(Math.sin(squad.yaw), 0, Math.cos(squad.yaw))
    TO.copy(squad.at).addScaledVector(SIDE, place * SPACING).addScaledVector(NOSE, -0.07 * place * place)
    TO.y += Math.sin(time * 0.6 + i * 1.1) * 0.22
    WAY.subVectors(TO, at).multiplyScalar(1.6).clampLength(0, 3.5).add(squad.velocity)
    velocity.lerp(WAY, ease(4, dt))
    const lane = laneAt(at.x, at.y, at.z, around, WAY)
    if (lane) velocity.addScaledVector(WAY, lane * 45 * dt)
    if ((i + Math.floor(time * 60)) % 6 === 0) {
      const hit = solids.push(WAY.copy(at), 0.8)
      shove.set(0, 0, 0)
      if (hit) shove.set(hit.x, hit.y, hit.z).multiplyScalar(26)
    }
    velocity.addScaledVector(shove, dt).clampLength(0, 13)
    at.addScaledVector(velocity, dt)
    at.y = Math.min(-1.2, Math.max(at.y, floorAt(at.x, at.z) + 0.8))
    squid.yaw = turnTo(squid.yaw, squad.yaw + Math.sin(time * 0.4 + i * 2) * 0.09, 4 * dt)
    squid.squeeze = Math.min(1, squid.squeeze + dt * 1.25)
    squid.fins = (squid.fins + (5 + velocity.length() * 1.5) * dt) % (Math.PI * 2)
  }

  #draw(squad: Squad, squid: Squid, i: number, time: number) {
    // A squeeze counts up from its start. It closes in a tenth of a second and refills over the rest.
    const s = squid.squeeze
    const refill = Math.max(0, s - 0.14) / 0.86
    const tight = s < 0.14 ? Math.sin(Math.max(0, s) / 0.14 * Math.PI / 2) : Math.cos(refill * Math.PI / 2) ** 2
    // Arms and fins stay folded all through the flight.
    const folded = Math.min(1, tight * 0.75 + squad.alarm * 0.35)
    NOSE.set(Math.sin(squid.yaw), Math.sin(time * 0.5 + i) * 0.06 - squid.velocity.y * 0.08, Math.cos(squid.yaw))
    MOOD[0] = squid.fins
    MOOD[1] = folded
    MOOD[2] = squad.tint
    MOOD[3] = squad.alarm
    this.#herd.draw(squid.at, facing(NOSE, Math.sin(time * 0.7 + i * 1.7) * 0.06, TURN), squid.size, MOOD)
  }
}

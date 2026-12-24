import { Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { floorAt } from '@/ground'
import { placed } from '@/layout'
import { newCompassJelly, newLionsMane, newMoonJelly } from '@/life/jellyshapes'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { ease, Sight } from '@/life/lane'
import type { Solids } from '@/solids'

/** Habits is what makes one kind of jelly differ from another. */
type Habits = {
  /** Pulses a second when holding its depth, and how much that changes to rise or sink. */
  rate: number; effort: number
  /** The speed one contraction adds, and how fast an idle jelly falls. */
  thrust: number; sink: number
  /** How far it leans over to travel, and how far from home it goes. */
  lean: number; roam: number
  /** How far its arms hang down, for a bell of radius 1. */
  hang: number
  /** Whether it stops to sink with its tentacles spread, which is how a lion's mane fishes. */
  fishes?: boolean
}

/** Moon jellies live in blooms of dozens. They drift with the current and pulse to stay up. */
const MOON: Habits = { rate: 0.4, effort: 0.2, thrust: 1.15, sink: 0.42, lean: 0.35, roam: 8, hang: 1.1 }
/** Compass jellies live alone and swim without stopping, leaning over, with everything trailing behind. */
const COMPASS: Habits = { rate: 0.42, effort: 0.14, thrust: 2, sink: 0.55, lean: 0.75, roam: 13, hang: 3.3 }
/** Lion's manes are loners too. They swim up, then sink with the mane spread like a net. */
const LION: Habits = { rate: 0.5, effort: 0.1, thrust: 2, sink: 0.5, lean: 0.4, roam: 11, hang: 3.2, fishes: true }

type Jelly = {
  habits: Habits
  at: Vector3; velocity: Vector3
  /** Which way its crown points, and the same a moment ago, which is how the arms still hang. */
  axis: Vector3; trail: Vector3
  home: Vector3; depth: number
  /** Phase counts pulses. "squeeze" is how far the bell is closed, from 0 to 1. */
  phase: number; squeeze: number; rate: number
  /** How shaken it is by something rushing past. */
  jolt: number
  fishing: boolean; flare: number
  size: number; spin: number; floor: number; shove: Vector3
}

/** A bell snaps shut in this share of a pulse, and opens slowly over the rest. */
const SNAP = 0.27
/** How far a moving dolphin's wake reaches. */
const WAKE = 6.5
const ASLEEP = 112

/** pulseAt is how closed the bell is at a point in the pulse. */
export function pulseAt(phase: number): number {
  const at = phase - Math.floor(phase)
  const share = at < SNAP ? at / SNAP : 1 - (at - SNAP) / (1 - SNAP)
  return at < SNAP ? share * share * (3 - 2 * share) : share ** 1.6 * (1 + 0.6 * (1 - share))
}

/**
 * The bell's shape and the push it gives both come from the same squeeze. The mood is: phase, squeeze (below 0 the
 * bell is spread wide), and which way the arms trail. uv.x says which part: see dyed.
 */
const motion = (tall: number, reach: number) => `
  float hang = max(0.0, -position.y);
  float low = 1.0 - clamp(position.y / ${tall.toFixed(2)}, 0.0, 1.0);
  // Lower down, the arms feel each pulse later and more weakly.
  float close = aMood.y * exp(-hang * 0.8);
  float ripple = sin(aMood.x - hang * 2.6) * min(hang, 1.0) * 0.07;
  transformed.xz *= 1.0 - 0.34 * close * (0.2 + 0.8 * low) + ripple;
  transformed.y += position.y * 0.32 * aMood.y - 0.13 * aMood.y * low * step(0.5, uv.x);
  float loose = hang * hang / (hang + 0.6);
  transformed.xz += aMood.zw * loose;
  float eddy = uTime * 0.8 + instanceMatrix[3].x * 0.7 + hang * 1.5;
  vec2 swirl = vec2(sin(eddy + position.x * 2.0), cos(eddy * 0.9 + position.z * 2.0));
  transformed.xz += swirl * loose * ${(0.16 / reach).toFixed(3)};
  transformed.y += min(0.0, aMood.y) * -0.12 * hang;
  // Like a glass bead, the bell is clear in the middle and bright round the rim. It fades out against the lens.
  vec3 seen = (modelViewMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  float toward = -dot(normalize(transformedNormal), normalize(seen));
  float rim = 1.0 - abs(toward);
  float skin = min(uv.x, 1.0);
  vColor.a *= mix(1.0, 0.65 + 1.1 * rim * rim, skin) * smoothstep(1.2, 3.4, length(seen));
  float nearWall = smoothstep(-0.06, 0.06, toward);
  vColor.a *= uv.x > 2.5 ? nearWall : (uv.x > 1.5 ? 1.0 - nearWall : 1.0);
  vColor.rgb *= 1.0 + 0.35 * rim * skin + 0.25 * max(0.0, aMood.y);`

/** The current is slow, and nearly the same for jellies close together, so a bloom drifts as one. */
function current(at: Vector3, time: number, out: Vector3) {
  return out.set(
    Math.sin(at.z * 0.045 + time * 0.06) * 0.26, Math.sin(at.x * 0.07 + time * 0.11) * 0.06,
    Math.cos(at.x * 0.05 - time * 0.05) * 0.26,
  )
}

const UP = new Vector3(0, 1, 0)
const [WAY, AWAY, DRIFT, TURN, SPIN] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion(), new Quaternion()]
const MOOD: [number, number, number, number] = [0, 0, 0, 0]

/** Jellies are blooms of moon jellies and, further apart, a few large solitary ones. */
export class Jellies implements Life {
  readonly kinds: { herd: Herd; jellies: Jelly[] }[]
  #frame = 0
  #sight = new Sight()

  constructor(scene: Scene, random: () => number, _solids: Solids) {
    const jelly = (habits: Habits, x: number, y: number, z: number, size: number): Jelly => {
      const at = new Vector3(x, y, z)
      const floor = floorAt(x, z)
      const phase = random() * 50
      at.y = Math.max(at.y, floor + habits.hang * size + 0.6)
      return {
        habits, at, velocity: new Vector3(),
        axis: new Vector3(random() - 0.5, 2, random() - 0.5).normalize(), trail: UP.clone(),
        home: at.clone(), depth: at.y, phase, squeeze: pulseAt(phase), rate: habits.rate, jolt: 0,
        fishing: random() < 0.5, flare: 0, size, spin: random() * 6.283, floor, shove: new Vector3(),
      }
    }
    const bloom = (...spot: [number, number, number]) => (count: number) => Array.from({ length: count }, () => {
      const [x, y, z] = placed(spot)
      const [angle, away] = [random() * 6.283, Math.sqrt(random()) * 9]
      const [height, size] = [y + (random() - 0.5) * 9, 0.7 + random() * 0.6]
      const one = jelly(MOON, x + Math.cos(angle) * away, height, z + Math.sin(angle) * away, size)
      // The whole bloom shares one home, so it stays together.
      one.home.set(x, y, z)
      return one
    })
    const alone = (habits: Habits, places: readonly (readonly [number, number, number, number])[]) =>
      places.map((spot) => placed(spot)).map(([x, y, z, size]) => jelly(habits, x, y, z, size))
    const kind = (name: string, shape: BufferGeometry, tall: number, reach: number, jellies: Jelly[]) => {
      const material = living(motion(tall, reach), {
        transparent: true, depthWrite: false, roughness: 0.12, envMapIntensity: 1.3,
        emissive: '#7a4dff', emissiveIntensity: 0.1,
      })
      material.forceSinglePass = true
      const herd = new Herd(scene, shape, material, jellies.length, reach > 2 ? 90 : 75).as(name)
      // After the surface (1), or the surface would hide them from below. Before the bubbles (4).
      herd.mesh.renderOrder = 2
      return { herd, jellies }
    }
    const moons = [...bloom(26, -8.5, 13)(28), ...bloom(-52, -11, -44)(14), ...bloom(84, -12, -46)(10)]
    const compasses = alone(COMPASS, [[-38, -8, -22, 1.35], [-40, -8, 14, 1.2], [60, -9, -22, 1.5], [-20, -8, 96, 1.4]])
    this.kinds = [
      kind('moon-jelly', newMoonJelly(), 0.53, 1.1, moons),
      kind('compass-jelly', newCompassJelly(), 0.71, 3.3, compasses),
      kind('lions-mane-jelly', newLionsMane(), 0.51, 3.2, alone(LION, [[-24, -9, 50, 1.7], [-74, -9, 44, 1.9], [30, -9, -64, 1.8]])),
    ]
  }

  update(around: Around) {
    this.#frame++
    this.#sight.look(around.camera)
    for (const { herd, jellies } of this.kinds) {
      herd.begin(around.camera)
      jellies.forEach((jelly, i) => {
        if (jelly.at.distanceToSquared(around.dolphin) > ASLEEP ** 2) return
        this.#live(jelly, i, around)
        // Big enough to take in the arms.
        if (this.#sight.sees(jelly.at, jelly.size * (jelly.habits.hang + 0.6))) this.#draw(herd, jelly)
      })
      herd.end()
    }
  }

  #live(jelly: Jelly, i: number, around: Around) {
    const { habits, at, velocity, axis, home, size } = jelly
    const { dt, time } = around
    const seed = jelly.spin * 7
    const staggered = (this.#frame + i) % 12 === 0

    // A jelly can only choose how often to pulse and which way to lean. Everything else happens to it.
    if (staggered) jelly.floor = floorAt(at.x, at.z)
    const lowest = jelly.floor + (habits.hang + 0.2) * size + 0.5
    const highest = -1.6 - size * 0.7
    const middle = habits.fishes ? 0 : Math.sin(time * 0.045 + seed) * 2.6
    const depth = Math.min(highest - 0.6, Math.max(lowest + 0.8, jelly.depth + middle))
    if (habits.fishes) {
      const [bottom, top] = [Math.max(lowest + 1, home.y - 3), Math.min(highest - 0.5, home.y + 3.5)]
      if (jelly.fishing ? at.y < bottom : at.y > top) jelly.fishing = !jelly.fishing
    }
    const need = Math.min(1, Math.max(-1, (depth - at.y) * 0.5))
    const effort = habits.effort * (habits.fishes ? 1 : need)
    const wanted = jelly.fishing && habits.fishes ? 0 : habits.rate + effort + jelly.jolt * 0.5
    jelly.rate += (wanted - jelly.rate) * ease(1.5, dt)
    jelly.flare += (Number(!!habits.fishes && jelly.fishing) - jelly.flare) * ease(0.8, dt)
    jelly.phase += jelly.rate * dt
    const before = jelly.squeeze
    jelly.squeeze = pulseAt(jelly.phase)
    // Only closing pushes water out. Opening again gives nothing.
    const closed = Math.max(0, jelly.squeeze - before)
    velocity.addScaledVector(axis, closed * habits.thrust * Math.sqrt(size) * (1 - jelly.flare))

    // Lean toward wherever it is wandering, and back home when it has gone too far.
    WAY.set(home.x - at.x, 0, home.z - at.z)
    const astray = WAY.length() / habits.roam
    const heading = seed + time * 0.05 + Math.sin(time * 0.11 + seed) * 1.2
    WAY.normalize().multiplyScalar(Math.max(0, astray - 0.6) * 1.6)
    WAY.x += Math.sin(heading) * 0.6
    WAY.z += Math.cos(heading) * 0.6
    WAY.clampLength(0, 1).multiplyScalar(habits.lean * (1 - 0.7 * jelly.flare)).setY(1).normalize()
    axis.lerp(WAY, ease(0.5, dt))

    this.#wake(jelly, around)
    if (staggered) {
      const hit = around.solids.push(AWAY.copy(at), Math.min(1.5, size))
      if (hit) jelly.shove.subVectors(AWAY, at).multiplyScalar(4).clampLength(0, 3)
      else jelly.shove.set(0, 0, 0)
    }
    axis.normalize()

    velocity.addScaledVector(jelly.shove, dt * 3)
    velocity.y -= habits.sink * (1 - 0.35 * jelly.flare) * dt
    velocity.multiplyScalar(Math.exp(-1.05 * dt)).clampLength(0, 6)
    current(at, time, DRIFT)
    at.addScaledVector(velocity, dt).addScaledVector(DRIFT, dt)
    if (at.y > highest) velocity.y -= (at.y - highest) * 5 * dt
    if (at.y < lowest) velocity.y += (lowest - at.y) * 5 * dt
    at.y = Math.min(at.y, -0.45 - size * 0.7)
    jelly.trail.lerp(axis, ease(0.9 / Math.sqrt(size), dt))
  }

  /** The dolphin's wake shoves a jelly aside, tips it over and sets it pulsing faster. It never minds for long. */
  #wake(jelly: Jelly, { dolphin, velocity: rush, dt }: Around) {
    jelly.jolt *= Math.exp(-0.5 * dt)
    const reach = WAKE + jelly.size
    const distance = AWAY.subVectors(jelly.at, dolphin).length()
    if (distance > reach) return
    const speed = Math.min(2, rush.length() / 9.5)
    const near = 1 - distance / reach
    AWAY.divideScalar(Math.max(distance, 0.1))
    // Straight ahead of the dolphin the water parts to the sides.
    const ahead = speed > 0.05 ? AWAY.dot(rush) / rush.length() : 0
    if (ahead > 0) AWAY.addScaledVector(rush, -0.7 * ahead / rush.length())
    const force = near * near * (4 + 26 * speed) * dt
    jelly.velocity.addScaledVector(AWAY, force).addScaledVector(rush, near * near * 0.35 * dt)
    jelly.axis.addScaledVector(AWAY, near * speed * 1.6 * dt)
    jelly.jolt = Math.min(1, Math.max(jelly.jolt, near * speed))
  }

  #draw(herd: Herd, jelly: Jelly) {
    const { axis, trail, velocity, flare } = jelly
    TURN.setFromUnitVectors(UP, axis).multiply(SPIN.setFromAxisAngle(UP, jelly.spin))
    // Arms still hang along the old axis, and drag behind the way it moves.
    WAY.subVectors(axis, trail).addScaledVector(velocity, -0.16).clampLength(0, 0.7)
    WAY.applyQuaternion(SPIN.copy(TURN).invert())
    MOOD[0] = jelly.phase % 1 * Math.PI * 2
    MOOD[1] = jelly.squeeze * (1 - flare) - 0.45 * flare
    MOOD[2] = WAY.x
    MOOD[3] = WAY.z
    herd.draw(jelly.at, TURN, jelly.size, MOOD)
  }
}

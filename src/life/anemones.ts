import { Color, LatheGeometry, Vector2, Vector3, type BufferGeometry, type Scene } from 'three'
import { sheet } from '@/coral'
import { place } from '@/layout'
import { ball, hull, join, paint } from '@/life/anatomy'
import { between, ease, settle, smooth, swing, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

const TENTACLES = 42

/** host is a carpet of long, soft tentacles on a wide foot. uv.y says how far along its tentacle a point is. */
function host(): BufferGeometry {
  const foot = new LatheGeometry(
    [[0.5, -0.1], [0.42, 0.12], [0.62, 0.3], [0.7, 0.36], [0, 0.32]].map(([r, y]) => new Vector2(r, y)), 16,
  )
  const parts = [paint(foot, ({ y }) => y > 0.3 ? '#ffe2b0' : '#e0507a')]
  for (let i = 0; i < TENTACLES; i++) {
    const r = Math.sqrt((i + 0.5) / TENTACLES)
    const [angle, long] = [i * 2.39996, 0.72 + (i * 7 % 10) * 0.028]
    const [outX, outZ] = [Math.cos(angle), Math.sin(angle)]
    // Each one swells to a round, bright tip.
    const thick = [0.062, 0.054, 0.048, 0.084, 0.014]
    const arm = sheet(4, 4, (u, v, out) => {
      const t = [0, 0.35, 0.68, 0.93, 1][Math.round(v * 4)]
      const away = r * 0.64 + long * t * (0.18 + r * 0.62)
      const up = 0.3 + long * (t * (1.05 - r * 0.3) - t * t * r * 0.42)
      const [side, round] = [
        Math.cos(u * 6.2832) * thick[Math.round(v * 4)], Math.sin(u * 6.2832) * thick[Math.round(v * 4)],
      ]
      out.set(outX * (away + round * 0.6) - outZ * side, up + round * 0.8, outZ * (away + round * 0.6) + outX * side)
    })
    let index = 0
    const tones = ['#ffffff', '#ffe06a', '#ffa04a', '#f0588a', '#c43a86']
    paint(arm, () => tones[Math.floor(index++ / 5)], i * 0.61803 % 1)
    // The rows of a sheet start at the far end.
    const marks = arm.getAttribute('uv')
    for (let n = 0; n < marks.count; n++) marks.setY(n, [1, 0.93, 0.68, 0.35, 0][Math.floor(n / 5)])
    parts.push(arm)
  }
  return join(parts)
}

// Mood: phase, and which way the water pushes the tentacles: x, z.
const FLOW = `
  float free = uv.y * uv.y;
  float wave = aMood.x + uv.x * 3.0 + position.x * 1.7 + position.z * 1.1;
  transformed.x += free * (sin(wave) * 0.15 + aMood.y);
  transformed.z += free * (cos(wave * 0.83) * 0.13 + aMood.z);
  transformed.y -= free * (abs(aMood.y) + abs(aMood.z)) * 0.35;
`

const BANDS = [[-0.62, -0.5], [-0.1, 0.13], [0.42, 0.58]] as const
const near = (z: number, slack: number) => BANDS.some(([from, to]) => z > from - slack && z < to + slack)

/** clownfish is small and stout: orange with three white bands edged in black, and rounded fins. */
function clownfish(): BufferGeometry {
  const edges = BANDS.flatMap(([from, to]) => [from - 0.04, from, to, to + 0.04])
  const cuts = [-0.8, ...edges.flatMap((z) => [z - 0.005, z + 0.005]), 0.75, 0.9, 1].sort((one, other) => one - other)
  const body = hull([
    [-0.8, 0.12, 0.12, 0.05], [-0.5, 0.24, 0.23, 0.12], [-0.1, 0.42, 0.4, 0.2], [0.25, 0.43, 0.41, 0.23],
    [0.6, 0.33, 0.32, 0.2], [0.85, 0.18, 0.18, 0.13], [1, 0.03, 0.04, 0.03],
  ], 8, cuts)
  const parts = [
    paint(body, ({ y, z }) => near(z, 0) ? '#ffffff' : near(z, 0.04) ? '#0c0f1c' : y < -0.2 ? '#ff8a2a' : '#ff5a0a'),
  ]
  type Place = (u: number, v: number) => readonly [y: number, z: number]
  const flat = (across: number, at: Place) => sheet(across, 2, (u, v, out) => {
    const [y, z] = at(u, v < 0.9 ? v * 1.6 : 1)
    out.set(0, y, z)
  })
  const edged = (shape: BufferGeometry, across: number) => {
    let index = 0
    parts.push(paint(shape, () => index++ < across + 1 ? '#0c0f1c' : '#ff7a14'))
  }
  edged(flat(6, (u, v) => [(u - 0.5) * (0.22 + v * 0.42), -0.75 - v * (0.4 - (u - 0.5) ** 2 * 0.6)]), 6)
  edged(flat(7, (u, v) => {
    return [0.2 + 0.2 * Math.sin(Math.PI * (0.15 + u * 0.7)) + v * (0.12 + 0.07 * Math.cos(u * 11)), 0.4 - u - v * 0.12]
  }), 7)
  edged(flat(4, (u, v) => [-0.3 - v * 0.24 * Math.sin(Math.PI * (0.2 + u * 0.7)), -0.05 - u * 0.45 - v * 0.12]), 4)
  for (const side of [-1, 1]) {
    // The side fins row all the time, which gives clownfish their waddle.
    const paddle = sheet(3, 2, (u, v, out) => {
      out.set(side * (0.2 + v * 0.24), (u - 0.5) * (0.1 + v * 0.3) - 0.08, 0.28 - v * 0.22)
    })
    parts.push(paint(paddle, ({ x }) => Math.abs(x) > 0.4 ? '#0c0f1c' : '#ff8a2a', 1, ({ x }) => Math.abs(x) - 0.2))
    parts.push(paint(ball(side * 0.155, 0.1, 0.7, 0.075, 5), '#ffb300'))
    parts.push(paint(ball(side * 0.185, 0.1, 0.715, 0.055, 5), '#07090f'))
  }
  return join(parts)
}

// Mood: phase, effort.
const WADDLE = `
  float back = max(0.45 - position.z, 0.0);
  transformed.x += sin(aMood.x + position.z * 1.8) * (0.05 + 0.07 * aMood.y) * back * back + sin(aMood.x) * 0.03;
  transformed.y += uv.x * uv.y * sin(aMood.x * 1.5 + position.x * 2.0) * 0.7;
  transformed.z += uv.x * uv.y * cos(aMood.x * 1.5) * 0.4;
`

export type Clown = {
  at: Vector3; velocity: Vector3; yaw: number; pitch: number; size: number; phase: number; effort: number
  /** How bold it is: the big female most of all. */
  nerve: number
  goal: Vector3; until: number; mode: 'play' | 'charge' | 'hide'
}
export type Anemone = {
  at: Vector3; size: number; tint: Color; phase: number; pushX: number; pushZ: number; family: Clown[]
}

/** No clownfish goes further from its anemone than this. */
export const LEASH = 2.6
const [PLAY, DASH] = [1.1, 5.5]

/**
 * Anemones each keep a family of clownfish: a large female, her smaller mate, and a few young. The stings that protect
 * them only reach so far, so they never stray. They waggle about over the tentacles. When something big comes, the
 * female charges out at it, whatever its size, and dives back, while the others hide.
 */
export class Anemones implements Life {
  anemones: Anemone[] = []
  #hosts: Herd
  #clowns: Herd
  #view = new View()
  #way = new Vector3()
  #want = new Vector3()
  #still = facing(new Vector3(0, 0, 1))
  #turn = facing(new Vector3(0, 0, 1))

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const start = [[8, 2], [-9, -18], [-10, 36], [16, 24], [22, -8]]
    const tints = ['#ffffff', '#ffb0f0', '#c8b0ff', '#b8ffd0', '#ffd0a0']
    for (const [i, [x, z]] of [...start.map(([x, z]) => place(x, z)), ...wild(random, 7)].entries()) {
      const size = between(random, 1.25, 1.75)
      const at = settle(solids, x, z, 1.4)
      const count = 3 + Math.floor(random() * 3)
      this.anemones.push({
        at, size, tint: new Color(tints[i % tints.length]), phase: random() * 6, pushX: 0, pushZ: 0,
        family: Array.from({ length: count }, (_, n): Clown => ({
          at: new Vector3(at.x + n * 0.3 - 0.5, at.y + size * 1.1 + n * 0.12, at.z), velocity: new Vector3(),
          yaw: random() * 6, pitch: 0, size: [0.42, 0.33, 0.24, 0.21, 0.19][n], phase: random() * 6, effort: 0,
          nerve: [1, 0.55, 0, 0, 0][n], goal: new Vector3(at.x, at.y + size, at.z), until: 0, mode: 'play',
        })),
      })
    }
    this.#hosts = new Herd(scene, host(), living(FLOW, { roughness: 0.35 }), this.anemones.length, 62).as('anemone')
    this.#clowns = new Herd(scene, clownfish(), living(WADDLE, { roughness: 0.25 }), this.anemones.length * 5, 38).as('clownfish')
  }

  #decide(fish: Clown, { at, size }: Anemone, away: number, { dolphin, time }: Around) {
    const change = (mode: Clown['mode'], seconds: number) => {
      fish.mode = mode
      fish.until = time + seconds
    }
    const inside = () => {
      const [angle, r] = [Math.random() * 6.283, Math.random() * 0.45 * size]
      fish.goal.set(
        at.x + Math.cos(angle) * r, at.y + size * between(Math.random, 0.62, 0.85), at.z + Math.sin(angle) * r,
      )
    }
    if (fish.mode === 'charge') {
      if (time < fish.until && fish.at.distanceTo(fish.goal) > 0.25) return
      change('hide', between(Math.random, 1, 1.8))
      return inside()
    }
    if (away < 7 && time > fish.until) {
      // Out at the intruder and straight back, over and over. Only the grown ones dare.
      if (fish.mode === 'hide' && Math.random() < fish.nerve) {
        change('charge', 0.7)
        fish.goal.subVectors(dolphin, at).setLength(LEASH * (0.55 + 0.4 * fish.nerve))
        fish.goal.y = Math.max(fish.goal.y, size * 0.7)
        fish.goal.clampLength(0, LEASH).add(at)
        return
      }
      change('hide', between(Math.random, 0.5, 1.4))
      return inside()
    }
    if (time < fish.until) return
    change('play', between(Math.random, 0.8, 2.4))
    const [angle, r] = [Math.random() * 6.283, Math.sqrt(Math.random()) * size * 0.95]
    fish.goal.set(at.x + Math.cos(angle) * r, at.y + size * between(Math.random, 0.8, 1.35), at.z + Math.sin(angle) * r)
  }

  #swim(fish: Clown, dt: number) {
    const { at, velocity } = fish
    const top = fish.mode === 'play' ? PLAY : DASH
    this.#want.subVectors(fish.goal, at)
    const far = this.#want.length()
    this.#want.multiplyScalar(fish.mode === 'play' ? 1.5 : 5).clampLength(0, top)
    velocity.lerp(this.#want, ease(fish.mode === 'play' ? 3 : 9, dt))
    at.addScaledVector(velocity, dt)
    const speed = velocity.length()
    fish.effort += (Math.min(1, speed / 3) - fish.effort) * ease(6, dt)
    fish.phase += (6 + 16 * fish.effort) * dt
    // Turn only while really going somewhere. Close to the goal it hovers.
    if (far > 0.15 && speed > 0.15) {
      fish.yaw = swing(fish.yaw, Math.atan2(velocity.x, velocity.z), ease(7, dt), 9 * dt)
      const pitch = Math.max(-0.7, Math.min(0.7, Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z))))
      fish.pitch += (pitch - fish.pitch) * ease(5, dt)
    } else fish.pitch *= 1 - ease(3, dt)
  }

  update(around: Around) {
    const { camera, dolphin, velocity, dt } = around
    this.#view.aim(camera)
    this.#hosts.begin(camera)
    this.#clowns.begin(camera)
    for (const anemone of this.anemones) {
      const { at, size } = anemone
      const away = at.distanceTo(dolphin)
      if (away > 110) continue
      // The wake of a passing dolphin combs the tentacles over.
      const wake = smooth(8, 2, away) * Math.min(1, velocity.length() / 14) * 0.5
      const speed = velocity.length() || 1
      anemone.pushX += (velocity.x / speed * wake - anemone.pushX) * ease(2.2, dt)
      anemone.pushZ += (velocity.z / speed * wake - anemone.pushZ) * ease(2.2, dt)
      anemone.phase += dt * 1.25
      if (this.#view.shows(at, size * 1.6))
        this.#hosts.draw(at, this.#still, size, [anemone.phase, anemone.pushX, anemone.pushZ], anemone.tint)
      if (away > 55) continue
      for (const fish of anemone.family) {
        this.#decide(fish, anemone, away, around)
        this.#swim(fish, dt)
        const flat = Math.cos(fish.pitch)
        this.#way.set(Math.sin(fish.yaw) * flat, Math.sin(fish.pitch), Math.cos(fish.yaw) * flat)
        facing(this.#way, Math.sin(fish.phase * 0.5) * 0.12, this.#turn)
        if (this.#view.shows(fish.at, 0.6)) this.#clowns.draw(fish.at, this.#turn, fish.size, [fish.phase, fish.effort])
      }
    }
    this.#hosts.end()
    this.#clowns.end()
  }
}

import { Color, CylinderGeometry, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { sheet } from '@/coral'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { ball, hull, join, paint, steps } from '@/life/anatomy'
import { between, ease, settle, smooth, swing, View, wild } from '@/life/homes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** trumpetfish is a long, stiff stick of a fish, with a snout like the bell of a trumpet and its fins far back. */
function trumpetfish(): BufferGeometry {
  const body = hull([
    [-1, 0.045, 0.045, 0.03], [-0.85, 0.045, 0.045, 0.032], [-0.55, 0.085, 0.085, 0.06], [-0.1, 0.1, 0.1, 0.075],
    [0.35, 0.095, 0.09, 0.07], [0.52, 0.07, 0.065, 0.052], [0.65, 0.045, 0.045, 0.034], [0.9, 0.045, 0.04, 0.03],
    [1, 0.06, 0.07, 0.036],
  ], 9, steps(-1, 1, 22))
  let index = 0
  const parts = [paint(body, ({ z }) => {
    const column = index++ % 10
    // Pale lines run all along the body, and dark dots follow the belly.
    if (z > 0.93) return '#ffffff'
    if (column === 1 || column === 4) return '#fffbe6'
    return column === 0 || column === 9 ? '#f2c98a' : column === 5 ? '#b8741f' : '#f4b545'
  })]
  const fin = (shape: BufferGeometry, weight: (point: Vector3) => number, dark = '#ffffff') => {
    parts.push(
      paint(shape, (point) => weight(point) > 0.8 ? '#ffffff' : weight(point) > 0.45 ? dark : '#ffe9b0', 1, weight),
    )
  }
  for (const way of [-1, 1]) {
    // Clear fins above and below, close to the tail. These do the swimming.
    const wing = sheet(5, 2, (u, v, out) => {
      out.set(0, way * (0.06 + v * 0.2 * Math.sin(Math.PI * (0.2 + u * 0.55))), -0.5 - u * 0.3 - v * 0.1)
    })
    fin(wing, ({ y }) => smooth(0.06, 0.24, Math.abs(y)))
    const paddle = sheet(2, 1, (u, v, out) => out.set(way * (0.06 + v * 0.09), (u - 0.5) * 0.12, 0.36 - v * 0.08))
    fin(paddle, ({ x }) => smooth(0.05, 0.15, Math.abs(x)))
    // Little stiff spines stand along the back.
    parts.push(paint(ball(way * 0.052, 0.045, 0.53, 0.036, 6), '#fff0a0'))
    parts.push(paint(ball(way * 0.068, 0.047, 0.538, 0.024, 5), '#07090f'))
  }
  const tail = sheet(6, 2, (u, v, out) => {
    const side = u * 2 - 1
    out.set(0, side * (0.045 + v * 0.13), -0.98 - v * (0.24 - side * side * 0.1))
  })
  fin(tail, ({ z }) => smooth(-0.98, -1.2, z), '#3a2a1a')
  for (let i = 0; i < 7; i++) {
    const spine = new CylinderGeometry(0, 0.014, 0.07, 3, 1, true).rotateX(-0.5)
      .translate(0, 0.115 - Math.abs(i - 3) * 0.004, 0.24 - i * 0.1)
    parts.push(paint(spine, '#fff0c0'))
  }
  // A small barbel hangs from the chin.
  parts.push(paint(new CylinderGeometry(0.014, 0.004, 0.08, 3, 1, true).translate(0, -0.09, 0.93), '#c98a3a'))
  return join(parts)
}

// Mood: phase of the fins, how hard they work, phase of the slow bend.
const RIPPLE = `
  transformed.x += uv.x * uv.y * sin(aMood.x + position.z * 14.0) * (0.03 + 0.05 * aMood.y);
  float back = max(0.3 - position.z, 0.0);
  transformed.x += sin(aMood.z + position.z * 2.0) * 0.05 * back * back;
`

/** pufferfish is a boxy, big-eyed fish covered in flat spines. "uv.y" says how much each point swells. */
function pufferfish(): BufferGeometry {
  const body = hull([
    [-0.8, 0.07, 0.07, 0.05], [-0.6, 0.12, 0.12, 0.09], [-0.25, 0.27, 0.27, 0.25], [0.15, 0.34, 0.34, 0.33],
    [0.5, 0.29, 0.27, 0.3], [0.72, 0.17, 0.15, 0.19], [0.82, 0.06, 0.05, 0.07],
  ], 14, steps(-0.8, 0.82, 13))
  const swell = ({ z }: Vector3) => smooth(-0.62, -0.1, z) * (1 - smooth(0.25, 0.8, z) * 0.8)
  let index = 0
  const parts = [paint(body, ({ y, z }) => {
    const spot = index++ * 7 % 11 < 2 && z < 0.6
    return y > 0.02 ? spot ? '#7a4a1a' : '#ffc94a' : y > -0.1 ? '#ffe9a8' : '#ffffff'
  }, 0, swell)]
  const [out, turn, up] = [new Vector3(), new Quaternion(), new Vector3(0, 1, 0)]
  for (let i = 0; i < 54; i++) {
    const [height, angle] = [1 - (i + 0.5) / 27, i * 2.39996]
    const flat = Math.sqrt(1 - height * height)
    out.set(Math.cos(angle) * flat, height, Math.sin(angle) * flat)
    if (out.z > 0.72 || out.z < -0.85) continue
    // Spines lie back until the fish swells, which carries their tips outward further than their roots.
    const root = new Vector3(out.x * 0.31, out.y * 0.32, 0.1 + out.z * 0.55).multiplyScalar(0.94)
    const spike = new CylinderGeometry(0, 0.02, 0.11, 3, 1, true).translate(0, 0.055, 0)
    const lean = out.clone().add(new Vector3(0, 0, -1.1)).normalize()
    spike.applyQuaternion(turn.setFromUnitVectors(up, lean)).translate(root.x, root.y, root.z)
    let point = 0
    // The tip comes first in a cone.
    parts.push(paint(spike, '#fff3c4', 0, () => point++ < 4 ? 1.35 : 0.98))
  }
  for (const side of [-1, 1]) {
    const paddle = sheet(4, 1, (u, v, p) => {
      p.set(side * (0.27 + v * 0.2), (u - 0.5) * (0.16 + v * 0.16), 0.2 - v * 0.17)
    })
    parts.push(paint(paddle, '#fff0a0', 1, ({ x }) => 0.6 + smooth(0.27, 0.47, Math.abs(x))))
    parts.push(paint(ball(side * 0.22, 0.13, 0.55, 0.1, 9), '#ffffff', 0, () => 0.68))
    parts.push(paint(ball(side * 0.267, 0.135, 0.585, 0.066, 7), '#0a1a3a', 0, () => 0.68))
    parts.push(paint(ball(side * 0.31, 0.165, 0.615, 0.02, 4), '#ffffff', 0, () => 0.68))
  }
  const tail = sheet(4, 1, (u, v, p) => p.set(0, (u - 0.5) * (0.12 + v * 0.26), -0.78 - v * 0.24))
  const top = sheet(3, 1, (u, v, p) => p.set(0, 0.12 + v * 0.18, -0.42 - u * 0.2 - v * 0.08))
  parts.push(paint(tail, '#ffd76a', 2, ({ z }) => smooth(-0.78, -1, z)))
  parts.push(paint(top, '#ffd76a', 2, ({ y }) => smooth(0.12, 0.3, y)))
  // A small, round, slightly surprised mouth.
  parts.push(paint(ball(0, -0.01, 0.8, 0.062, 7).scale(1, 0.8, 1), '#ff9a7a', 0, () => 0.25))
  return join(parts)
}

// Mood: phase, how far blown up. Parts: 0 is body, 1 the side fins, 2 the tail and back fin.
const SWELL = `
  float back = max(-position.z - 0.3, 0.0);
  transformed.x += sin(aMood.x * 0.6 + position.z * 2.0) * 0.16 * back;
  if (uv.x > 1.5) {
    transformed.x += sin(aMood.x + position.y * 3.0) * 0.07 * uv.y;
  } else if (uv.x > 0.5) {
    float side = position.x < 0.0 ? -1.0 : 1.0;
    transformed.x += side * aMood.y * 0.4;
    transformed.z += sin(aMood.x * 1.7 + position.y * 5.0) * 0.12 * max(uv.y - 0.6, 0.0);
  } else {
    float along = position.z - 0.1;
    float far = sqrt(position.x * position.x + position.y * position.y + along * along + 0.0001);
    float grow = aMood.y * uv.y * max(0.68 - far * 0.25, 0.0) / far * 0.72;
    transformed.x += position.x * grow;
    transformed.y += position.y * grow;
    transformed.z += along * grow * 0.62;
  }
`

type Swimmer = {
  at: Vector3; velocity: Vector3; yaw: number; pitch: number; size: number; phase: number; goal: Vector3; until: number
}
export type Puffer = Swimmer & { home: Vector3; full: number; scared: number }
export type Trumpet = Swimmer & {
  tint: Color; bend: number; effort: number
  mode: 'hang' | 'slide' | 'shadow' | 'strike'
  /** Upright places among plants and corals, each with the fish head-down beside it. */
  posts: Vector3[]; post: number
  /** The puffer it hides behind, if one lives near. */
  cover: Puffer | undefined
  side: number
}

/** A dolphin nearer than this is too near for a trumpetfish, and for a puffer. */
const [SHY, CROWDED] = [6, 4.2]

/**
 * Lurkers are two loners. Trumpetfish hang head-down among tall plants, pretending to be one, and ride along behind a
 * bigger fish to get near their prey, which they take in one quick dart. Pufferfish potter about on tiny fins, and
 * when crowded they swallow water until they are a spiny ball, then slowly let it go.
 */
export class Lurkers implements Life {
  trumpets: Trumpet[] = []
  puffers: Puffer[] = []
  #trumpets: Herd
  #puffers: Herd
  #want = new Vector3()
  #view = new View()
  #way = new Vector3()
  #turn = facing(new Vector3(0, 0, 1))
  #turns = 0

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const newSwimmer = (at: Vector3, size: number): Swimmer => ({
      at, velocity: new Vector3(), yaw: random() * 6.283, pitch: 0, size, phase: random() * 6, goal: at.clone(),
      until: random() * 5,
    })
    for (const [x, z] of [...[[7, 20], [-23, 3], [12, -26]].map(([x, z]) => place(x, z)), ...wild(random, 4)]) {
      const home = settle(solids, x, z, 1.4)
      home.y += 3
      this.puffers.push({ ...newSwimmer(home.clone(), between(random, 1.05, 1.35)), home, full: 0, scared: 0 })
    }
    const tints = ['#ffe03a', '#ff9f4a', '#9fd0ff', '#ffd98a']
    // Beside the seahorses' stems, along the edge of the kelp, and by the arch.
    const near = [[7, -5], [-24, -2], [-9, 9], [9, 36], [-29, 6]]
    for (const [i, [x, z]] of [...near.map(([x, z]) => place(x, z)), ...wild(random, 5)].entries()) {
      const posts = Array.from({ length: 4 }, (_, n) => {
        const post = settle(solids, x + Math.cos(n * 1.7) * n * 2.2, z + Math.sin(n * 1.7) * n * 2.2, 0.8)
        post.y += between(random, 2.1, 2.9)
        return post
      })
      const cover = this.puffers.find(({ home }) => home.distanceTo(posts[0]) < 18)
      this.trumpets.push({
        ...newSwimmer(posts[0].clone(), between(random, 1.35, 1.75)), tint: new Color(tints[i % tints.length]),
        bend: random() * 6,
        effort: 0, pitch: -1.3, mode: 'hang', posts, post: 0, cover, side: random() < 0.5 ? 1 : -1,
      })
    }
    this.#trumpets = new Herd(scene, trumpetfish(), living(RIPPLE), this.trumpets.length, 65).as('trumpetfish')
    this.#puffers = new Herd(scene, pufferfish(), living(SWELL), this.puffers.length, 65).as('pufferfish')
  }

  #decide(fish: Trumpet, away: number, dt: number) {
    fish.until -= dt
    const alarmed = away < SHY
    if (alarmed && fish.mode !== 'slide') fish.until = -1
    if (fish.until > 0) return
    if (fish.mode === 'strike') {
      // Back to hanging, as if nothing had happened.
      fish.mode = 'hang'
      fish.until = between(Math.random, 5, 11)
      return
    }
    const pick = Math.random()
    if (alarmed || fish.mode === 'shadow' || pick < 0.3) {
      fish.mode = 'slide'
      fish.post = (fish.post + 1 + Math.floor(Math.random() * (fish.posts.length - 1))) % fish.posts.length
      fish.until = alarmed ? 2 : 14
    } else if (pick < 0.65 && fish.cover && fish.at.distanceTo(fish.cover.at) < 20) {
      fish.mode = 'shadow'
      fish.until = between(Math.random, 12, 22)
    } else if (fish.mode === 'hang') {
      fish.mode = 'strike'
      fish.until = 0.24
    } else {
      fish.mode = 'hang'
      fish.until = between(Math.random, 5, 11)
    }
  }

  #trumpet(fish: Trumpet, { dolphin, time, dt, solids }: Around, turn: boolean) {
    const { at, velocity, posts, cover } = fish
    const away = at.distanceTo(dolphin)
    this.#decide(fish, away, dt)
    const post = posts[fish.post]
    // Head-down it hangs a little askew, like a stalk in the current.
    let [pitch, yaw, top, quick] = [-1.32 + Math.sin(time * 0.5 + fish.side) * 0.08, fish.yaw, 0.6, 2]
    fish.goal.copy(post)
    fish.goal.x += Math.sin(time * 0.55 + fish.side) * 0.12
    if (fish.mode === 'strike') {
      // The snout leads, straight down at some small fish.
      this.#want.set(
        Math.sin(fish.yaw) * Math.cos(fish.pitch), Math.sin(fish.pitch), Math.cos(fish.yaw) * Math.cos(fish.pitch),
      ).multiplyScalar(7)
      ;[pitch, quick] = [fish.pitch, 16]
    } else {
      if (fish.mode === 'shadow' && cover) {
        // Tight above and behind the other fish's shoulder, matching it.
        fish.goal.set(
          Math.cos(cover.yaw) * fish.side * 0.75, 0.75, -Math.sin(cover.yaw) * fish.side * 0.75,
        ).add(cover.at)
        const joined = at.distanceTo(fish.goal) < 1.5
        ;[pitch, top] = [0, 1.7]
        yaw = joined ? cover.yaw : Math.atan2(fish.goal.x - at.x, fish.goal.z - at.z)
      } else if (at.distanceTo(post) > 1.4) {
        ;[pitch, top] = [0, away < SHY + 3 ? 3.6 : 1.5]
        yaw = Math.atan2(post.x - at.x, post.z - at.z)
      } else if (fish.mode === 'slide') {
        fish.mode = 'hang'
        fish.until = between(Math.random, 5, 11)
      }
      this.#want.subVectors(fish.goal, at).multiplyScalar(1.1).clampLength(0, top)
    }
    velocity.lerp(this.#want, ease(quick, dt))
    at.addScaledVector(velocity, dt)
    if (turn) solids.push(at, 0.4)
    at.y = Math.min(-2, Math.max(at.y, floorAt(at.x, at.z) + 0.9 - Math.sin(fish.pitch) * 0.7))
    fish.yaw = swing(fish.yaw, yaw, ease(1.8, dt), 1.8 * dt)
    fish.pitch += (pitch - fish.pitch) * ease(1.5, dt)
    fish.effort += (Math.min(1, velocity.length() / 2) - fish.effort) * ease(4, dt)
    fish.phase += (9 + fish.effort * 18) * dt
    fish.bend += (0.8 + fish.effort * 3) * dt
  }

  #puffer(fish: Puffer, { dolphin, time, dt, solids, puff }: Around, turn: boolean) {
    const { at, velocity, home } = fish
    const away = at.distanceTo(dolphin)
    if (away < CROWDED) fish.scared = 3.5
    else fish.scared -= dt
    const swollen = fish.scared > 0
    const before = fish.full
    // It fills in a few big gulps and empties slowly.
    if (swollen) fish.full = Math.min(1, fish.full + dt * (0.5 + 1.4 * Math.max(0, Math.sin(time * 9))))
    else fish.full = Math.max(0, fish.full - dt * 0.3)
    if (before === 1 && fish.full < 1 && away < 35) puff(at.x, at.y + 0.3, at.z, 7)
    fish.until -= dt
    if (fish.until < 0) {
      fish.until = between(Math.random, 5, 10)
      const [angle, far] = [Math.random() * 6.283, Math.random() * 6]
      const [x, z] = [home.x + Math.cos(angle) * far, home.z + Math.sin(angle) * far]
      fish.goal.set(x, Math.min(-3, floorAt(x, z) + between(Math.random, 1.8, 4)), z)
    }
    this.#want.subVectors(fish.goal, at).multiplyScalar(0.6).clampLength(0, 0.95)
    const [wantX, wantZ] = [this.#want.x, this.#want.z]
    if (away < CROWDED * 1.6) {
      this.#way.subVectors(at, dolphin).setLength(1.3)
      this.#want.lerp(this.#way, 1 - away / (CROWDED * 1.6))
    }
    // A ball can hardly swim. It bobs.
    this.#want.multiplyScalar(1 - fish.full * 0.65)
    this.#want.y += fish.full * Math.sin(time * 1.6) * 0.25
    velocity.lerp(this.#want, ease(2, dt))
    at.addScaledVector(velocity, dt)
    if (turn) solids.push(at, 0.7)
    at.y = Math.min(-2, Math.max(at.y, floorAt(at.x, at.z) + 1.1))
    if (Math.hypot(wantX, wantZ) > 0.2) fish.yaw = swing(fish.yaw, Math.atan2(wantX, wantZ), ease(1.2, dt), 1.1 * dt)
    fish.phase += (8 + fish.full * 8) * dt
  }

  update(around: Around) {
    const { camera, dolphin, time } = around
    this.#turns++
    this.#view.aim(camera)
    this.#puffers.begin(camera)
    this.puffers.forEach((fish, i) => {
      if (fish.at.distanceTo(dolphin) > 75) return
      this.#puffer(fish, around, (i + this.#turns) % 3 === 0)
      facing(
        this.#way.set(Math.sin(fish.yaw), 0, Math.cos(fish.yaw)), Math.sin(time * 1.6) * 0.1 * fish.full, this.#turn,
      )
      if (this.#view.shows(fish.at, 1.6)) this.#puffers.draw(fish.at, this.#turn, fish.size, [fish.phase, fish.full])
    })
    this.#puffers.end()
    this.#trumpets.begin(camera)
    this.trumpets.forEach((fish, i) => {
      if (fish.at.distanceTo(dolphin) > 75) return
      this.#trumpet(fish, around, (i + this.#turns) % 3 === 0)
      const flat = Math.cos(fish.pitch)
      facing(this.#way.set(Math.sin(fish.yaw) * flat, Math.sin(fish.pitch), Math.cos(fish.yaw) * flat), 0, this.#turn)
      if (this.#view.shows(fish.at, 2.2))
        this.#trumpets.draw(fish.at, this.#turn, fish.size, [fish.phase, fish.effort, fish.bend], fish.tint)
    })
    this.#trumpets.end()
  }
}

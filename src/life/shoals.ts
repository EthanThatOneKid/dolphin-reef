import { Vector3, type BufferGeometry, type Scene } from 'three'
import { floorAt } from '@/ground'
import { placed } from '@/layout'
import { ASLEEP, Flock, type Habits } from '@/life/flock'
import { Herd, living, type Around, type Life } from '@/life/kit'
import { ease, Sight } from '@/life/lane'
import { newBarracuda, newSardine, newYellowtail, swimming } from '@/life/shoalfish'
import { Squids } from '@/life/squid'
import type { Solids } from '@/solids'

/** Sardines pack tight and copy each other closely, so that the school moves like one animal. */
const SARDINES: Omit<Habits, 'count'> = {
  gap: 0.72, see: 1.35, apart: 16, align: 2.4, gather: 0.9, slow: 0.9, cruise: 2.8, fast: 12, nimble: 26, shy: 7,
  beat: 8, stroke: 2.6, size: 0.4, hollow: 0.4,
}
/** Barracuda keep well apart, barely move, and hardly mind a dolphin. */
const BARRACUDA: Omit<Habits, 'count'> = {
  gap: 2.7, see: 5.5, apart: 5, align: 0.5, gather: 0.12, slow: 0.25, cruise: 1.1, fast: 11, nimble: 12, shy: 4.6,
  beat: 1.4, stroke: 1.7, size: 1.05, hollow: 0.75,
}
/** Yellowtail never stop swimming. */
const YELLOWTAIL: Omit<Habits, 'count'> = {
  gap: 1.8, see: 4, apart: 12, align: 1.6, gather: 0.35, slow: 3, cruise: 6, fast: 12.5, nimble: 20, shy: 4,
  beat: 5, stroke: 1.8, size: 0.85, hollow: 0,
}

type Kind = 'sardine' | 'barracuda' | 'yellowtail'
/** "until" counts down to the next change of mind. */
type School = {
  flock: Flock; home: Vector3; goal: Vector3; until: number; mode: 'stay' | 'go' | 'escort'
  /** Seconds before it cares to escort the dolphin again, and which side of the dolphin it takes. */
  keen: number; side: number
}

const TO = new Vector3()

/** Shoals are the animals that live by the dozen or the hundred, and a small squadron of squid. */
export class Shoals implements Life {
  readonly schools: Record<Kind, School[]>
  readonly squids: Squids
  #herds: Record<Kind, Herd>
  #sight = new Sight()

  constructor(scene: Scene, random: () => number, _solids: Solids) {
    const school = (habits: Omit<Habits, 'count'>, count: number, x: number, y: number, z: number): School => {
      const home = new Vector3(...placed([x, y, z], 5))
      return {
        flock: new Flock({ ...habits, count }, home, random), home, goal: home.clone(),
        until: 5 + random() * 8, mode: 'stay', keen: 0, side: 1,
      }
    }
    this.schools = {
      sardine: [school(SARDINES, 210, -14, -8, -4), school(SARDINES, 130, 74, -11, 14)],
      barracuda: [school(BARRACUDA, 14, 12, -7, 48), school(BARRACUDA, 11, -66, -10, 14)],
      yellowtail: [school(YELLOWTAIL, 22, 8, -8, 18), school(YELLOWTAIL, 16, -30, -12, -78)],
    }
    const herd = (shape: BufferGeometry, motion: string, metalness: number, most: number, range: number) =>
      new Herd(scene, shape, living(motion, { roughness: 0.22, metalness }), most, range)
    this.#herds = {
      sardine: herd(newSardine(), swimming(0.35, 3.2, 0.13, 1.5), 0.25, 340, 75).as('sardine'),
      barracuda: herd(newBarracuda(), swimming(0.1, 1.7, 0.1, 0.7), 0.2, 25, 80).as('barracuda'),
      yellowtail: herd(newYellowtail(), swimming(-0.05, 2.4, 0.42, 0.6), 0.1, 38, 80).as('yellowtail'),
    }
    this.squids = new Squids(scene, random, [[17, -7, -12, 7], [-52, -9, 64, 6]])
  }

  update(around: Around) {
    this.#sight.look(around.camera)
    for (const kind of ['sardine', 'barracuda', 'yellowtail'] as const) {
      const herd = this.#herds[kind]
      herd.begin(around.camera)
      for (const school of this.schools[kind]) {
        if (school.flock.centre.distanceTo(around.dolphin) > ASLEEP) continue
        this.#decide(kind, school, around)
        school.flock.update(around)
        school.flock.draw(herd, this.#sight)
      }
      herd.end()
    }
    this.squids.update(around, this.#sight)
  }

  #decide(kind: Kind, school: School, around: Around) {
    school.until -= around.dt
    if (kind === 'sardine') this.#sardines(school)
    else if (kind === 'barracuda') this.#barracuda(school)
    else this.#yellowtail(school, around)
    const { flock } = school
    flock.wish.y -= Math.max(0, flock.centre.y + 3) * 0.8
  }

  /** Sets a new place to go within "reach" of home, in open water. */
  #wander({ home, goal }: School, reach: number) {
    const [angle, away] = [Math.random() * 6.283, (0.4 + Math.random() * 0.6) * reach]
    goal.set(home.x + Math.cos(angle) * away, 0, home.z + Math.sin(angle) * away)
    const floor = floorAt(goal.x, goal.z)
    // Too shallow there, so go home instead.
    if (floor > -9) goal.copy(home)
    else goal.y = Math.max(floor + 5.5, Math.min(-4.5, home.y + Math.random() * 5 - 2.5))
  }

  /** Points the school at its goal. Returns how far there is to go. */
  #head({ flock, goal }: School, pace: number) {
    const left = flock.wish.subVectors(goal, flock.centre).length()
    flock.wish.setLength(Math.max(0.01, pace * Math.min(1, left / 4)))
    return left
  }

  /** By day sardines turn on the spot as a ball, then pour off in a long stream to somewhere else. */
  #sardines(school: School) {
    const { flock } = school
    const left = this.#head(school, school.mode === 'go' ? 3.2 : 0.4)
    if (school.mode === 'go' ? left < 3 || school.until < 0 : school.until < 0) {
      school.mode = school.mode === 'go' ? 'stay' : 'go'
      school.until = school.mode === 'go' ? 14 : 9 + Math.random() * 9
      if (school.mode === 'go') this.#wander(school, 17)
    }
    // A frightened school gives up circling and just runs.
    flock.swirl = (school.mode === 'go' ? 0.12 : 0.9) * (1 - flock.alarm * 0.7)
  }

  /** Barracuda hang in a slow wheel by day, and now and then the whole group moves off together. */
  #barracuda(school: School) {
    const { flock } = school
    const left = this.#head(school, school.mode === 'go' ? 3 : 0.15)
    if (school.mode === 'go' ? left < 3 || school.until < 0 : school.until < 0) {
      school.mode = school.mode === 'go' ? 'stay' : 'go'
      school.until = school.mode === 'go' ? 16 : 18 + Math.random() * 14
      if (school.mode === 'go') this.#wander(school, 20)
    }
    flock.swirl = school.mode === 'go' ? 0 : 0.85
    flock.eager = school.mode === 'go' ? 0.2 : 0
  }

  /** Yellowtail patrol without rest, and fall in beside large animals such as dolphins for a while. */
  #yellowtail(school: School, { dolphin, velocity, dt }: Around) {
    const { flock, home, goal } = school
    const near = flock.centre.distanceTo(dolphin)
    school.keen -= dt
    if (school.mode !== 'escort' && school.keen < 0 && near < 24 && dolphin.y < -2) {
      school.mode = 'escort'
      school.until = 9 + Math.random() * 5
      // Whichever side they are on already, so that nobody crosses in front.
      TO.subVectors(flock.centre, dolphin)
      school.side = TO.x * velocity.z - TO.z * velocity.x >= 0 ? 1 : -1
    }
    if (school.mode === 'escort') {
      const speed = Math.max(0.1, Math.hypot(velocity.x, velocity.z))
      goal.set(velocity.z / speed, 0, -velocity.x / speed).multiplyScalar(school.side * 6.5).add(dolphin)
      goal.addScaledVector(velocity, 0.7)
      goal.y = Math.min(-3, Math.max(goal.y - 0.5, floorAt(goal.x, goal.z) + 3))
      // Match the dolphin's speed, and make up the distance on top.
      TO.subVectors(goal, flock.centre).multiplyScalar(0.7).add(velocity).clampLength(3, 11.5)
      flock.wish.lerp(TO, ease(4, dt))
      flock.swirl = 0
      flock.eager = 1
      if (school.until < 0 || near > 34 || flock.centre.distanceTo(home) > 70) {
        school.mode = 'go'
        school.keen = 25 + Math.random() * 15
        school.until = 12
        this.#wander(school, 32)
      }
      return
    }
    flock.eager = 0
    const left = this.#head(school, 6)
    if (left < 6 || school.until < 0) {
      this.#wander(school, 32)
      school.until = 14
    }
    flock.swirl = 0.05
  }
}

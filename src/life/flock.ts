import { Quaternion, Vector3 } from 'three'
import { floorAt } from '@/ground'
import { facing, type Around, type Herd } from '@/life/kit'
import { ease, laneAt, type Sight } from '@/life/lane'

/** Habits is what makes one kind of fish school differently from another. */
export type Habits = {
  count: number
  /** How close neighbours come, and how far away they still count. */
  gap: number; see: number
  /** How strongly a fish keeps its distance, copies its neighbours' heading, and closes up. */
  apart: number; align: number; gather: number
  /** Speeds: hardly moving, content, and fleeing. */
  slow: number; cruise: number; fast: number
  /** The hardest it can turn or speed up. */
  nimble: number
  /** From how far a passing dolphin alarms it. */
  shy: number
  /** Tail strokes: how fast at rest, and how much faster for each unit of speed. */
  beat: number; stroke: number
  size: number
  /** How much of a circling school is left empty in the middle, from 0 to 1. */
  hollow: number
}

/** Fish think in turns, this many frames apart, and act on their last thought in between. */
const SLICES = 4
/** Fish feel for solids less often still, and only near the player. */
const [FEELERS, FELT] = [8, 50]
/** Beyond this the water hides everything, so a school waits. */
export const ASLEEP = 112

const [NORMAL, SPOT, WAY, TURN] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion()]
const MOOD: [number, number, number, number] = [0, 0, 0, 0]
const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value))

/** Eight cells a side before the grid repeats. Fish that far apart are then told apart by distance. */
const slot = (x: number, y: number, z: number) => (x & 7) << 6 | (y & 7) << 3 | (z & 7)

/**
 * Flock is a school that follows the three rules real schools do: keep your distance, copy your neighbours, stay
 * together. Nobody leads. "wish" and "swirl" are only leanings that every fish shares.
 */
export class Flock {
  readonly at: Float32Array
  readonly velocity: Float32Array
  /** Smoothed headings, one unit long. */
  readonly look: Float32Array
  readonly centre: Vector3
  /** The speed and direction the school would like to go. */
  readonly wish = new Vector3()
  /** From 0 to 1, how much the school circles its own middle rather than going anywhere. */
  swirl = 0
  /** The mean alarm of the school, from 0 to 1. */
  alarm = 0
  /** From 0 to 1, how far the school will go beyond its easy speed without being afraid. */
  eager = 0
  readonly habits: Habits

  #course = new Vector3()
  #turning = 0
  #steer: Float32Array
  #feel: Float32Array
  #fear: Float32Array
  #ground: Float32Array
  #phase: Float32Array
  #bend: Float32Array
  #flash: Float32Array
  #scale: Float32Array
  #next: Int32Array
  #head = new Int32Array(512)
  #frame = 0
  #feeler = 0

  constructor(habits: Habits, home: Vector3, random: () => number) {
    this.habits = habits
    const { count, size } = habits
    const triple = () => new Float32Array(count * 3)
    const single = () => new Float32Array(count)
    ;[this.at, this.velocity, this.look, this.#steer, this.#feel] = [triple(), triple(), triple(), triple(), triple()]
    ;[this.#fear, this.#ground, this.#phase, this.#bend, this.#flash, this.#scale] =
      [single(), single(), single(), single(), single(), single()]
    this.#next = new Int32Array(count)
    this.centre = home.clone()
    const radius = this.radius
    for (let i = 0; i < count; i++) {
      const [angle, away] = [random() * 6.283, Math.cbrt(random()) * radius]
      const lift = (random() * 2 - 1) * 0.6
      this.at[i * 3] = home.x + Math.cos(angle) * away
      this.at[i * 3 + 1] = Math.min(-1.2, home.y + lift * radius)
      this.at[i * 3 + 2] = home.z + Math.sin(angle) * away
      this.look[i * 3 + 2] = 1
      this.velocity[i * 3 + 2] = habits.cruise * 0.5
      this.#phase[i] = random() * 6.283
      this.#scale[i] = size * (0.85 + random() * 0.3)
      this.#ground[i] = floorAt(this.at[i * 3], this.at[i * 3 + 2])
    }
  }

  /** The radius of the school when it is a ball at ease. */
  get radius() {
    return this.habits.gap * 0.62 * Math.cbrt(this.habits.count) + this.habits.gap * 0.4
  }

  update(around: Around) {
    const { habits, at, velocity } = this
    const { dt } = around
    if (dt <= 0) return
    this.#frame++
    let [x, y, z, fear] = [0, 0, 0, 0]
    for (let i = 0; i < habits.count; i++) {
      x += at[i * 3]
      y += at[i * 3 + 1]
      z += at[i * 3 + 2]
      fear += this.#fear[i]
    }
    this.centre.set(x, y, z).divideScalar(habits.count)
    this.alarm = fear / habits.count
    // A school changes its mind gradually.
    this.#course.lerp(this.wish, ease(1.2, dt))
    this.#turning += (this.swirl - this.#turning) * ease(0.7, dt)

    this.#file()
    for (let i = this.#frame % SLICES; i < habits.count; i += SLICES) this.#think(i, around)
    if (this.centre.distanceToSquared(around.dolphin) < FELT ** 2) this.#touch(around)

    const fade = ease(4, dt)
    for (let i = 0; i < habits.count; i++) {
      const n = i * 3
      for (let axis = n; axis < n + 3; axis++) velocity[axis] += (this.#steer[axis] + this.#feel[axis]) * dt
      const speed = Math.hypot(velocity[n], velocity[n + 1], velocity[n + 2]) || 1e-6
      const top = habits.cruise + (habits.fast - habits.cruise) * Math.max(this.eager, this.#fear[i])
      // Ease toward the speeds this fish can swim at, with one hard limit.
      const wanted = speed > top ? top : speed < habits.slow ? habits.slow : speed
      const change = Math.min(speed + (wanted - speed) * fade, habits.fast) / speed
      for (let axis = n; axis < n + 3; axis++) at[axis] += (velocity[axis] *= change) * dt
      const [low, high] = [this.#ground[i] + 0.7, -0.75]
      if (at[n + 1] < low) {
        at[n + 1] = Math.min(low, at[n + 1] + habits.fast * dt)
        velocity[n + 1] = Math.max(0, velocity[n + 1])
      }
      if (at[n + 1] > high) {
        at[n + 1] = high
        velocity[n + 1] = Math.min(0, velocity[n + 1])
      }
      this.#pose(i, speed * change, dt)
    }
  }

  /** file puts every fish into a coarse grid, so that finding neighbours means looking at a few cells. */
  #file() {
    const { see } = this.habits
    this.#head.fill(-1)
    for (let i = 0; i < this.habits.count; i++) {
      const [x, y, z] = [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]]
      const cell = slot(Math.floor(x / see), Math.floor(y / see), Math.floor(z / see))
      this.#next[i] = this.#head[cell]
      this.#head[cell] = i
    }
  }

  #think(i: number, around: Around) {
    const { habits, at, velocity, centre } = this
    const { gap, see } = habits
    const n = i * 3
    const [x, y, z] = [at[n], at[n + 1], at[n + 2]]
    const [vx, vy, vz] = [velocity[n], velocity[n + 1], velocity[n + 2]]
    // Frightened fish pack closer.
    const room = gap * (1 - 0.25 * this.#fear[i])
    let [ax, ay, az, seen, contagion] = [0, 0, 0, 0, 0]
    let [px, py, pz, mx, my, mz] = [0, 0, 0, 0, 0, 0]
    const [gx, gy, gz] = [Math.floor(x / see) - 1, Math.floor(y / see) - 1, Math.floor(z / see) - 1]
    for (let cell = 0; cell < 27; cell++) {
      let other = this.#head[slot(gx + cell % 3, gy + (cell / 3 | 0) % 3, gz + (cell / 9 | 0))]
      for (; other >= 0; other = this.#next[other]) {
        if (other === i) continue
        const o = other * 3
        const [dx, dy, dz] = [x - at[o], y - at[o + 1], z - at[o + 2]]
        const square = dx * dx + dy * dy + dz * dz
        if (square > see * see) continue
        const distance = Math.sqrt(square) + 1e-4
        if (distance < room) {
          const push = habits.apart * (1 - distance / room) / distance
          ax += dx * push
          ay += dy * push
          az += dz * push
        }
        px += dx
        py += dy
        pz += dz
        mx += velocity[o]
        my += velocity[o + 1]
        mz += velocity[o + 2]
        contagion = Math.max(contagion, this.#fear[other])
        seen++
      }
    }
    if (seen) {
      ax += (mx / seen - vx) * habits.align - px / seen * habits.gather
      ay += (my / seen - vy) * habits.align - py / seen * habits.gather
      az += (mz / seen - vz) * habits.align - pz / seen * habits.gather
    }

    // The shared leaning: along the course, or round the middle.
    const [cx, cy, cz] = [centre.x - x, centre.y - y, centre.z - z]
    const flat = Math.hypot(cx, cz) + 1e-4
    const round = this.#turning * habits.cruise * 0.8
    ax += (this.#course.x * (1 - this.#turning * 0.7) + cz / flat * round - vx) * 0.9
    ay += (this.#course.y - vy) * 0.9 + cy * 0.12
    az += (this.#course.z * (1 - this.#turning * 0.7) - cx / flat * round - vz) * 0.9
    // Strays hurry back. While circling, the middle stays hollow.
    const far = Math.hypot(flat, cy)
    const edge = this.radius * (1.05 - 0.3 * this.#fear[i])
    const pull = far > edge ? Math.min(6, (far - edge) * 2.4) / far : 0
    const hollow = flat < edge * habits.hollow ? this.#turning * (edge * habits.hollow - flat) / flat * 0.9 : 0
    ax += cx * (pull - hollow)
    ay += cy * pull
    az += cz * (pull - hollow)

    const threat = this.#flee(i, around, x, y, z)
    ax += NORMAL.x
    ay += NORMAL.y
    az += NORMAL.z
    // Fear jumps from fish to fish faster than the dolphin swims, so a wave of turning crosses the school.
    const fear = Math.max(threat, contagion * 0.86 - 0.04)
    this.#fear[i] += (fear - this.#fear[i]) * ease(fear > this.#fear[i] ? 12 : 1.1, around.dt * SLICES)

    // The floor a moment ahead, so that they rise in time.
    this.#ground[i] = floorAt(x + vx * 0.4, z + vz * 0.4)
    const [low, high] = [this.#ground[i] + 2.2, -1.6]
    if (y < low) ay += (low - y) * 9
    if (y > high) ay -= (y - high) * 14
    // No two fish quite agree, which keeps the school alive.
    const hum = around.time * 0.9 + i * 2.4
    const stray = habits.cruise * 0.16
    ax += Math.sin(hum) * stray
    ay += Math.sin(hum * 0.7 + 1) * stray * 0.5
    az += Math.cos(hum * 0.8) * stray

    const size = Math.hypot(ax, ay, az)
    const limit = size > habits.nimble ? habits.nimble / size : 1
    this.#steer[n] = ax * limit
    this.#steer[n + 1] = ay * limit
    this.#steer[n + 2] = az * limit
  }

  /** flee sets NORMAL to the push away from the dolphin, and returns how threatening it is, from 0 to 1. */
  #flee(i: number, around: Around, x: number, y: number, z: number): number {
    const { habits } = this
    NORMAL.set(0, 0, 0)
    const lane = laneAt(x, y, z, around, WAY)
    if (lane) NORMAL.addScaledVector(WAY, habits.nimble * lane)
    const rush = around.velocity.length()
    // Being near a quiet dolphin is no great worry. Speed is what frightens.
    const reach = habits.shy * (0.55 + Math.min(1.2, rush * 0.055))
    WAY.set(x, y, z).sub(around.dolphin)
    const distance = WAY.length() + 1e-4
    if (distance > reach) return 0
    WAY.divideScalar(distance)
    const ahead = rush > 0.5 ? WAY.dot(around.velocity) / rush : 0
    // Fish in front slip out sideways rather than race the dolphin, so the school parts and closes behind it.
    if (ahead > 0) WAY.addScaledVector(around.velocity, -0.85 * ahead / rush)
    if (WAY.lengthSq() < 0.02) WAY.set(Math.sin(i * 2.4), Math.cos(i * 2.4), Math.sin(i * 1.7))
    const near = 1 - distance / reach
    NORMAL.addScaledVector(WAY.normalize(), habits.nimble * 1.6 * near * (ahead < 0 ? 0.35 : 1))
    return Math.min(1, near * 2.2) * Math.min(1, 0.15 + rush / 12) * (ahead < -0.3 ? 0.4 : 1)
  }

  /** touch feels a little way ahead of a few fish each frame, and steers them round what is there. */
  #touch({ solids }: Around) {
    const { habits, at, velocity } = this
    for (let turn = 0; turn < Math.min(FEELERS, habits.count); turn++) {
      const n = (this.#feeler = (this.#feeler + 1) % habits.count) * 3
      SPOT.set(at[n] + velocity[n] * 0.35, at[n + 1] + velocity[n + 1] * 0.35, at[n + 2] + velocity[n + 2] * 0.35)
      const hit = solids.push(SPOT, 1.1)
      const force = habits.nimble * 1.2
      this.#feel[n] = hit ? hit.x * force : 0
      this.#feel[n + 1] = hit ? hit.y * force : 0
      this.#feel[n + 2] = hit ? hit.z * force : 0
    }
  }

  #pose(i: number, speed: number, dt: number) {
    const { look, velocity, habits } = this
    const n = i * 3
    const [ox, oz] = [look[n], look[n + 2]]
    // Fish turn their noses at a limited rate, and hover level.
    const turn = ease(7, dt) / Math.max(speed, 0.4)
    look[n] += velocity[n] * turn - look[n] * turn * speed
    look[n + 1] += velocity[n + 1] * 0.8 * turn - look[n + 1] * turn * speed
    look[n + 2] += velocity[n + 2] * turn - look[n + 2] * turn * speed
    const size = Math.hypot(look[n], look[n + 1], look[n + 2]) || 1
    for (let axis = n; axis < n + 3; axis++) look[axis] /= size
    const spin = (oz * look[n] - ox * look[n + 2]) / dt
    this.#bend[i] += (clamp(spin * 0.22, 0.8) - this.#bend[i]) * ease(5, dt)
    this.#flash[i] += (Math.min(1, Math.abs(spin) * 0.3) - this.#flash[i]) * ease(7, dt)
    this.#phase[i] = (this.#phase[i] + (habits.beat + speed * habits.stroke) * dt) % (Math.PI * 2)
  }

  /** draw shows the school. The mood is: tail phase, effort, flash of a turning flank, and how the body bends. */
  draw(herd: Herd, sight: Sight) {
    const { at, velocity, look, habits } = this
    for (let i = 0; i < habits.count; i++) {
      const n = i * 3
      if (!sight.sees(SPOT.set(at[n], at[n + 1], at[n + 2]), this.#scale[i] * 1.5)) continue
      MOOD[0] = this.#phase[i]
      MOOD[1] = Math.min(1, Math.hypot(velocity[n], velocity[n + 1], velocity[n + 2]) / habits.fast)
      MOOD[2] = this.#flash[i]
      MOOD[3] = this.#bend[i]
      facing(WAY.set(look[n], look[n + 1], look[n + 2]), -this.#bend[i], TURN)
      herd.draw(SPOT, TURN, this.#scale[i], MOOD)
    }
  }
}

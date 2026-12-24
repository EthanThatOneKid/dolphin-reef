import {
  BufferAttribute, Color, CubicInterpolant, DoubleSide, Euler, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial,
  Quaternion, SphereGeometry, Vector3, type BufferGeometry, type PerspectiveCamera, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'
import type { Solids } from '@/solids'
import { sea } from '@/water'

type Paint = (z: number, y: number) => string
type Floor = (x: number, z: number) => number

// Reef fish, painted by position: z runs from -1 (tail) to 1 (nose), y from -1 to 1.
const KINDS: readonly { name: string; paint: Paint; tall: number; size: number }[] = [
  { name: 'clownfish', tall: 0.42, size: 0.5, paint: (z) => [0.55, 0.02, -0.52].some((at) => Math.abs(z - at) < 0.1) ? '#ffffff' : '#ff6a00' },
  { name: 'yellow-tang', tall: 0.62, size: 0.6, paint: (z) => z < -0.62 ? '#ffffff' : '#ffe100' },
  { name: 'blue-tang', tall: 0.5, size: 0.62, paint: (z, y) => z < -0.66 ? '#ffe000' : y > 0.2 - z * 0.35 && z < 0.5 ? '#0a1c78' : '#1673ff' },
  { name: 'royal-gramma', tall: 0.38, size: 0.42, paint: (z, y) => y > 0 ? '#ff3fa8' : z > -0.2 ? '#ffd34d' : '#ff8f3a' },
]
const SCHOOLS = 4
const EACH = 16

function fishShape(paint: Paint, tall: number): BufferGeometry {
  const geometry = new SphereGeometry(1, 12, 20).rotateX(Math.PI / 2)
  const points = geometry.getAttribute('position') as BufferAttribute
  const colors = new Float32Array(points.count * 3)
  const color = new Color()
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    // Pinch the body at the root of the tail, then flare it into a fork.
    const tail = Math.max(0, (-z - 0.55) / 0.45)
    const pinch = z < -0.35 ? Math.max(0.16, 1 - (-z - 0.35) * 2.6) : 1
    const flare = tail * 3.6
    const height = y * tall * pinch * (1 + flare) + Math.sign(y) * (Math.abs(y) > 0.86 ? 0.12 * tall : 0)
    points.setXYZ(i, x * 0.2 * pinch * (1 - tail * 0.6), height, z * 0.95 - tail * (0.12 + Math.abs(y) * 0.5))
    color.set(paint(z, y))
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const parts: BufferGeometry[] = [geometry.deleteAttribute('uv')]
  for (const side of [-1, 1]) {
    for (const [size, out, hex] of [[0.1, 0.09, '#ffffff'], [0.066, 0.135, '#06101c']] as const) {
      const eye = new SphereGeometry(size, 7, 5).deleteAttribute('uv').translate(side * out, 0.2 * tall, 0.68)
      const paints = new Float32Array(eye.getAttribute('position').count * 3)
      for (let i = 0; i < paints.length; i += 3) color.set(hex).toArray(paints, i)
      parts.push(eye.setAttribute('color', new BufferAttribute(paints, 3)))
    }
  }
  return mergeGeometries(parts)
}

/**
 * Species is a fish drawn well enough to be seen up close. "body" lists slices from tail to nose: where, how far
 * up, how far down, half as wide. "edges" are where the pattern changes; the body gets a cut at each, so that
 * stripes stay sharp. "back" and "belly" are the fins: where they start and end, and how far they reach.
 */
type Species = {
  body: readonly (readonly [number, number, number, number])[]
  paint: Paint
  edges: readonly number[]
  eye: readonly [y: number, z: number, size: number]
  back: Fin
  belly: Fin
  tail: { length: number; spread: number; fork: number; fill: string; rim: string }
  size: number
}
type Fin = {
  from: number; to: number; reach: (u: number) => readonly [up: number, back: number]
  fill: string; rim: string
}

/** hump rises from 0 and falls back to 0 as u goes from 0 to 1, with its top at "peak". */
const hump = (u: number, peak: number) => Math.sin(Math.PI * u ** (Math.log(0.5) / Math.log(peak)))
const within = (z: number, from: number, to: number) => z > from && z < to

const INK = '#0c0f1c'

const BUTTERFLY: Species = {
  size: 0.62,
  body: [
    [-0.8, 0.1, 0.1, 0.04], [-0.6, 0.27, 0.27, 0.08], [-0.3, 0.6, 0.58, 0.14], [0, 0.73, 0.69, 0.18],
    [0.3, 0.63, 0.57, 0.18], [0.6, 0.33, 0.32, 0.13], [0.82, 0.12, 0.13, 0.06], [1, 0.035, 0.05, 0.025],
  ],
  edges: [-0.68, -0.6, -0.37, -0.335, -0.17, -0.135, 0.03, 0.065, 0.23, 0.265, 0.46, 0.6],
  paint: (z, y) => {
    if (within(z, 0.46, 0.6) || within(z, -0.68, -0.6)) return INK
    if (z < -0.6 || z > 0.6) return z > 0.6 && y < 0 ? '#ffffff' : '#ffd400'
    if ([-0.37, -0.17, 0.03, 0.23].some((at) => within(z, at, at + 0.035))) return '#f08a00'
    return y > 0.24 ? '#ffd400' : y > 0.08 ? '#fff0a0' : '#ffffff'
  },
  eye: [0.08, 0.53, 0.062],
  back: { from: 0.28, to: -0.74, reach: (u) => [0.08 + 0.3 * hump(u, 0.72), 0.16 * u], fill: '#ffd400', rim: INK },
  belly: { from: 0.05, to: -0.74, reach: (u) => [0.04 + 0.3 * hump(u, 0.62), 0.16 * u], fill: '#ffd400', rim: INK },
  tail: { length: 0.36, spread: 0.3, fork: 0.03, fill: '#ffe24a', rim: '#ffffff' },
}

const CLOWN_BANDS = [[-0.66, -0.54], [-0.12, 0.12], [0.44, 0.6]] as const
const CLOWN: Species = {
  size: 0.6,
  body: [
    [-0.8, 0.13, 0.13, 0.05], [-0.55, 0.22, 0.22, 0.11], [-0.2, 0.38, 0.36, 0.19], [0.15, 0.44, 0.42, 0.23],
    [0.5, 0.38, 0.36, 0.22], [0.75, 0.26, 0.25, 0.17], [0.92, 0.13, 0.14, 0.1], [1, 0.03, 0.04, 0.03],
  ],
  edges: CLOWN_BANDS.flatMap(([from, to]) => [from - 0.035, from, to, to + 0.035]),
  paint: (z, y) => {
    if (CLOWN_BANDS.some(([from, to]) => within(z, from, to))) return '#ffffff'
    if (CLOWN_BANDS.some(([from, to]) => within(z, from - 0.035, to + 0.035))) return INK
    return y < -0.2 ? '#ff6a1f' : '#f01c0c'
  },
  eye: [0.12, 0.7, 0.066],
  back: {
    from: 0.42, to: -0.6, reach: (u) => [0.05 + 0.13 * hump(u, 0.28) + 0.17 * hump(u, 0.78), 0.12 * u],
    fill: '#f01c0c', rim: INK,
  },
  belly: { from: -0.12, to: -0.6, reach: (u) => [0.03 + 0.24 * hump(u, 0.6), 0.14 * u], fill: '#ff5a18', rim: INK },
  tail: { length: 0.42, spread: 0.32, fork: -0.08, fill: '#f01c0c', rim: INK },
}

const IDOL: Species = {
  size: 0.6,
  body: [
    [-0.8, 0.1, 0.1, 0.04], [-0.6, 0.26, 0.28, 0.08], [-0.3, 0.58, 0.58, 0.13], [0, 0.74, 0.68, 0.16],
    [0.3, 0.6, 0.52, 0.16], [0.6, 0.29, 0.29, 0.11], [0.82, 0.12, 0.14, 0.06], [1, 0.03, 0.05, 0.025],
  ],
  edges: [-0.7, -0.66, -0.36, -0.33, 0.13, 0.17, 0.52, 0.8, 0.9],
  paint: (z, y) => {
    if (within(z, -0.66, -0.36) || within(z, 0.17, 0.52)) return INK
    if (z < -0.7 || z > 0.9) return INK
    if (within(z, -0.36, -0.33) || within(z, 0.13, 0.17)) return '#5fd0ff'
    if (within(z, 0.8, 0.9)) return y > 0 ? '#ff8a00' : '#ffffff'
    return z < 0 ? '#ffd91a' : '#fff6cf'
  },
  eye: [0.09, 0.46, 0.055],
  // The front of the fin trails far behind the fish, as a white streamer.
  back: {
    from: 0.2, to: -0.72, reach: (u) => [0.06 + 0.72 * hump(u, 0.12), 1.5 * hump(u, 0.12) ** 2],
    fill: '#fff6cf', rim: '#ffffff',
  },
  belly: { from: 0, to: -0.72, reach: (u) => [0.04 + 0.34 * hump(u, 0.45), 0.2 * u], fill: '#ffd91a', rim: '#ffffff' },
  tail: { length: 0.32, spread: 0.3, fork: 0.1, fill: INK, rim: '#ffffff' },
}

/** finShape is a flat fin whose far edge is outlined. place gives how high and how far along each point is. */
function finShape(
  across: number, place: (u: number, v: number) => readonly [y: number, z: number], fill: Paint, rim: string,
) {
  // The outline is a narrow strip of its own, so its inner edge is sharp too.
  const rows = [0, 0.84, 0.87, 1]
  const color = new Color()
  const geometry = sheet(across, 3, (u, v, out) => {
    const [y, z] = place(u, rows[Math.round(v * 3)])
    out.set(0, y, z)
  })
  // Points come in rows, the far edge first.
  let index = 0
  return painted(geometry, ({ y, z }) => color.set(index++ < (across + 1) * 2 ? rim : fill(z, y)))
}

/** closeFish builds a species, about two units long before its size is applied. */
function closeFish({ body, paint, edges, eye, back, belly, tail }: Species): BufferGeometry {
  const [at, slices] = [body.map(([z]) => z), body.flatMap(([, ...slice]) => slice)]
  const curve = new CubicInterpolant(new Float32Array(at), new Float32Array(slices), 3)
  const slice = (z: number) => {
    const [up, down, wide] = curve.evaluate(z) as ArrayLike<number> & Iterable<number>
    return { up, down, wide }
  }
  const color = new Color()
  const end = body[0][0]
  const cuts = [-0.8, -0.5, -0.25, 0, 0.2, 0.38, 0.7, 0.88, 0.96, 1, ...edges.flatMap((z) => [z - 0.004, z + 0.004])]
    .sort((one, other) => one - other)
  // The seam runs along the belly, where nobody looks.
  const skin = sheet(14, cuts.length - 1, (u, v, out) => {
    const z = cuts[Math.round(v * (cuts.length - 1))]
    const [{ up, down, wide }, angle] = [slice(z), (u - 0.25) * Math.PI * 2]
    out.set(Math.cos(angle) * wide, Math.sin(angle) * (Math.sin(angle) > 0 ? up : down), z)
  })
  const parts = [painted(skin, ({ y, z }) => color.set(paint(z, y)))]
  for (const [{ from, to, reach, fill, rim }, way] of [[back, 1], [belly, -1]] as const) {
    parts.push(finShape(10, (u, v) => {
      const z = from + (to - from) * u
      const [out, behind] = reach(u)
      const { up, down } = slice(z)
      // Start just inside the body, so no gap shows.
      return [way * ((way > 0 ? up : down) * 0.94 + out * v), z - behind * v * v]
    }, () => fill, rim))
  }
  parts.push(finShape(8, (u, v) => {
    const side = u * 2 - 1
    const notch = tail.fork * (1 - side * side)
    return [side * (0.085 + (tail.spread - 0.085) * v ** 0.8), end + 0.03 - (tail.length - notch) * v]
  }, () => tail.fill, tail.rim))
  const [eyeY, eyeZ, eyeSize] = eye
  const { up, wide } = slice(eyeZ)
  const eyeX = wide * Math.sqrt(1 - (eyeY / up) ** 2)
  for (const side of [-1, 1]) {
    // Small paddles at the sides, in the colour of the belly fin.
    const paddle = sheet(2, 3, (u, v, out) => {
      const { wide: root } = slice(0.28)
      const broad = (u - 0.5) * (0.08 + 0.2 * Math.sin(v * 2.6))
      out.set(side * (root * 0.95 + v * 0.17), broad - 0.1 - v * 0.08, 0.28 - v * 0.32)
    })
    parts.push(painted(paddle, ({ z }) => color.set(z > 0.05 ? belly.fill : tail.rim)))
    for (const [size, out, hex] of [[1, 0, '#ffffff'], [0.68, 0.55, '#05070d']] as const) {
      const globe = new SphereGeometry(eyeSize * size, 7, 5).translate(side * (eyeX + eyeSize * out), eyeY, eyeZ)
      parts.push(painted(globe, () => color.set(hex)))
    }
  }
  return mergeGeometries(parts)
}

/** ease is how much of the way to go in dt seconds. */
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

type Companion = {
  mesh: InstancedMesh; index: number; size: number
  at: Vector3; velocity: Vector3; facing: Vector3
  /** Which half of the picture it keeps to: -1 is left. */
  side: number
  /** Its place there: how far out (1 is the edge of the picture), how high, and how deep. */
  out: number; height: number; depth: number
  phase: number
  /** When it next swims over to the other side, and the soonest it may be brought back into the picture. */
  crossAt: number; backAt: number
}

/** The nearest a companion's middle comes to the camera. Half of its length is still in front of that. */
const NEAREST = 2.8
/** Companions closer together than this drift apart. */
const APART = 2.1
/** The fastest a companion swims. A sprinting dolphin leaves them behind. */
const FASTEST = 16

/** Companions are a few large, bright fish that keep the player company at the edges of the picture. */
class Companions {
  #fish: Companion[] = []
  #eye = new Vector3()
  #travel = new Vector3()
  /** Which way the camera looked last time, and how fast it is turning. */
  #before = new Vector3()
  #spin = new Vector3()
  #step = new Vector3()
  #right = new Vector3()
  #up = new Vector3()
  #ahead = new Vector3()
  #seen = new Vector3()
  #goal = new Vector3()
  #want = new Vector3()
  #matrix = new Matrix4()
  #turn = new Quaternion()
  #euler = new Euler(0, 0, 0, 'YXZ')
  #scale = new Vector3()
  #started = false

  constructor(scene: Scene, random: () => number) {
    const material = new MeshStandardMaterial({
      vertexColors: true, roughness: 0.25, envMapIntensity: 0.9, side: DoubleSide,
    })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sea.time
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float behind = 0.5 - position.z;
        transformed.x += sin(uTime * 6.5 + position.z * 2.2 + float(gl_InstanceID) * 2.1) * 0.05 * behind * behind;`)
    }
    let n = 0
    for (const [species, count, name] of [[BUTTERFLY, 3, 'butterflyfish'], [CLOWN, 3, 'clownfish'], [IDOL, 2, 'moorish-idol']] as const) {
      const mesh = new InstancedMesh(closeFish(species), material, count)
      mesh.name = name
      mesh.userData.company = true
      material.defines!.CREATURE = ''
      mesh.frustumCulled = false
      scene.add(mesh)
      for (let index = 0; index < count; index++, n++) {
        this.#fish.push({
          mesh, index, size: species.size * (0.88 + random() * 0.24),
          at: new Vector3(), velocity: new Vector3(), facing: new Vector3(0, 0, 1),
          side: n % 2 ? 1 : -1, out: 0.63 + ((n >> 1) * 0.07) + random() * 0.04,
          height: ((n * 3) % 8) / 7 - 0.5, depth: 3.7 + ((n * 5) % 8) * 0.42,
          phase: random() * 6.283, crossAt: 12 + n * 9 + random() * 8, backAt: 0,
        })
      }
    }
  }

  /** The place in the world that is x to the right, y up and z ahead of the camera. */
  #place(x: number, y: number, z: number, out: Vector3) {
    return out.copy(this.#eye)
      .addScaledVector(this.#right, x).addScaledVector(this.#up, y).addScaledVector(this.#ahead, z)
  }

  /** The other way round: sets #seen to where a point is as the camera sees it. */
  #look(point: Vector3) {
    this.#want.subVectors(point, this.#eye)
    return this.#seen.set(this.#want.dot(this.#right), this.#want.dot(this.#up), this.#want.dot(this.#ahead))
  }

  update(dolphin: Vector3, camera: PerspectiveCamera, floor: Floor, solids: Pick<Solids, 'push'>, dt: number) {
    if (dt <= 0) return
    const now = sea.time.value
    this.#want.setFromMatrixPosition(camera.matrixWorld)
    if (!this.#started) this.#eye.copy(this.#want)
    this.#travel.lerp(this.#goal.subVectors(this.#want, this.#eye).divideScalar(dt), ease(6, dt))
    this.#eye.copy(this.#want)
    camera.matrixWorld.extractBasis(this.#right, this.#up, this.#ahead)
    this.#ahead.negate()
    if (!this.#started) this.#before.copy(this.#ahead)
    this.#spin.lerp(this.#before.cross(this.#ahead).divideScalar(dt), ease(6, dt))
    this.#before.copy(this.#ahead)
    // How much of the world shows at one unit away, up and to the side.
    const tall = Math.tan(MathUtils.degToRad(camera.fov / 2))
    const wide = tall * camera.aspect
    const under = this.#eye.y < 0
    const beyond = Math.max(2, this.#look(dolphin).z) + 1.8
    const hidden = ({ x, y, z }: Vector3) => z < -1
      || Math.abs(x) > wide * Math.max(z, 0) * 1.12 + 1.6 || Math.abs(y) > tall * Math.max(z, 0) * 1.12 + 1.6

    const keepClear = (fish: Companion) => {
      const { at } = fish
      solids.push(at, 0.45)
      at.y = Math.max(at.y, floor(at.x, at.z) + 0.7)
      // Twice, as fixing one can upset another. No step is long enough to look like a jump.
      const most = 9 * dt
      for (let i = 0; i < 2; i++) {
        const near = at.distanceTo(this.#eye)
        if (near < NEAREST) at.sub(this.#eye).multiplyScalar(NEAREST / Math.max(near, 0.01)).add(this.#eye)
        // The middle of the picture belongs to the dolphin. Only fish beyond it may be there. Each fish stops at a
        // line of its own, or a long turn would sweep them all into one column.
        const { x, z } = this.#look(at)
        const clear = wide * (fish.out - 0.27) * z + 0.3 - Math.abs(x)
        if (z > 0 && z < beyond && clear > 0) {
          if (clear < beyond - z) at.addScaledVector(this.#right, Math.min(clear, most) * (x < 0 ? -1 : 1))
          else at.addScaledVector(this.#ahead, Math.min(beyond - z, most))
        }
        at.y = Math.min(at.y, -1.05)
      }
    }

    for (const fish of this.#fish) {
      const { at, velocity, facing, phase } = fish
      const drift = Math.sin(now * 0.35 + phase)
      const depth = fish.depth + drift * 0.4
      const height = (fish.height + Math.sin(now * 0.5 + phase * 2) * 0.1) * tall * depth * 0.95
      if (now > fish.crossAt) {
        fish.side = -fish.side
        fish.crossAt = now + 35 + 30 * Math.abs(drift)
      }

      this.#look(at)
      const lost = this.#seen.z < -1 || this.#seen.length() > 13
      if (!this.#started || under && lost && now > fish.backAt && hidden(this.#seen)) {
        // Come in from just outside the picture. If something there would push the fish into view, wait.
        const old = this.#goal.copy(at)
        this.#place(fish.side * (wide * depth * 1.12 + 2.2), height * 0.5, depth, at)
        keepClear(fish)
        if (this.#started && !hidden(this.#look(at))) at.copy(old)
        else {
          velocity.copy(this.#travel).clampLength(0, FASTEST)
          fish.backAt = now + 2 + 2 * Math.abs(drift)
        }
        this.#look(at)
      }

      if (under) {
        // Out of sight they hurry back. In the picture they glide.
        const unseen = hidden(this.#seen)
        // To change sides, first go beyond the dolphin and then across.
        const crossing = this.#seen.z > 0 && this.#seen.x * fish.side < wide * 0.3 * this.#seen.z
        this.#place(fish.side * fish.out * wide * depth, height, crossing ? beyond + 1.2 : depth, this.#goal)
        this.#goal.y = Math.min(-1.6, Math.max(this.#goal.y, floor(this.#goal.x, this.#goal.z) + 1.4))
        this.#want.subVectors(this.#goal, at).multiplyScalar(0.8).clampLength(0, unseen ? 8 : crossing ? 2.2 : 3.4)
        // What is left after matching the camera's speed is how the fish seems to move, so face partly that way.
        this.#goal.copy(this.#want)
        // Go along with most of the camera's turning. With all of it the fish would look stuck to the screen.
        this.#step.crossVectors(this.#spin, this.#seen.subVectors(at, this.#eye)).multiplyScalar(0.7)
        this.#want.add(this.#travel).add(this.#step).clampLength(0, FASTEST)
        for (const other of this.#fish) {
          const gap = other === fish ? APART : at.distanceTo(other.at)
          if (gap < APART) this.#want.addScaledVector(this.#step.subVectors(at, other.at), (APART - gap) * 1.6)
        }
      } else {
        // The player has left the water, so wander off to the side and down.
        this.#want.copy(this.#right).multiplyScalar(fish.side * 2.4).setY(-1.4)
        this.#goal.copy(this.#want)
      }
      velocity.lerp(this.#want, ease(4, dt))
      at.addScaledVector(velocity, dt)
      keepClear(fish)

      // Swimming straight ahead would show the player only tails, so they swim at a slant and show their flanks.
      const slant = (phase > 4.6 ? -1 : 1) * (0.95 + 0.25 * Math.sin(now * 0.23 + phase))
      this.#want.copy(this.#ahead).setY(0).normalize().multiplyScalar(Math.cos(slant))
        .addScaledVector(this.#right, -fish.side * Math.sin(slant)).addScaledVector(this.#goal, 0.45).normalize()
      facing.lerp(this.#want, ease(2, dt))
      this.#euler.set(MathUtils.clamp(-facing.y, -0.45, 0.45), Math.atan2(facing.x, facing.z), 0)
      this.#turn.setFromEuler(this.#euler)
      fish.mesh.setMatrixAt(fish.index, this.#matrix.compose(at, this.#turn, this.#scale.setScalar(fish.size)))
      fish.mesh.instanceMatrix.needsUpdate = true
    }
    this.#started = true
  }
}

/** "dodge" is how far a fish is off its path, and "shove" is how much further the coral wants it. */
type Member = { angle: number; radius: number; height: number; lag: number; dodge: Vector3; shove: Vector3 }
type School = { center: Vector3; radius: number; speed: number; start: number; members: Member[] }

/** Each school fish feels for coral once in this many frames. */
const TURNS = 4
/** Beyond this nobody can see whether a small fish swims through a coral. */
const FELT = 60

/** Fish swims the schools round the reef, scattering from the dolphin, and a few larger fish beside the player. */
export class Fish {
  #kinds: { mesh: InstancedMesh; schools: School[]; size: number }[] = []

  constructor(scene: Scene, random: () => number, floor: Floor) {
    for (const { name, paint, tall, size } of KINDS) {
      const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, envMapIntensity: 0.8 })
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = sea.time
        shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          float back = 0.6 - position.z;
          transformed.x += sin(uTime * 11.0 + position.z * 2.6 + float(gl_InstanceID) * 1.7) * 0.075 * back * back;`)
      }
      const mesh = new InstancedMesh(fishShape(paint, tall), material, SCHOOLS * EACH)
      mesh.name = name
      material.defines!.CREATURE = ''
      mesh.frustumCulled = false
      const schools = Array.from({ length: SCHOOLS }, (_, n): School => {
        const [angle, away] = [random() * 6.283, n === 0 ? 12 + random() * 14 : 35 + random() * 130]
        const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away]
        return {
          center: new Vector3(x, Math.min(-3.5, Math.max(floor(x, z) + 5, -15 + random() * 8)), z),
          radius: 7 + random() * 10,
          speed: (0.16 + random() * 0.14) * (random() < 0.5 ? -1 : 1),
          start: random() * 6.283,
          members: Array.from({ length: EACH }, () => ({
            angle: random() * 6.283, radius: random() * 2.8, height: (random() - 0.5) * 3, lag: (random() - 0.5) * 0.55,
            dodge: new Vector3(), shove: new Vector3(),
          })),
        }
      })
      scene.add(mesh)
      this.#kinds.push({ mesh, schools, size })
    }
    this.#companions = new Companions(scene, random)
  }

  #companions: Companions
  #frame = 0

  #matrix = new Matrix4()
  #turn = new Quaternion()
  #euler = new Euler()
  #point = new Vector3()
  #scale = new Vector3()
  #away = new Vector3()

  /** update moves every fish. Call it after the camera has moved. When it goes off "alone", the companions wait. */
  update(dolphin: Vector3, camera: PerspectiveCamera, floor: Floor, solids: Pick<Solids, 'push'>, dt: number, alone = false) {
    const t = sea.time.value
    this.#frame++
    if (!alone) this.#companions.update(dolphin, camera, floor, solids, dt)
    for (const { mesh, schools, size } of this.#kinds) {
      schools.forEach((school, n) => school.members.forEach((fish, i) => {
        const along = school.start + t * school.speed + fish.lag
        const radius = school.radius + Math.cos(fish.angle + t * 0.4) * fish.radius
        this.#point.set(
          school.center.x + Math.cos(along) * radius,
          school.center.y + fish.height + Math.sin(t * 0.7 + fish.angle) * 0.6,
          school.center.z + Math.sin(along) * radius,
        ).add(fish.dodge)
        this.#away.subVectors(this.#point, dolphin)
        const near = this.#away.length()
        if (near < 4) fish.dodge.addScaledVector(this.#away, dt * 9 / Math.max(near, 0.5) * (1 - near / 4))
        fish.dodge.multiplyScalar(Math.exp(-0.9 * dt))
        this.#point.y = Math.min(-0.9, Math.max(this.#point.y, floor(this.#point.x, this.#point.z) + 0.7))
        if ((i + this.#frame) % TURNS === 0) {
          fish.shove.setScalar(0)
          if (near < FELT && solids.push(this.#away.copy(this.#point), size * 0.6)) {
            fish.shove.subVectors(this.#away, this.#point)
            // Lean upward, so a fish that meets a coral head-on goes over it.
            fish.shove.y += fish.shove.length() * 0.5
          }
        }
        // The shove is spread over the frames until the next one, so no fish jerks.
        this.#away.copy(fish.shove).multiplyScalar(ease(12, dt))
        fish.dodge.add(this.#away)
        fish.shove.sub(this.#away)
        this.#euler.set(0, Math.atan2(-Math.sin(along) * school.speed, Math.cos(along) * school.speed), 0)
        this.#turn.setFromEuler(this.#euler)
        this.#scale.setScalar(size * (0.8 + 0.4 * ((i * 7) % 10) / 10))
        mesh.setMatrixAt(n * EACH + i, this.#matrix.compose(this.#point, this.#turn, this.#scale))
      }))
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

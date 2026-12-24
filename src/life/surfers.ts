import {
  BufferAttribute, CapsuleGeometry, Color, DoubleSide, DynamicDrawUsage, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry,
  Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted } from '@/coral'
import { ISLANDS, noise } from '@/ground'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'

// --- Waves -------------------------------------------------------------------

/** A wave rises offshore and runs this far, at this speed, before it dies on the beach. */
const RUN = 44
const SPEED = 5
const PERIOD = 15
const HEIGHT = 2.6
const HALF = 24

const { smoothstep, clamp } = MathUtils

/** Break is one surf spot. Places there are given as "run" toward the beach and "side" along the wave. */
export class Break {
  origin: Vector3
  shoreward: Vector3
  along: Vector3
  /** How far the crest has come. Below 0 it has yet to rise. */
  crest: number

  constructor([x, z, , width]: readonly number[], start: number) {
    this.shoreward = new Vector3(x, 0, z).normalize()
    this.along = new Vector3(this.shoreward.z, 0, -this.shoreward.x)
    this.origin = new Vector3(x, 0, z).addScaledVector(this.shoreward, -width * 0.86 - RUN)
    this.crest = start
  }

  /** peel is where along the crest the wave is breaking. It runs from one end to the other. */
  get peel() {
    return -20 + (this.crest - 12) / 26 * 38
  }

  /** height is how high the water stands. */
  height(run: number, side: number): number {
    const ahead = run - this.crest
    const steep = ahead > 0 ? 1.9 : 5
    const grown = smoothstep(this.crest, 0, 11) * (1 - smoothstep(this.crest, 36, RUN))
    const ends = 1 - smoothstep(Math.abs(side), HALF * 0.55, HALF * 0.96)
    return HEIGHT * grown * ends * Math.exp(-((ahead / steep) ** 2)) * (1 - 0.45 * this.foam(side))
  }

  /** foam is 1 where the wave has already broken. */
  foam(side: number) {
    return smoothstep(this.peel - side, 0, 4)
  }

  place(run: number, side: number, out: Vector3) {
    return out.copy(this.origin).addScaledVector(this.shoreward, run).addScaledVector(this.along, side)
  }

  update(dt: number) {
    this.crest += SPEED * dt
    if (this.crest > RUN) this.crest -= PERIOD * SPEED
  }
}

const [ACROSS, DEEP] = [36, 16]

/** Swell draws the wave of one break. */
class Swell {
  mesh: Mesh
  #spot: Break
  #place: BufferAttribute
  #paint: BufferAttribute

  constructor(scene: Scene, spot: Break) {
    this.#spot = spot
    const geometry = new PlaneGeometry(1, 1, ACROSS, DEEP).deleteAttribute('uv')
    this.#place = (geometry.getAttribute('position') as BufferAttribute).setUsage(DynamicDrawUsage)
    this.#paint = new BufferAttribute(new Float32Array(this.#place.count * 4), 4).setUsage(DynamicDrawUsage)
    geometry.setAttribute('color', this.#paint)
    this.mesh = new Mesh(geometry, new MeshStandardMaterial({
      vertexColors: true, transparent: true, roughness: 0.12, side: DoubleSide, envMapIntensity: 1.3,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  update({ camera, time }: Around) {
    const spot = this.#spot
    // From under water a wave only shows close by.
    this.mesh.visible = spot.crest > 0 && camera.position.distanceTo(spot.origin) < (camera.position.y > 0 ? 200 : 70)
    if (!this.mesh.visible) return
    for (let row = 0, i = 0; row <= DEEP; row++) {
      // From 9 behind the crest to 5 ahead, closest together at the crest.
      const t = row / DEEP * 2 - 1
      const ahead = t < 0 ? -9 * Math.abs(t) ** 1.6 : 5 * t ** 1.6
      for (let column = 0; column <= ACROSS; column++, i++) {
        const side = (column / ACROSS * 2 - 1) * HALF
        const height = spot.height(spot.crest + ahead, side)
        const share = height / HEIGHT
        const foam = spot.foam(side)
        // The lip is thrown forward where the wave is just breaking.
        const lip = share ** 3 * 1.7 * foam * (1 - foam) * 4
        const churn = foam * share * noise(side * 1.7 + time * 3, ahead * 1.7 - time * 2) * 0.9
        spot.place(spot.crest + ahead + lip, side, point)
        this.#place.setXYZ(i, point.x, height + churn - lip * 0.25 + 0.04, point.z)
        // Light shines through the thin top of the wave, in streaks where water is drawn up the face.
        shade.lerpColors(DEEP_BLUE, GLOW, clamp(share * 1.1 + (noise(side * 1.3, share * 2.5 - time) - 0.5) * 0.45, 0, 1))
        const white = Math.max(foam * smoothstep(share + noise(side * 2, ahead * 2 + time) * 0.3, 0.15, 0.4), smoothstep(share, 0.86, 1) * 0.6)
        shade.lerp(FOAM, white)
        this.#paint.setXYZW(i, shade.r, shade.g, shade.b, smoothstep(share, 0.015, 0.2) * 0.95)
      }
    }
    this.#place.needsUpdate = this.#paint.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}

const [DEEP_BLUE, GLOW, FOAM] = ['#0a8fc4', '#5ff0dc', '#ffffff'].map((hex) => new Color(hex))
const [shade, point] = [new Color(), new Vector3()]

// --- People ------------------------------------------------------------------

type Joint = readonly [x: number, y: number, z: number]
/** Pose is where the joints are, board at y = 0 and nose toward +z. */
type Pose = {
  hips: Joint; chest: Joint; head: Joint
  /** Left then right: elbow and hand, knee and foot. */
  arms: readonly [Joint, Joint, Joint, Joint]; legs: readonly [Joint, Joint, Joint, Joint]
}
// Riding side-on and low, arms out for balance.
const RIDE: Pose = {
  hips: [-0.1, 0.72, -0.12], chest: [0.08, 1.2, 0.05], head: [0.12, 1.58, 0.16],
  arms: [[0.02, 1.3, 0.45], [-0.02, 1.32, 0.85], [0.05, 1.28, -0.38], [0.1, 1.45, -0.75]],
  legs: [[0.16, 0.5, 0.26], [-0.02, 0.1, 0.46], [0.16, 0.48, -0.36], [-0.02, 0.1, -0.56]],
}
// Lying on the board with the chest up.
const PADDLE: Pose = {
  hips: [0, 0.2, -0.25], chest: [0, 0.32, 0.32], head: [0, 0.56, 0.66],
  arms: [[0.38, 0.22, 0.62], [0.44, 0, 0.98], [-0.38, 0.22, 0.62], [-0.44, 0, 0.98]],
  legs: [[0.1, 0.16, -0.7], [0.12, 0.16, -1.15], [-0.1, 0.16, -0.7], [-0.12, 0.16, -1.15]],
}
// Astride it, legs in the water.
const SIT: Pose = {
  hips: [0, 0.22, -0.3], chest: [0, 0.76, -0.26], head: [0, 1.16, -0.2],
  arms: [[0.3, 0.48, -0.08], [0.2, 0.26, 0.2], [-0.3, 0.48, -0.08], [-0.2, 0.26, 0.2]],
  legs: [[0.34, 0.12, 0.02], [0.36, -0.42, 0], [-0.34, 0.12, 0.02], [-0.36, -0.42, 0]],
}

const UP = new Vector3(0, 1, 0)
const [SKIN, DYE, HAIR, STRIPE] = ['#e0a070', '#ffffff', '#4a2c17', '#ffffff'].map((hex) => new Color(hex))

/** person builds the same mesh for any pose, so that one can melt into another. */
function person({ hips, chest, head, arms, legs }: Pose): BufferGeometry {
  const bone = (from: Joint, to: Joint, radius: number, color: Color) => {
    const [a, b] = [new Vector3(...from), new Vector3(...to)]
    const length = a.distanceTo(b)
    return painted(new CapsuleGeometry(radius, length, 4, 10), () => color)
      .applyQuaternion(new Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()))
      .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  }
  const ball = (radius: number, [x, y, z]: Joint, color: Color) =>
    painted(new SphereGeometry(radius, 12, 9).translate(x, y, z), () => color)
  const side = ([x, y, z]: Joint, out: number): Joint => [x + out, y, z]
  const board = painted(new SphereGeometry(1, 16, 14).scale(0.33, 0.055, 1.45), (p) => Math.abs(p.x) < 0.045 ? STRIPE : DYE)
  const parts = [
    board, bone(hips, chest, 0.15, DYE), bone(chest, head, 0.06, SKIN), ball(0.15, head, SKIN),
    ball(0.155, [head[0], head[1] + 0.045, head[2] - 0.035], HAIR),
  ]
  for (const n of [0, 2]) {
    const out = n ? -0.1 : 0.1
    parts.push(bone(side(chest, out * 1.4), arms[n], 0.062, SKIN), bone(arms[n], arms[n + 1], 0.045, SKIN))
    parts.push(bone(side(hips, out), legs[n], 0.095, DYE), bone(legs[n], legs[n + 1], 0.065, SKIN))
  }
  return mergeGeometries(parts)
}

/** aMood is the paddling stroke, how far into lying down, and how far into sitting. */
const MOTION = `
  transformed = mix(mix(position, aLying, aMood.y), aSitting, aMood.z);
  // Each arm reaches over the water and pulls back through it, in turn.
  float reach = smoothstep(0.24, 0.42, abs(aLying.x)) * step(0.4, aLying.z) * aMood.y * (1.0 - aMood.z);
  float stroke = aMood.x + (aLying.x > 0.0 ? 0.0 : 3.1416);
  transformed.z += (cos(stroke) * 0.55 - 0.35) * reach;
  transformed.y += (sin(stroke) * 0.34 + 0.04) * reach;
  // Boards and suits take the surfer's colour, and skin doesn't.
  vColor.rgb = mix(color.rgb, vColor.rgb, step(2.9, color.r + color.g + color.b));
`

function surferHerd(scene: Scene, most: number) {
  const geometry = person(RIDE)
  geometry.setAttribute('aLying', person(PADDLE).getAttribute('position'))
  geometry.setAttribute('aSitting', person(SIT).getAttribute('position'))
  const material = living(MOTION, { roughness: 0.35 }, 'attribute vec3 aLying, aSitting;')
  return new Herd(scene, geometry, material, most, 230).as('surfer')
}

type Surfer = {
  spot: number
  run: number; side: number; y: number
  /** Where they wait for a wave. */
  home: number
  doing: 'wait' | 'catch' | 'ride' | 'return'
  way: Vector3; roll: number
  stroke: number; lying: number; sitting: number
  color: Color
}

/** They wait here, just outside where the waves break. */
const LINEUP = 10

/**
 * Surfers. They sit in a line-up beyond the break and take turns, one to a wave. The one whose turn it is
 * paddles ahead of the swell, stands up as it lifts the board, then races along the clean face just in front
 * of the breaking part, carving up and down. Before it closes out they kick off, and paddle back out round
 * the shoulder, out of the others' way.
 */
export class Surfers implements Life {
  breaks: Break[]
  #swells: Swell[]
  #herd: Herd
  #surfers: Surfer[] = []

  constructor(scene: Scene, random: () => number) {
    this.breaks = ISLANDS.slice(0, 2).map((island, i) => new Break(island, -8 - i * 30))
    this.#swells = this.breaks.map((spot) => new Swell(scene, spot))
    this.#herd = surferHerd(scene, 8)
    const colors = ['#ff5a1f', '#19b5f5', '#ff2f92', '#7be000', '#ffc400', '#8a4dff', '#00c9a7', '#ff4f6d']
    colors.forEach((hex, i) => {
      const home = -14 + (i >> 1) * 4
      this.#surfers.push({
        spot: i % 2, run: LINEUP + random(), side: home, home, y: 0, doing: 'wait', way: this.breaks[i % 2].shoreward.clone().negate(),
        roll: 0, stroke: random() * 6.283, lying: 0, sitting: 1, color: new Color(hex),
      })
    })
  }

  /** places is where they all are, for tests. */
  get places(): readonly Readonly<Pick<Surfer, 'spot' | 'run' | 'side' | 'y' | 'doing'>>[] {
    return this.#surfers
  }

  update(around: Around) {
    this.breaks.forEach((spot, i) => {
      const before = spot.crest
      spot.update(around.dt)
      this.#swells[i].update(around)
      if (before < 6 && spot.crest >= 6) this.#send(i)
    })
    this.#herd.begin(around.camera)
    for (const surfer of this.#surfers) {
      this.#live(surfer, around)
      this.breaks[surfer.spot].place(surfer.run, surfer.side, point).y = surfer.y + 0.08
      this.#herd.draw(point, facing(surfer.way, surfer.roll, turn), 1.15, [surfer.stroke, surfer.lying, surfer.sitting], surfer.color)
    }
    this.#herd.end()
  }

  /** send gives the wave to whoever has waited longest. */
  #send(spot: number) {
    const next = this.#surfers.findIndex((surfer) => surfer.spot === spot && surfer.doing === 'wait')
    if (next < 0) return
    const [surfer] = this.#surfers.splice(next, 1)
    surfer.doing = 'catch'
    this.#surfers.push(surfer)
  }

  #live(surfer: Surfer, { time, dt, splash }: Around) {
    const spot = this.breaks[surfer.spot]
    const ahead = surfer.run - spot.crest
    let [run, side, pace] = [LINEUP + Math.sin(time * 0.2 + surfer.home) * 0.6, surfer.home, 0.8]
    if (surfer.doing === 'catch') {
      // Paddle for the beach until the wave picks the board up.
      [run, side, pace] = [surfer.run + 9, surfer.side + 1.5, 3.2]
      if (ahead < 1.2) surfer.doing = 'ride'
    } else if (surfer.doing === 'ride') {
      const carve = time * 2.1 + surfer.home
      run = spot.crest + 1.7 + Math.sin(carve) * 0.8
      side = Math.max(spot.peel + 4.5 + Math.cos(carve * 0.5) * 1.6, surfer.side)
      pace = 13
      if (spot.crest > 35.5 || side > HALF * 0.72) {
        surfer.doing = 'return'
        splash(...flat(spot.place(surfer.run, surfer.side, point)), 0.25)
      }
    } else if (surfer.doing === 'return') {
      // Out through the deep water at the end of the wave first, then along to the others.
      const out = surfer.run > LINEUP + 1
      ;[run, side, pace] = [out ? LINEUP - 1 : LINEUP, out ? HALF : surfer.home, 4]
      if (!out && Math.abs(surfer.side - surfer.home) < 0.6) surfer.doing = 'wait'
    }
    const [dRun, dSide] = [run - surfer.run, side - surfer.side]
    const distance = Math.hypot(dRun, dSide)
    // On the wave the water does the moving, and keeping up with it takes quick feet.
    const riding = surfer.doing === 'ride'
    const step = Math.min(distance * (1 - Math.exp(-(riding ? 9 : 3) * dt)), pace * dt)
    const carried = riding ? SPEED * dt : 0
    if (distance > 0.001) {
      surfer.run += dRun / distance * step + carried
      surfer.side += dSide / distance * step
    }
    const level = spot.height(surfer.run, surfer.side) + Math.sin(time * 1.1 + surfer.home) * 0.07
    surfer.y += (level - surfer.y) * (1 - Math.exp(-14 * dt))

    const waiting = surfer.doing === 'wait'
    // Face the way you go, or out to sea to watch for the next wave.
    if (waiting) wish.copy(spot.shoreward).negate()
    else wish.copy(spot.shoreward).multiplyScalar(dRun / distance * step + carried).addScaledVector(spot.along, dSide / distance * step).normalize()
    if (riding) wish.y = -Math.cos(time * 2.1 + surfer.home) * 0.25
    const swerve = surfer.way.z * wish.x - surfer.way.x * wish.z
    surfer.way.lerp(wish, 1 - Math.exp(-(riding ? 6 : 2.2) * dt))
    // Turning right round passes through nothing, so nudge it to one side.
    if (surfer.way.lengthSq() < 0.05) surfer.way.addScaledVector(spot.along, 0.3)
    surfer.roll += ((riding ? clamp(-swerve * 1.6, -0.5, 0.5) : 0) - surfer.roll) * (1 - Math.exp(-5 * dt))
    const ease = 1 - Math.exp(-6 * dt)
    surfer.sitting += (Number(waiting) - surfer.sitting) * ease
    surfer.lying += (Number(!riding) - surfer.lying) * ease
    surfer.stroke -= dt * (surfer.doing === 'catch' ? 9 : 5.5)
  }
}

const flat = ({ x, z }: Vector3): [number, number] => [x, z]
const [wish, turn] = [new Vector3(), new Quaternion()]

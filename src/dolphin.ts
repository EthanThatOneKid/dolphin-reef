import {
  BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Station = readonly [z: number, top: number, bottom: number, width: number]

// The dolphin faces +z. Half-sizes of the body from the tip of the beak to the tail.
const BODY: readonly Station[] = [
  [1.56, 0.005, 0.005, 0.005], [1.54, 0.03, 0.035, 0.045], [1.44, 0.055, 0.06, 0.075], [1.3, 0.07, 0.075, 0.09],
  [1.2, 0.095, 0.09, 0.112], [1.13, 0.17, 0.115, 0.15], [1.04, 0.255, 0.155, 0.205], [0.88, 0.32, 0.225, 0.268],
  [0.6, 0.37, 0.32, 0.335], [0.25, 0.4, 0.375, 0.37], [-0.1, 0.385, 0.355, 0.345], [-0.5, 0.305, 0.265, 0.25],
  [-0.9, 0.2, 0.165, 0.145], [-1.2, 0.125, 0.1, 0.075], [-1.42, 0.07, 0.06, 0.045], [-1.56, 0.02, 0.02, 0.02],
]
const RINGS = 84
const SIDES = 36

const BACK = new Color('#1269b8')
const FLANK = new Color('#54b5ec')
const BELLY = new Color('#f4fcff')
const FIN = new Color('#0f5da8')

function catmull(a: number, b: number, c: number, d: number, t: number) {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
}

function bodyAt(u: number): Station {
  const at = u * (BODY.length - 1)
  const i = Math.min(Math.floor(at), BODY.length - 2)
  const pick = (n: number) => BODY[Math.min(BODY.length - 1, Math.max(0, n))]
  const value = (k: number) => catmull(pick(i - 1)[k], pick(i)[k], pick(i + 1)[k], pick(i + 2)[k], at - i)
  return [value(0), value(1), value(2), value(3)]
}

function smooth(low: number, high: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

/** grid makes a closed skin from rows of points, coloured by the same function. */
function grid(rows: number, columns: number, at: (row: number, column: number) => { point: Vector3; color: Color }) {
  const positions: number[] = []
  const colors: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < columns; c++) {
      const { point, color } = at(r / rows, c / columns)
      positions.push(point.x, point.y, point.z)
      colors.push(color.r, color.g, color.b)
      if (r === rows) continue
      const [a, b] = [r * columns + c, r * columns + (c + 1) % columns]
      index.push(a, a + columns, b, b, a + columns, b + columns)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

function body() {
  return grid(RINGS, SIDES, (u, around) => {
    const [z, top, bottom, width] = bodyAt(u)
    const angle = around * Math.PI * 2
    const side = Math.cos(angle)
    const up = Math.sin(angle)
    // The pale belly sweeps up behind the eye and narrows toward the tail.
    const line = up + 0.12 * Math.sin(z * 2.6 + 0.6) + smooth(0.35, -0.75, z) * 0.75
    const color = BELLY.clone().lerp(FLANK, smooth(-0.42, -0.12, line)).lerp(BACK, smooth(0.12, 0.62, line))
    return { point: new Vector3(side * width, up * (up > 0 ? top : bottom), z), color }
  })
}

type Fin = { root: Vector3; out: Vector3; flat: Vector3; span: number; chord: number; sweep: number; under?: Color }

/** fin makes a swept, rounded blade. "out" runs from root to tip and "flat" is its thin direction. */
function fin({ root, out, flat, span, chord, sweep, under = FIN }: Fin) {
  const back = new Vector3(0, 0, -1)
  const geometry = grid(16, 20, (u, around) => {
    const angle = around * Math.PI * 2
    const width = chord * Math.sqrt(Math.max(0, 1 - u ** 1.7)) * (1 - 0.35 * u) + 0.004
    const thick = 0.11 * width * Math.sin(angle) * (1 + 0.55 * Math.cos(angle))
    const point = root.clone()
      .addScaledVector(out, span * u)
      .addScaledVector(back, sweep * u ** 1.55 - Math.cos(angle) * width * 0.5)
      .addScaledVector(flat, thick)
    return { point, color: (thick < 0 ? under : FIN).clone().lerp(FLANK, 0.25 * u) }
  })
  return geometry
}

/** painted gives a stock shape one flat colour and drops what the merged skin doesn't use. */
function painted(geometry: BufferGeometry, color: Color) {
  geometry.deleteAttribute('uv')
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

function build() {
  const parts = [
    body(),
    fin({ root: new Vector3(0, 0.33, 0.02), out: new Vector3(0, 1, 0), flat: new Vector3(1, 0, 0), span: 0.42, chord: 0.52, sweep: 0.42 }),
  ]
  for (const side of [-1, 1]) {
    const out = new Vector3(side * 0.82, -0.52, 0).normalize()
    parts.push(
      fin({ root: new Vector3(side * 0.24, -0.17, 0.6), out, flat: new Vector3(side * 0.52, 0.82, 0), span: 0.58, chord: 0.27, sweep: 0.34 }),
      fin({ root: new Vector3(0, 0, -1.42), out: new Vector3(side, 0, 0), flat: new Vector3(0, 1, 0), span: 0.52, chord: 0.36, sweep: 0.26 }),
      painted(new SphereGeometry(0.034, 14, 10).translate(side * 0.212, 0.045, 1.0), new Color('#04101c')),
      painted(new SphereGeometry(0.011, 8, 6).translate(side * 0.239, 0.062, 1.012), new Color('#ffffff')),
      // The smile.
      painted(new TubeGeometry(new CatmullRomCurve3([
        new Vector3(side * 0.03, -0.012, 1.548), new Vector3(side * 0.078, -0.016, 1.44), new Vector3(side * 0.094, -0.02, 1.3),
        new Vector3(side * 0.125, -0.028, 1.18), new Vector3(side * 0.182, -0.005, 1.07),
      ]), 26, 0.0055, 5), new Color('#0b3f73')),
    )
  }
  return mergeGeometries(parts)
}

let shared: BufferGeometry | undefined

/** Dolphin is a mesh that swims: beat its tail with "phase" and bend it with "curl". */
export class Dolphin {
  mesh: Mesh
  #motion = { phase: { value: 0 }, beat: { value: 0.12 }, curl: { value: 0 } }

  constructor() {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.08, envMapIntensity: 0.85 })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPhase = this.#motion.phase
      shader.uniforms.uBeat = this.#motion.beat
      shader.uniforms.uCurl = this.#motion.curl
      shader.vertexShader = `
        uniform float uPhase, uBeat, uCurl;
        vec2 bend(float z) {
          float w = clamp((1.0 - z) / 2.5, 0.0, 1.2);
          float nod = 0.12 * (1.0 - smoothstep(0.0, 0.5, w));
          return vec2(uCurl * w * w, uBeat * (w * w + nod) * sin(uPhase + z * 1.5));
        }
      ${shader.vertexShader}`
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          vec2 slope = (bend(position.z + 0.01) - bend(position.z - 0.01)) / 0.02;
          objectNormal.z -= dot(objectNormal.xy, slope);
          objectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.xy += bend(position.z);`)
      // A pale rim, like light wrapping round wet skin.
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
          outgoingLight += vec3(0.25, 0.7, 0.9) * rim * 0.55;
          #include <opaque_fragment>`)
    }
    this.mesh = new Mesh(shared ??= build(), material)
    this.mesh.rotation.order = 'YXZ'
    this.mesh.frustumCulled = false
  }

  /** pose advances the tail beat and sets which way the dolphin points. */
  pose(yaw: number, pitch: number, roll: number, effort: number, curl: number, dt: number) {
    this.mesh.rotation.set(-pitch, yaw, roll)
    this.#motion.phase.value += dt * (4 + effort * 9)
    this.#motion.beat.value = 0.13 + effort * 0.13
    this.#motion.curl.value = curl
  }
}

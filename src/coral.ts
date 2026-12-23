import {
  BufferAttribute, Color, CylinderGeometry, DoubleSide, InstancedMesh, LatheGeometry, MathUtils, Matrix4,
  MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector2, Vector3,
  type BufferGeometry, type Material, type Scene,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { CITY, floorAt } from '@/ground'
import type { Solid, Solids } from '@/solids'
import { sea } from '@/water'

const UP = new Vector3(0, 1, 0)

/**
 * Shape is one kind of coral at its natural size, and the solids that fill it, if it is firm.
 * "finer" are extra solids for parts that only matter on a giant.
 */
type Shape = { geometry: BufferGeometry; solids: Solid[]; finer?: Solid[] }

const capsule = (a: Vector3, b: Vector3, radius: number): Solid => ({ a, b, radius })
const ball = (x: number, y: number, z: number, radius: number) => {
  const middle = new Vector3(x, y, z)
  return capsule(middle, middle, radius)
}

/** painted colours a shape by position. Each copy's own colour is multiplied in, so two-tone corals use pale ones. */
export function painted(geometry: BufferGeometry, paint: (point: Vector3) => Color): BufferGeometry {
  const points = geometry.getAttribute('position')
  const colors = new Float32Array(points.count * 3)
  const point = new Vector3()
  for (let i = 0; i < points.count; i++) paint(point.fromBufferAttribute(points, i)).toArray(colors, i * 3)
  return geometry.setAttribute('color', new BufferAttribute(colors, 3))
}

/** fade returns a colour between two others, or past either end the end itself. */
function fade(from: string, to: string) {
  const [low, high, mix] = [new Color(from), new Color(to), new Color()]
  return (amount: number) => mix.lerpColors(low, high, MathUtils.clamp(amount, 0, 1))
}

/** sheet bends a flat grid into any surface. u runs across it and v along it, both from 0 to 1. */
export function sheet(
  across: number, along: number, bend: (u: number, v: number, out: Vector3) => void,
): BufferGeometry {
  const geometry = new PlaneGeometry(1, 1, across, along).translate(0.5, 0.5, 0)
  const points = geometry.getAttribute('position') as BufferAttribute
  const point = new Vector3()
  for (let i = 0; i < points.count; i++) {
    bend(points.getX(i), points.getY(i), point)
    points.setXYZ(i, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** rod is a tapered stick with open ends, from one point to another. */
function rod(from: Vector3, to: Vector3, thick: number, thin: number, sides: number) {
  const along = new Vector3().subVectors(to, from)
  const length = along.length()
  return new CylinderGeometry(thin, thick, length, sides, 1, true).translate(0, length / 2, 0)
    .applyQuaternion(new Quaternion().setFromUnitVectors(UP, along.normalize())).translate(from.x, from.y, from.z)
}

/** limb is a rod with a round end. */
function limb(from: Vector3, to: Vector3, thick: number, thin: number) {
  return [rod(from, to, thick, thin, 5), new SphereGeometry(thin, 5, 3).translate(to.x, to.y, to.z)]
}

function branching(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const grow = (from: Vector3, way: Vector3, length: number, thick: number, depth: number) => {
    const to = from.clone().addScaledVector(way, length)
    parts.push(...limb(from, to, thick, thick * 0.74))
    if (depth === 0) return
    for (let i = 0; i < 3; i++) {
      const next = way.clone().add(new Vector3(random() - 0.5, 0.25, random() - 0.5).multiplyScalar(1.5)).normalize()
      grow(to, next, length * 0.78, thick * 0.74, depth - 1)
    }
  }
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.57 + random()
    grow(new Vector3(), new Vector3(Math.cos(angle) * 0.6, 1, Math.sin(angle) * 0.6).normalize(), 0.5, 0.1, 2)
  }
  // The thicket in the middle is solid, and the tips give way.
  return { geometry: mergeGeometries(parts), solids: [ball(0, 0.6, 0, 0.5)] }
}

function brain(): Shape {
  const geometry = mergeVertices(new SphereGeometry(1, 32, 18).deleteAttribute('uv').deleteAttribute('normal'))
  const points = geometry.getAttribute('position') as BufferAttribute
  const point = new Vector3()
  for (let i = 0; i < points.count; i++) {
    point.fromBufferAttribute(points, i)
    const groove = Math.sin(point.x * 9 + Math.sin(point.z * 6) * 2) * Math.sin(point.z * 9 + Math.sin(point.y * 7) * 2)
    point.multiplyScalar(1 + groove * 0.045)
    points.setXYZ(i, point.x, point.y * 0.72, point.z)
  }
  geometry.computeVertexNormals()
  // Two crossed capsules make the flattened dome.
  const reach = [new Vector3(0.32, 0, 0), new Vector3(0, 0, 0.32)]
  return { geometry, solids: reach.map((end) => capsule(end, end.clone().negate(), 0.66)) }
}

/** clump is the solid part of a bunch of stalks: the tallest two, and the base where they all meet. */
function clump(stalks: Solid[]) {
  const [first, second, ...finer] = stalks.sort((one, other) => other.b.y - one.b.y)
  return { solids: [first, second, ball(0, 0.35, 0, 0.42)], finer }
}

/** leaning tips something standing at the origin over a little and then moves it. */
function leaning(x: number, z: number, tipX: number, tipZ: number) {
  return new Matrix4().makeRotationZ(tipZ).multiply(new Matrix4().makeRotationX(tipX)).setPosition(x, 0, z)
}

function tubes(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const stalks: Solid[] = []
  for (let i = 0; i < 7; i++) {
    const [height, width, angle] = [0.7 + random() * 1.5, 0.15 + random() * 0.1, i * 2.4]
    const outline = [[0.6, 0], [0.8, 0.3], [1, 0.75], [1.18, 0.96], [1.12, 1], [0.86, 0.96], [0.72, 0.5]]
    const away = 0.13 * i ** 0.7
    const [tipX, tipZ] = [(random() - 0.5) * 0.4, (random() - 0.5) * 0.4]
    const place = leaning(Math.cos(angle) * away, Math.sin(angle) * away, tipX, tipZ)
    parts.push(new LatheGeometry(outline.map(([r, y]) => new Vector2(r * width, y * height)), 14).applyMatrix4(place))
    const top = new Vector3(0, height - width, 0).applyMatrix4(place)
    stalks.push(capsule(new Vector3().applyMatrix4(place), top, width * 0.95))
  }
  return { geometry: mergeGeometries(parts), ...clump(stalks) }
}

function tables(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const solids: Solid[] = []
  for (let i = 0; i < 3; i++) {
    const [y, r] = [0.5 + i * 0.42, 1.15 - i * 0.24]
    const outline = [
      [0.09, y - 0.5], [0.12, y - 0.12], [r * 0.7, y - 0.03], [r, y + 0.05], [r * 0.98, y + 0.1], [0, y + 0.03],
    ]
    const [x, z] = [(random() - 0.5) * 0.7, (random() - 0.5) * 0.7]
    parts.push(new LatheGeometry(outline.map(([out, h]) => new Vector2(out, h)), 24).translate(x, 0, z))
    // One bar lies across each disc, every one turned a third of the way round, so together they fill the stack.
    const [half, way] = [r - 0.32, i * Math.PI / 3]
    const end = new Vector3(Math.cos(way) * half, 0, Math.sin(way) * half)
    const middle = new Vector3(x, y - 0.17, z)
    solids.push(capsule(middle.clone().add(end), middle.clone().sub(end), 0.28))
  }
  return { geometry: mergeGeometries(parts), solids }
}

function anemone(): Shape {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 46; i++) {
    const [angle, r] = [i * 2.39996, Math.sqrt(i / 46)]
    const root = new Vector3(Math.cos(angle) * r * 0.45, 0, Math.sin(angle) * r * 0.45)
    const tip = new Vector3(Math.cos(angle) * r * 1.05, 0.95 - r * 0.45, Math.sin(angle) * r * 1.05)
    parts.push(...limb(root, tip, 0.055, 0.075))
  }
  return { geometry: mergeGeometries(parts), solids: [] }
}

/** fan is a flat sheet of lace: ribs that fork as they spread, tied together by crossbars. */
function fan(random: () => number): Shape {
  const parts = [rod(new Vector3(0, -0.1, 0), new Vector3(0, 0.22, 0), 0.075, 0.055, 6)]
  const rings = [1, 3, 5, 8, 11, 14, 17, 20, 22].map((count, ring) => Array.from({ length: count }, (_, i) => {
    const angle = count > 1 ? (i / (count - 1) - 0.5) * 2.5 + (random() - 0.5) * 0.09 : 0
    const reach = ring * 0.165 * (1 - Math.abs(angle) * 0.1) * (0.95 + random() * 0.1)
    const wave = Math.sin(angle * 2.4 + reach) * 0.12
    return new Vector3(Math.sin(angle) * reach, 0.2 + Math.cos(angle) * reach, wave * reach)
  }))
  rings.slice(1).forEach((ring, before) => {
    const [inner, thick] = [rings[before], 0.046 - before * 0.003]
    ring.forEach((node, i) => {
      parts.push(rod(inner[Math.round(i / (ring.length - 1) * (inner.length - 1))], node, thick, thick * 0.9, 3))
      if (i > 0 && (i + before) % 3 !== 0) parts.push(rod(ring[i - 1], node, thick * 0.7, thick * 0.7, 3))
    })
  })
  const tone = fade('#c022b4', '#ffb3de')
  return {
    geometry: painted(mergeGeometries(parts), (point) => tone(Math.hypot(point.x, point.y) - 0.35)),
    // Upright and thin: two bars, one above the other.
    solids: [
      capsule(new Vector3(-0.35, 0.62, 0), new Vector3(0.35, 0.62, 0), 0.2),
      capsule(new Vector3(-0.62, 1.06, 0), new Vector3(0.62, 1.06, 0), 0.2),
    ],
  }
}

/** trumpet is one of Haeckel's sea anemones: a striped column that bends, then flares into a frilled rim. */
function trumpet(): Shape {
  const bend = (y: number) => 0.2 * Math.sin(y * 1.7)
  const ruffle = (angle: number, r: number) => Math.sin(angle * 6) * 0.3 * Math.max(0, r - 0.42)
  const outline = [
    [0.36, 0], [0.25, 0.14], [0.2, 0.5], [0.22, 0.9], [0.32, 1.2], [0.54, 1.41], [0.76, 1.5],
    [0.5, 1.45], [0.2, 1.3], [0, 1.24],
  ]
  const body = new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), 32)
  const stripes = fade('#ff4f98', '#fff2a8')
  // The lathe goes round one outline at a time, and the last three points of each are inside the mouth.
  let index = 0
  const colored = painted(body, (point) => {
    if (index++ % outline.length > 6) return stripes(Math.hypot(point.x, point.z) * 1.2)
    return stripes(0.5 + Math.cos(Math.atan2(point.z, point.x) * 8) * 0.75)
  })
  const points = body.getAttribute('position') as BufferAttribute
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    points.setXYZ(i, x + bend(y), y + ruffle(Math.atan2(z, x), Math.hypot(x, z)), z)
  }
  body.computeVertexNormals()
  const parts = [colored]
  const tip = fade('#fff2a8', '#ff7a3d')
  const count = 28
  for (let i = 0; i < count; i++) {
    const angle = i / count * Math.PI * 2
    const lift = ruffle(angle, 0.72)
    const at = (r: number, y: number) => new Vector3(Math.cos(angle) * r + bend(1.5), y + lift, Math.sin(angle) * r)
    const [root, knee, end] = [at(0.7, 1.48), at(0.92, i % 2 ? 1.66 : 1.5), at(1.04, i % 2 ? 1.58 : 1.3)]
    for (const part of [rod(root, knee, 0.045, 0.034, 3), rod(knee, end, 0.034, 0.012, 3)]) {
      parts.push(painted(part, (point) => tip((Math.hypot(point.x - bend(1.5), point.z) - 0.7) * 3)))
    }
  }
  return {
    geometry: mergeGeometries(parts),
    solids: [capsule(new Vector3(0, 0.15, 0), new Vector3(bend(1), 1, 0), 0.2), ball(bend(1.3), 1.25, 0, 0.36)],
    // Two crossed bars under the rim.
    finer: [new Vector3(0.52, 0, 0), new Vector3(0, 0, 0.52)].map((end) => {
      const middle = new Vector3(bend(1.4), 1.4, 0)
      return capsule(middle.clone().add(end), middle.clone().sub(end), 0.13)
    }),
  }
}

/** flower is an anemone opened flat, with three layers of petals. */
function flower(): Shape {
  const petal = fade('#ff2f7d', '#fff0c9')
  const heart = new Color('#ffc21a')
  const parts = [painted(new SphereGeometry(0.2, 12, 6).translate(0, 0.27, 0), () => heart)]
  for (const [count, length, tilt] of [[13, 0.95, 0.3], [10, 0.74, 0.72], [7, 0.5, 1.12]]) {
    for (let i = 0; i < count; i++) {
      const part = sheet(2, 5, (u, v, out) => {
        const side = u * 2 - 1
        const width = 0.17 * length ** 0.5 * Math.sin(Math.PI * (0.14 + v * 0.8))
        // Petals are cupped, and droop toward their ends.
        const lift = length * (v * Math.sin(tilt) - v * v * 0.22) + side * side * 0.05
        out.set(0.1 + v * length * Math.cos(tilt), 0.2 + lift, side * width)
      })
      // Paint before turning, while x still says how far along the petal a point is.
      painted(part, (point) => petal(((point.x - 0.1) / (length * Math.cos(tilt))) ** 1.5 * 1.15))
      parts.push(part.rotateY((i + tilt) / count * Math.PI * 2))
    }
  }
  return { geometry: mergeGeometries(parts), solids: [] }
}

/** pillars is a hand of tall, knobbly fingers. */
function pillars(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const stalks: Solid[] = []
  const tone = fade('#6a35e8', '#d9fbff')
  for (const [i, height] of [2.7, 2.05, 1.7, 1.25, 1.5, 0.95].entries()) {
    const [width, angle, away] = [0.25 - i * 0.012, i * 2.4, 0.25 * Math.sqrt(i)]
    const [outX, outZ] = [Math.cos(angle), Math.sin(angle)]
    const place = leaning(outX * away, outZ * away, outZ * 0.13, -outX * 0.13)
    const outline = [0, 0.16, 0.32, 0.48, 0.64, 0.8]
      .map((y) => new Vector2(width * (0.88 + random() * 0.26), y * height))
    for (const lift of [0.45, 1.05, 1.57]) {
      outline.push(new Vector2(width * Math.cos(lift), height + width * (Math.sin(lift) - 1)))
    }
    const finger = painted(new LatheGeometry(outline, 10), (point) => tone((point.y / height - 0.45) * 1.7))
    parts.push(finger.applyMatrix4(place))
    const top = new Vector3(0, height - width, 0).applyMatrix4(place)
    stalks.push(capsule(new Vector3().applyMatrix4(place), top, width * 0.95))
  }
  return { geometry: mergeGeometries(parts), ...clump(stalks) }
}

/** feathers is a soft coral: a few tall quills with a vane down each side. */
function feathers(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const tone = fade('#0f9f9a', '#f4ff9e')
  for (let i = 0; i < 5; i++) {
    const [angle, height, lean] = [i * 1.257 + random() * 0.5, 1.3 + random() * 0.7, 0.35 + random() * 0.3]
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const side = new Vector3(-out.z, 0, out.x)
    const quill = (t: number) => out.clone().multiplyScalar(0.08 + lean * t * t).setY(height * t * (1 - t * 0.12))
    for (let n = 0; n < 5; n++) {
      parts.push(painted(rod(quill(n / 5), quill((n + 1) / 5), 0.045 - n * 0.007, 0.038 - n * 0.007, 3), () => tone(0)))
    }
    for (let n = 0; n < 15; n++) {
      const t = 0.2 + n / 15 * 0.8
      const root = quill(t)
      const length = 0.4 * Math.sin(Math.PI * (0.16 + (t - 0.2) * 0.95))
      for (const way of [-1, 1]) {
        const vane = sheet(1, 2, (u, v, point) => {
          point.copy(root).addScaledVector(side, way * v * length)
          point.y += v * length * 0.55 - v * v * length * 0.25 + (u - 0.5) * 0.075 * (1 - v * 0.8)
        })
        parts.push(painted(vane, (point) => tone(point.distanceTo(root) * 2.6)))
      }
    }
  }
  return { geometry: mergeGeometries(parts), solids: [] }
}

/** star is a starfish, lying flat. */
function star(): Shape {
  const geometry = mergeVertices(new SphereGeometry(1, 40, 8).deleteAttribute('uv').deleteAttribute('normal'))
  const points = geometry.getAttribute('position') as BufferAttribute
  const arm = (angle: number) => Math.abs(Math.cos(angle * 2.5))
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    const reach = 0.36 + 0.64 * arm(Math.atan2(z, x)) ** 1.7
    points.setXYZ(i, x * reach, 0.12 + y * 0.2 * (1 - Math.hypot(x, z) * 0.25), z * reach)
  }
  geometry.computeVertexNormals()
  const tone = fade('#ff5a36', '#fff0b8')
  // A pale ridge runs down every arm.
  painted(geometry, (point) => tone(point.y > 0.13 ? arm(Math.atan2(point.z, point.x)) ** 14 : 0))
  return { geometry, solids: [] }
}

/** swaying makes a plant bend with the current, more toward its top. */
function swaying(material: MeshStandardMaterial, amount: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sea.time
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float sway = position.y * position.y * ${amount.toFixed(3)};
      vec2 home = instanceMatrix[3].xz;
      transformed.xz += vec2(sin(uTime * 1.3 + home.x * 0.35 + position.y), cos(uTime * 1.05 + home.y * 0.35)) * sway;`)
  }
  // three tells materials apart by the text of the function above, where every amount reads the same.
  material.customProgramCacheKey = () => `sway ${amount}`
  return material
}

type Plant = { matrix: Matrix4; color: Color }

const REGION = 48
/** Past this the water hides plants almost completely. */
export const PLANT_RANGE = 105

/** plant draws many copies of one shape, split into regions so that only those in view cost anything. */
function plant(scene: Scene, geometry: BufferGeometry, material: Material, plants: readonly Plant[]): InstancedMesh[] {
  const regions = new Map<string, Plant[]>()
  for (const item of plants) {
    const [x, z] = [item.matrix.elements[12], item.matrix.elements[14]].map((value) => Math.floor(value / REGION))
    const key = `${x},${z}`
    regions.set(key, [...regions.get(key) ?? [], item])
  }
  return [...regions.values()].map((items) => {
    const mesh = new InstancedMesh(geometry, material, items.length)
    items.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.computeBoundingSphere()
    scene.add(mesh)
    return mesh
  })
}

const GEL_COLORS = ['#ff2f92', '#ff6b1a', '#ffb400', '#a02bff', '#19c9ff', '#7be000', '#ff4f6d', '#ff86d0']
/** Copies of a painted coral only shift its colours, so both tones survive. */
const TINTS = ['#ffffff', '#ffc46b', '#a8d4ff', '#d2ffa0', '#ffb0e4']
/** Lace is too thin to carry the darker mixes. */
const FAN_TINTS = ['#ffffff', '#ffc46b', '#ffd9a0', '#dcc8ff']

/**
 * Kind is a shape and how it is planted: how many, how big, and how tall one is at size 1.
 * "grand" ones also grow into landmarks, and "flat" ones lie along the slope.
 */
type Kind = Shape & {
  material: MeshStandardMaterial; colors: readonly string[]
  count: number; size: number; height: number; grand?: boolean; flat?: boolean
}

/** No giants grow here, which keeps a clear lane for the first swim, from the start to the arch. */
const inLane = (x: number, z: number) => Math.abs(x) < 7 && z > -38 && z < 32

/** Colliders whose top is lower than this are left out. The dolphin can't get down there anyway. */
const NOTICED = 0.7

/** corals plants the reef's gardens, and makes the firm ones solid. */
export function corals(scene: Scene, random: () => number, solids: Solids): InstancedMesh[] {
  const gel = (extra = {}) => new MeshStandardMaterial({
    roughness: 0.25, envMapIntensity: 0.9, side: DoubleSide, ...extra,
  })
  const toned = () => gel({ vertexColors: true })
  // Every kind starts from its own place in the list of colours, so neighbours differ.
  const gels = (from: number) => [0, 1, 2, 3].map((i) => GEL_COLORS[(from + i) % GEL_COLORS.length])
  const kinds: Kind[] = [
    { ...branching(random), material: gel(), count: 125, size: 1.5, height: 1.3, colors: gels(0), grand: true },
    { ...tables(random), material: gel(), count: 90, size: 1.45, height: 1.45, colors: gels(6) },
    { ...trumpet(), material: toned(), count: 105, size: 1.3, height: 1.7, colors: TINTS, grand: true },
    { ...brain(), material: gel({ roughness: 0.4 }), count: 75, size: 1.3, height: 0.72, colors: gels(2), grand: true },
    { ...fan(random), material: toned(), count: 105, size: 1.5, height: 1.5, colors: FAN_TINTS, grand: true },
    { ...tubes(random), material: gel(), count: 90, size: 1.5, height: 2.2, colors: gels(4) },
    { ...pillars(random), material: toned(), count: 75, size: 1.1, height: 2.7, colors: TINTS, grand: true },
    { ...anemone(), material: swaying(gel(), 0.12), count: 90, size: 1.05, height: 1, colors: gels(0) },
    { ...flower(), material: swaying(toned(), 0.12), count: 130, size: 1.2, height: 0.7, colors: TINTS },
    { ...feathers(random), material: swaying(toned(), 0.07), count: 120, size: 1.4, height: 1.9, colors: TINTS },
    { ...star(), material: toned(), count: 100, size: 0.6, height: 0.3, colors: TINTS, flat: true },
  ]
  // Corals grow in gardens, thickest near the start.
  const gardens = Array.from({ length: 34 }, (_, i) => {
    const [angle, away] = [random() * 6.283, i < 9 ? 6 + i * 4 : 45 + random() * 145]
    return [Math.cos(angle) * away, Math.sin(angle) * away, 5 + random() * 9] as const
  })
  const planted = kinds.map((): Plant[] => [])
  const [turn, slope, normal] = [new Quaternion(), new Quaternion(), new Vector3()]
  const put = (kind: number, x: number, y: number, z: number, scale: number, giant = false) => {
    const { colors, flat, solids: main, finer = [] } = kinds[kind]
    turn.setFromAxisAngle(UP, random() * 6.283)
    if (flat) {
      normal.set(floorAt(x - 0.5, z) - floorAt(x + 0.5, z), 1, floorAt(x, z - 0.5) - floorAt(x, z + 0.5)).normalize()
      turn.premultiply(slope.setFromUnitVectors(UP, normal))
    }
    const sunk = flat ? 0 : 0.1 * scale
    const matrix = new Matrix4().compose(new Vector3(x, y - sunk, z), turn, new Vector3(scale, scale, scale))
    planted[kind].push({ matrix, color: new Color(colors[Math.floor(random() * colors.length)]) })
    for (const { a, b, radius } of giant ? [...main, ...finer] : main) {
      const [from, to] = [a, b].map(({ x, y, z }) => new Vector3(x, y, z).applyMatrix4(matrix))
      if (Math.max(from.y, to.y) + radius * scale - y > NOTICED) solids.add({ a: from, b: to, radius: radius * scale })
    }
  }

  // Most gardens gather round one or two giants.
  const grand = kinds.flatMap(({ grand }, kind) => grand ? [kind] : [])
  const giants: { x: number; z: number; clear: number }[] = []
  gardens.forEach(([gx, gz, spread], i) => {
    for (let n = 0; n < 2; n++) {
      const [angle, away] = [random() * 6.283, Math.sqrt(random()) * spread * 0.7]
      const [x, z] = [gx + Math.cos(angle) * away, gz + Math.sin(angle) * away]
      const y = floorAt(x, z)
      const kind = grand[(i + n * 2) % grand.length]
      const { size, height } = kinds[kind]
      const scale = Math.min(size * (2.5 + random()), (-3 - y) / height)
      const crowded = giants.some((other) => Math.hypot(x - other.x, z - other.z) < 9)
      if (scale < size * 2 || crowded || inLane(x, z) || Math.hypot(x - CITY.x, z - CITY.z) < 25) continue
      giants.push({ x, z, clear: scale * 0.4 })
      put(kind, x, y, z, scale, true)
    }
  })

  kinds.forEach(({ count, size, height }, kind) => {
    for (let i = 0; i < count; i++) {
      let [x, y, z, garden] = [0, 0, 0, 0]
      do {
        garden = Math.floor(random() ** 1.35 * gardens.length)
        const [gx, gz, spread] = gardens[garden]
        const [angle, away] = [random() * 6.283, Math.sqrt(random()) * spread]
        x = gx + Math.cos(angle) * away
        z = gz + Math.sin(angle) * away
        y = floorAt(x, z)
      } while (
        y > -3 || Math.hypot(x - CITY.x, z - CITY.z) < 21
        // Each garden goes without three kinds, a different three each time. It gives them character and saves drawing.
        || garden > 0 && (kind + garden * 3) % kinds.length < 3
        || giants.some((giant) => Math.hypot(x - giant.x, z - giant.z) < giant.clear)
      )
      // Mostly small, now and then twice the size.
      put(kind, x, y, z, Math.min(size * (0.5 + random() ** 1.7 * 1.2), Math.max(0.4, (-1.5 - y) / height)))
    }
  })
  return kinds.flatMap(({ geometry, material }, kind) => plant(scene, geometry, material, planted[kind]))
}

/** grass plants the meadows. */
export function grass(scene: Scene, random: () => number): InstancedMesh[] {
  const blade = new PlaneGeometry(0.17, 1, 1, 5).translate(0, 0.5, 0)
  const points = blade.getAttribute('position') as BufferAttribute
  for (let i = 0; i < points.count; i++) {
    const y = points.getY(i)
    points.setXYZ(i, points.getX(i) * (1 - y * y * 0.92), y, y * y * 0.25)
  }
  // Light the blades from above, so whole meadows read as one bright lawn.
  const normals = blade.getAttribute('normal') as BufferAttribute
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0)
  const material = swaying(new MeshStandardMaterial({ roughness: 0.45, side: DoubleSide }), 0.22)
  const count = 8000
  const plants: Plant[] = []
  const turn = new Quaternion()
  const [dark, light] = [new Color('#2fa80c'), new Color('#c4f53a')]
  const meadows = Array.from({ length: 26 }, (_, i) => {
    const [angle, away] = [random() * 6.283, i < 6 ? 8 + i * 5 : 40 + random() * 140]
    return [Math.cos(angle) * away, Math.sin(angle) * away, 4 + random() * 6] as const
  })
  for (let i = 0; i < count; i++) {
    const [mx, mz, spread] = meadows[i % meadows.length]
    const [angle, away] = [random() * 6.283, Math.sqrt(random()) * spread]
    const [x, z] = [mx + Math.cos(angle) * away, mz + Math.sin(angle) * away]
    const y = floorAt(x, z)
    const height = (0.8 + random() * 1.5) * (1.1 - away / spread * 0.6)
    turn.setFromAxisAngle(UP, random() * 6.283)
    plants.push({
      matrix: new Matrix4().compose(new Vector3(x, y - 0.05, z), turn, new Vector3(1 + random() * 0.5, height, 1)),
      color: dark.clone().lerp(light, random()),
    })
  }
  return plant(scene, blade, material, plants)
}

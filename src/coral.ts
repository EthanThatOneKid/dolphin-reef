import {
  BufferAttribute, Color, CylinderGeometry, DoubleSide, InstancedMesh, LatheGeometry, Matrix4, MeshStandardMaterial, PlaneGeometry,
  Quaternion, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Material, type Scene,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { CITY, floorAt } from '@/ground'
import type { Solids } from '@/solids'
import { sea } from '@/water'

const UP = new Vector3(0, 1, 0)

/** limb is a tapered stick with a round end, from one point to another. */
function limb(from: Vector3, to: Vector3, thick: number, thin: number) {
  const along = new Vector3().subVectors(to, from)
  const length = along.length()
  const turn = new Quaternion().setFromUnitVectors(UP, along.normalize())
  const stick = new CylinderGeometry(thin, thick, length, 5, 1, true).translate(0, length / 2, 0)
  const tip = new SphereGeometry(thin, 5, 3).translate(0, length, 0)
  return [stick, tip].map((part) => part.applyQuaternion(turn).translate(from.x, from.y, from.z))
}

function branching(random: () => number) {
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
  return mergeGeometries(parts)
}

function brain() {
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
  return geometry
}

function tubes(random: () => number) {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 7; i++) {
    const [height, width, angle] = [0.7 + random() * 1.5, 0.15 + random() * 0.1, i * 2.4]
    const outline = [[0.6, 0], [0.8, 0.3], [1, 0.75], [1.18, 0.96], [1.12, 1], [0.86, 0.96], [0.72, 0.5]]
    parts.push(new LatheGeometry(outline.map(([r, y]) => new Vector2(r * width, y * height)), 14)
      .rotateX((random() - 0.5) * 0.4).rotateZ((random() - 0.5) * 0.4)
      .translate(Math.cos(angle) * 0.13 * i ** 0.7, 0, Math.sin(angle) * 0.13 * i ** 0.7))
  }
  return mergeGeometries(parts)
}

function tables(random: () => number) {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 3; i++) {
    const [y, r] = [0.5 + i * 0.42, 1.15 - i * 0.24]
    const outline = [[0.09, y - 0.5], [0.12, y - 0.12], [r * 0.7, y - 0.03], [r, y + 0.05], [r * 0.98, y + 0.1], [0, y + 0.03]]
    parts.push(new LatheGeometry(outline.map(([x, h]) => new Vector2(x, h)), 24).translate((random() - 0.5) * 0.7, 0, (random() - 0.5) * 0.7))
  }
  return mergeGeometries(parts)
}

function anemone() {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 46; i++) {
    const [angle, r] = [i * 2.39996, Math.sqrt(i / 46)]
    const root = new Vector3(Math.cos(angle) * r * 0.45, 0, Math.sin(angle) * r * 0.45)
    const tip = new Vector3(Math.cos(angle) * r * 1.05, 0.95 - r * 0.45, Math.sin(angle) * r * 1.05)
    parts.push(...limb(root, tip, 0.055, 0.075))
  }
  return mergeGeometries(parts)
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

/** corals plants the reef's gardens, and makes the big ones solid. */
export function corals(scene: Scene, random: () => number, solids: Solids): InstancedMesh[] {
  const gel = (extra = {}) => new MeshStandardMaterial({ roughness: 0.25, envMapIntensity: 0.9, side: DoubleSide, ...extra })
  const kinds: [BufferGeometry, MeshStandardMaterial, number, number][] = [
    [branching(random), gel(), 260, 1.5], [brain(), gel({ roughness: 0.4 }), 130, 1.35], [tubes(random), gel(), 190, 1.5],
    [tables(random), gel(), 130, 1.7], [anemone(), swaying(gel(), 0.12), 170, 1.05],
  ]
  // Corals grow in gardens, thickest near the start.
  const gardens = Array.from({ length: 34 }, (_, i) => {
    const [angle, away] = [random() * 6.283, i < 9 ? 6 + i * 4 : 45 + random() * 145]
    return [Math.cos(angle) * away, Math.sin(angle) * away, 5 + random() * 9] as const
  })
  const turn = new Quaternion()
  return kinds.flatMap(([geometry, material, count, size], kind) => {
    const plants: Plant[] = []
    for (let i = 0; i < count; i++) {
      let [x, y, z] = [0, 0, 0]
      do {
        const [gx, gz, spread] = gardens[Math.floor(random() ** 1.35 * gardens.length)]
        const [angle, away] = [random() * 6.283, Math.sqrt(random()) * spread]
        x = gx + Math.cos(angle) * away
        z = gz + Math.sin(angle) * away
        y = floorAt(x, z)
      } while (y > -3 || Math.hypot(x - CITY.x, z - CITY.z) < 21)
      const scale = size * (0.6 + random() * 1.1)
      turn.setFromAxisAngle(UP, random() * 6.283)
      plants.push({
        matrix: new Matrix4().compose(new Vector3(x, y - 0.1 * scale, z), turn, new Vector3(scale, scale, scale)),
        color: new Color(GEL_COLORS[(Math.floor(random() * 4) + kind * 2) % GEL_COLORS.length]),
      })
    }
    return plant(scene, geometry, material, plants)
  })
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

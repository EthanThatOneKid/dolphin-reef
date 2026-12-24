import {
  Color, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
  type BufferAttribute, type BufferGeometry, type Material, type Scene,
} from 'three'
import {
  anemone, brain, branching, fan, feathers, flower, pillars, star, tables, trumpet, tubes, UP, type Shape,
} from '@/coral-shapes'
import { barrel, bubbles, elkhorn, lettuce, organ, shelves, whips } from '@/coral-variants'
import { CITY, floorAt, seeded } from '@/ground'
import { simpler } from '@/lod'
import type { Solids } from '@/solids'
import { sea } from '@/water'

// The animals are modelled with these too.
export { painted, sheet } from '@/coral-shapes'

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
/** Regions further off than this are drawn with fewer triangles. */
const PLAIN = 32
/** Past this the water hides plants almost completely. */
export const PLANT_RANGE = 105

/** plant draws many copies of one shape, split into regions so that only those in view cost anything. */
function plant(scene: Scene, geometry: BufferGeometry, material: Material, plants: readonly Plant[]): InstancedMesh[] {
  const far = simpler(geometry, 0.3)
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
    shapes.set(mesh, { near: geometry, far })
    scene.add(mesh)
    return mesh
  })
}

/** The full and the simpler shape of every region. */
const shapes = new WeakMap<InstancedMesh, { near: BufferGeometry; far: BufferGeometry }>()

/** showPlants hides the regions that are out of sight, and draws the ones a long way off with fewer triangles. */
export function showPlants(regions: readonly InstancedMesh[], viewer: Vector3) {
  for (const mesh of regions) {
    const { center, radius } = mesh.boundingSphere!
    const away = center.distanceTo(viewer) - radius
    mesh.visible = away < PLANT_RANGE
    const { near, far } = shapes.get(mesh)!
    mesh.geometry = away > PLAIN ? far : near
  }
}

const GEL_COLORS = ['#ff2f92', '#ff6b1a', '#ffb400', '#a02bff', '#19c9ff', '#7be000', '#ff4f6d', '#ff86d0']
/** Copies of a painted coral only shift its colours, so both tones survive. */
const TINTS = ['#ffffff', '#ffc46b', '#a8d4ff', '#d2ffa0', '#ffb0e4']
/** Lace is too thin to carry the darker mixes. */
const FAN_TINTS = ['#ffffff', '#ffc46b', '#ffd9a0', '#dcc8ff']
/** Pipes are red in life, and strong mixes would turn them brown. */
const ORGAN_TINTS = ['#ffffff', '#ffd0e8']
const PEARL_TINTS = ['#ffffff', '#ffe9b0', '#ffc4ee', '#c4e4ff']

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
  // The variants have their own numbers, so adding one leaves the gardens where they were.
  const own = seeded(1998)
  const kinds: Kind[] = [
    { ...branching(random), material: gel(), count: 78, size: 1.5, height: 1.3, colors: gels(0), grand: true },
    { ...tables(random), material: gel(), count: 55, size: 1.45, height: 1.45, colors: gels(6) },
    { ...trumpet(), material: toned(), count: 55, size: 1.3, height: 1.7, colors: TINTS, grand: true },
    { ...brain(), material: gel({ roughness: 0.4 }), count: 50, size: 1.3, height: 0.72, colors: gels(2), grand: true },
    { ...fan(random), material: toned(), count: 60, size: 1.5, height: 1.5, colors: FAN_TINTS, grand: true },
    { ...tubes(random), material: gel(), count: 56, size: 1.5, height: 2.2, colors: gels(4) },
    { ...pillars(random), material: toned(), count: 46, size: 1.1, height: 2.7, colors: TINTS, grand: true },
    { ...anemone(), material: swaying(gel(), 0.12), count: 50, size: 1.05, height: 1, colors: gels(0) },
    { ...flower(), material: swaying(toned(), 0.12), count: 84, size: 1.2, height: 0.7, colors: TINTS },
    { ...feathers(random), material: swaying(toned(), 0.07), count: 74, size: 1.4, height: 1.9, colors: TINTS },
    { ...star(), material: toned(), count: 74, size: 0.6, height: 0.3, colors: TINTS, flat: true },
    { ...elkhorn(own), material: toned(), count: 54, size: 1.5, height: 1.9, colors: TINTS, grand: true },
    { ...shelves(own), material: toned(), count: 55, size: 1.35, height: 1.9, colors: TINTS },
    { ...organ(own), material: toned(), count: 42, size: 1.2, height: 1.15, colors: ORGAN_TINTS },
    { ...lettuce(own), material: toned(), count: 55, size: 1.2, height: 1.05, colors: TINTS },
    { ...bubbles(own), material: toned(), count: 46, size: 1.1, height: 0.9, colors: PEARL_TINTS },
    { ...whips(own), material: swaying(toned(), 0.03), count: 64, size: 1.4, height: 3, colors: TINTS },
    { ...barrel(own), material: toned(), count: 46, size: 1.4, height: 1.5, colors: TINTS, grand: true },
  ]
  // Corals grow in gardens, thickest near the start.
  const gardens = Array.from({ length: 34 }, (_, i) => {
    const [angle, away] = [random() * 6.283, i < 9 ? 6 + i * 4 : 45 + random() * 145]
    return [Math.cos(angle) * away, Math.sin(angle) * away, 5 + random() * 9] as const
  })
  // Neighbours share a theme, since each kind costs one call for every region it grows in. West and east of the start
  // have different ones, so the first swim shows nearly all of the kinds.
  const themes = gardens.map(([x, z]) => {
    return Math.abs(Math.floor(x / REGION / 2) * 4 + Math.round(z / REGION / 2) * 5) % kinds.length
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
      let [x, y, z, garden, tries] = [0, 0, 0, 0, 0]
      do {
        garden = Math.floor(random() ** 1.35 * gardens.length)
        const [gx, gz, spread] = gardens[garden]
        const [angle, away] = [random() * 6.283, Math.sqrt(random()) * spread]
        x = gx + Math.cos(angle) * away
        z = gz + Math.sin(angle) * away
        y = floorAt(x, z)
      } while (
        ++tries < 2000 && (
          y > -3 || Math.hypot(x - CITY.x, z - CITY.z) < 21
          // Each garden grows eight of the kinds, a different eight each time. It gives them character and saves drawing.
          // In some worlds no garden that suits a kind has room for it. Then any garden will do.
          || tries < 400 && (kind * 5 + themes[garden]) % kinds.length >= 8
          || giants.some((giant) => Math.hypot(x - giant.x, z - giant.z) < giant.clear)
        )
      )
      if (tries >= 2000) continue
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

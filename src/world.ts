import {
  BoxGeometry, BufferAttribute, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry,
  SRGBColorSpace, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Material, type Scene,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { newGlass, sea, type Pearl } from '@/water'

const UP = new Vector3(0, 1, 0)

/** seeded gives the same "random" numbers every time, so the reef is always the same reef. */
export function seeded(seed: number): () => number {
  return () => {
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

function hash(x: number, z: number) {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function noise(x: number, z: number) {
  const [ix, iz] = [Math.floor(x), Math.floor(z)]
  const [fx, fz] = [x - ix, z - iz]
  const [u, v] = [fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)]
  const near = hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u
  const far = hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u
  return near * (1 - v) + far * v
}

// Hills that break the surface: x, z, height above the sea bed, width.
const ISLANDS = [[-95, 95, 42, 30], [120, 60, 39, 25], [70, -125, 44, 32], [-125, -70, 38, 24]] as const
const CITY = new Vector3(48, 0, 62)

/** floorAt is the height of the ground. The water's surface is 0. */
export function floorAt(x: number, z: number): number {
  let y = -24 + noise(x * 0.017 + 9, z * 0.017) * 13 + noise(x * 0.06, z * 0.06 + 4) * 3.4 + noise(x * 0.21, z * 0.21) * 0.8 - 8
  // A shallow garden to start in.
  y += 7 * Math.exp(-(x * x + (z - 6) ** 2) / 1400)
  for (const [ix, iz, height, width] of ISLANDS) y += height * Math.exp(-((x - ix) ** 2 + (z - iz) ** 2) / (width * width))
  // Level ground under the city.
  const city = Math.exp(-((x - CITY.x) ** 2 + (z - CITY.z) ** 2) / 700)
  y += (-24 - y) * Math.min(1, city * 1.5)
  return y - Math.max(0, Math.hypot(x, z) - 215) * 0.35
}

function terrain() {
  const geometry = new PlaneGeometry(640, 640, 180, 180).rotateX(-Math.PI / 2)
  const points = geometry.getAttribute('position') as BufferAttribute
  const colors = new Float32Array(points.count * 3)
  const [sand, pale, rock, grass, lime] = ['#f3e6b8', '#fffbe6', '#6fae9f', '#3fae12', '#a4e02c'].map((hex) => new Color(hex))
  const color = new Color()
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i), points.getZ(i)]
    const y = floorAt(x, z)
    points.setY(i, y)
    const patch = noise(x * 0.08 + 40, z * 0.08)
    color.copy(sand).lerp(pale, patch)
    if (y < -3) color.lerp(rock, Math.min(1, Math.max(0, noise(x * 0.05, z * 0.05 + 70) * 3 - 1.45)) * 0.75)
    if (y > 1.1) color.copy(grass).lerp(lime, patch)
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 }))
}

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
const PLANT_RANGE = 105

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

function corals(scene: Scene, random: () => number): InstancedMesh[] {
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

function grass(scene: Scene, random: () => number): InstancedMesh[] {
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

/** facade paints a glass curtain wall: sky gradient, panes and a hard diagonal glare. */
function facade() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const pen = canvas.getContext('2d')!
  const sky = pen.createLinearGradient(0, 0, 0, 256)
  for (const [at, color] of [[0, '#e8fdff'], [0.45, '#6fd3f7'], [0.5, '#1d93dc'], [1, '#7fe9f2']] as const) sky.addColorStop(at, color)
  pen.fillStyle = sky
  pen.fillRect(0, 0, 256, 256)
  pen.fillStyle = 'rgb(255 255 255 / .35)'
  pen.beginPath()
  for (const [x, y] of [[40, 0], [130, 0], [20, 256], [-70, 256]]) pen.lineTo(x, y)
  pen.fill()
  pen.strokeStyle = 'rgb(255 255 255 / .8)'
  pen.lineWidth = 3
  for (let i = 0; i <= 256; i += 32) {
    pen.strokeRect(i, -4, 32, 264)
    pen.strokeRect(-4, i, 264, 32)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

type Kit = { glass: Material; tower: Material; white: Material; lawn: Material; leaf: Material; spinners: Group[] }

function newKit(): Kit {
  const map = facade()
  return {
    glass: newGlass(),
    tower: new MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.35 }),
    white: new MeshStandardMaterial({ color: '#ffffff', roughness: 0.25 }),
    lawn: new MeshStandardMaterial({ color: '#63cf17', roughness: 0.6 }),
    leaf: new MeshStandardMaterial({ color: '#39b814', roughness: 0.4 }),
    spinners: [],
  }
}

function tower(kit: Kit, width: number, height: number, round: boolean) {
  const group = new Group()
  const shape = round ? new CylinderGeometry(width / 2, width / 2, height, 28) : new BoxGeometry(width, height, width)
  const uv = shape.getAttribute('uv') as BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (round ? 2 : 1), uv.getY(i) * height / 8)
  const main = new Mesh(shape, kit.tower)
  main.position.y = height / 2
  const top = new Mesh(round ? new SphereGeometry(width / 2, 28, 12, 0, 6.283, 0, 1.571) : new BoxGeometry(width * 1.06, 0.25, width * 1.06), kit.white)
  top.position.y = height
  group.add(main, top)
  return group
}

function turbine(kit: Kit, height: number) {
  const group = new Group()
  const mast = new Mesh(new CylinderGeometry(height * 0.013, height * 0.026, height, 10).translate(0, height / 2, 0), kit.white)
  const rotor = new Group()
  rotor.position.set(0, height, height * 0.045)
  for (let i = 0; i < 3; i++) {
    const blade = new Mesh(new ConeGeometry(height * 0.03, height * 0.5, 6).scale(1, 1, 0.3).translate(0, height * 0.26, 0), kit.white)
    blade.rotation.z = i * 2.0944
    rotor.add(blade)
  }
  rotor.add(new Mesh(new SphereGeometry(height * 0.035, 12, 8), kit.white))
  kit.spinners.push(rotor)
  group.add(mast, rotor)
  return group
}

function tree(kit: Kit, height: number) {
  const group = new Group()
  group.add(new Mesh(new CylinderGeometry(height * 0.04, height * 0.07, height * 0.5, 8).translate(0, height * 0.25, 0), kit.white))
  for (const [x, y, z, r] of [[0, 0.72, 0, 0.3], [0.2, 0.58, 0.08, 0.22], [-0.2, 0.6, -0.06, 0.23]]) {
    group.add(new Mesh(new SphereGeometry(r * height, 16, 12).translate(x * height, y * height, z * height), kit.leaf))
  }
  return group
}

/** bubbleWorld is a little green hill, with something on it, floating inside a giant bubble. */
function bubbleWorld(kit: Kit, radius: number, kind: number) {
  const group = new Group()
  group.add(new Mesh(new SphereGeometry(radius * 0.8, 36, 14, 0, 6.283, 0, 1.0).translate(0, -radius * 0.82, 0), kit.lawn))
  const ground = -radius * 0.05
  const place = (item: Group, x: number, z: number) => {
    item.position.set(x * radius, ground - Math.hypot(x, z) * radius * 0.35, z * radius)
    group.add(item)
  }
  if (kind === 0) {
    place(turbine(kit, radius * 0.55), 0, 0)
    place(tree(kit, radius * 0.3), 0.34, 0.2)
    place(tree(kit, radius * 0.24), -0.36, 0.1)
  } else if (kind === 1) {
    place(tower(kit, radius * 0.16, radius * 0.62, true), 0, 0)
    place(tower(kit, radius * 0.14, radius * 0.42, false), 0.24, 0.05)
    place(tower(kit, radius * 0.13, radius * 0.34, true), -0.22, 0.08)
    place(tree(kit, radius * 0.2), 0.05, 0.36)
  } else {
    place(tree(kit, radius * 0.66), 0, 0)
    place(tree(kit, radius * 0.25), 0.4, 0.12)
  }
  const glass = new Mesh(new SphereGeometry(radius, 48, 32), kit.glass)
  glass.renderOrder = 2
  group.add(glass)
  return group
}

function balloon(kit: Kit, stripe: string) {
  const group = new Group()
  const outline = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14
    return new Vector2(Math.max(0.01, Math.sin(Math.PI * t ** 0.72) * 3.4 + (1 - t) * 0.6), t * 8)
  })
  const skin = new LatheGeometry(outline, 32)
  const colors = new Float32Array(skin.getAttribute('position').count * 3)
  const [a, b] = [new Color(stripe), new Color('#ffffff')]
  for (let i = 0; i < colors.length / 3; i++) (Math.floor(i / 15 / 2) % 2 ? a : b).toArray(colors, i * 3)
  skin.setAttribute('color', new BufferAttribute(colors, 3))
  group.add(new Mesh(skin, new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: DoubleSide })))
  group.add(new Mesh(new CapsuleGeometry(0.55, 0.4, 4, 12).translate(0, -1.6, 0), kit.white))
  return group
}

/** World is everything that stays put, plus the few things that turn or bob in place. */
export class World {
  pearls: Pearl[] = []
  #kit = newKit()
  #plants: InstancedMesh[]
  #floating: { group: Group; y: number }[] = []

  constructor(scene: Scene, random: () => number) {
    scene.add(terrain())
    this.#plants = [...corals(scene, random), ...grass(scene, random)]
    this.#city(scene, random)
    this.#islands(scene, random)
    // The first bubble world hangs in view of the start.
    const spots = [[-20, -8, 26, 6.5, 0], [30, -11, -30, 6, 2], [-62, -11, -18, 8, 1], [8, -10, 112, 8, 2], [-30, -10, -105, 7, 0], [150, -11, -30, 9, 1]]
    for (const [x, y, z, radius, kind] of spots) this.#float(scene, bubbleWorld(this.#kit, radius, kind), x, Math.max(y, floorAt(x, z) + radius + 1), z)
    for (const [x, y, z, stripe] of [[-55, 34, 150, '#ff7a00'], [70, 44, 170, '#19b5f5'], [130, 38, -60, '#7bd600']] as const) {
      this.#float(scene, balloon(this.#kit, stripe), x, y, z)
    }
    this.#arches(scene, random)
    this.#layPearls(random)
  }

  #float(scene: Scene, group: Group, x: number, y: number, z: number) {
    group.position.set(x, y, z)
    scene.add(group)
    this.#floating.push({ group, y })
  }

  #city(scene: Scene, random: () => number) {
    const ground = floorAt(CITY.x, CITY.z)
    const city = new Group()
    for (let i = 0; i < 13; i++) {
      const [angle, away] = [i * 2.4, Math.sqrt(i) * 3.1]
      const item = tower(this.#kit, 2 + random() * 1.4, (14 - away * 0.8) * (0.75 + random() * 0.35), i % 3 !== 1)
      item.position.set(Math.cos(angle) * away, 0, Math.sin(angle) * away)
      item.rotation.y = random() * 1.5
      city.add(item)
    }
    const lawn = new Mesh(new CylinderGeometry(15.5, 16.5, 1, 48), this.#kit.lawn)
    const dome = new Mesh(new SphereGeometry(17, 64, 32, 0, 6.283, 0, 1.62), this.#kit.glass)
    dome.renderOrder = 2
    city.add(lawn, dome)
    city.position.set(CITY.x, ground, CITY.z)
    scene.add(city)
  }

  #islands(scene: Scene, random: () => number) {
    ISLANDS.forEach(([ix, iz, , width], n) => {
      const top = floorAt(ix, iz)
      for (let i = 0; i < 9; i++) {
        const [angle, away] = [i * 2.4 + n, Math.sqrt(i / 9) * width * 0.5]
        const [x, z] = [ix + Math.cos(angle) * away, iz + Math.sin(angle) * away]
        const y = floorAt(x, z)
        if (y < 1.5) continue
        const item = i === 0 || i === 4 ? turbine(this.#kit, 13 + random() * 6)
          : n % 2 === 0 && i < 7 ? tower(this.#kit, 3, 9 + random() * 12, i % 2 === 0) : tree(this.#kit, 4 + random() * 3)
        item.position.set(x, Math.min(y, top) - 0.4, z)
        // Turbines face the middle of the reef.
        item.rotation.y = Math.atan2(-ix, -iz)
        scene.add(item)
      }
    })
  }

  #arches(scene: Scene, random: () => number) {
    const material = new MeshStandardMaterial({ color: '#8fd0c0', roughness: 0.7 })
    for (const [x, z] of [[0, 24], [-42, 40], [35, -70], [-70, -60], [95, 5]]) {
      const geometry = mergeVertices(new TorusGeometry(6, 1.5, 18, 60, Math.PI).deleteAttribute('uv').deleteAttribute('normal'))
      const points = geometry.getAttribute('position') as BufferAttribute
      for (let i = 0; i < points.count; i++) {
        const [px, py, pz] = [points.getX(i), points.getY(i), points.getZ(i)]
        const swell = 1 + (noise(px * 0.55 + x, py * 0.55 + pz * 0.4) - 0.5) * 0.34
        points.setXYZ(i, px * swell, py * swell - 0.6, pz * (swell + 0.35))
      }
      geometry.computeVertexNormals()
      const arch = new Mesh(geometry, material)
      arch.position.set(x, floorAt(x, z), z)
      arch.rotation.y = x === 0 ? 0 : random() * 3
      scene.add(arch)
    }
  }

  /** Pearls lie along curves. Every third one arcs through the air. */
  #layPearls(random: () => number) {
    const starts = [[0, 0, 0], [-14, 34, -0.7], [22, 24, 0.6]]
    for (let trail = 0; trail < 12; trail++) {
      const [angle, away] = [trail * 2.4, 40 + trail * 11]
      const [x0, z0, way] = starts[trail] ?? [Math.cos(angle) * away, Math.sin(angle) * away, random() * 6.283]
      const curl = (random() - 0.5) * 0.35
      const leap = trail % 3 === 1
      let [x, z, heading] = [x0, z0, way]
      for (let i = 0; i < 5; i++) {
        const ground = floorAt(x, z)
        const deep = Math.min(-2.5, Math.max(ground + 2.6, -8 + Math.sin(i * 0.9 + trail) * 2.2))
        const y = leap && ground < -5 ? [-1.8, 1.6, 2.8, 1.6, -1.8][i] : deep
        // Skip the few that would land on a beach.
        if (ground < -4) this.pearls.push({ x, y, z, taken: false })
        heading += curl
        x += Math.sin(heading) * (leap ? 2.9 : 4.5)
        z += Math.cos(heading) * (leap ? 2.9 : 4.5)
      }
    }
  }

  update(viewer: Vector3, dt: number) {
    for (const mesh of this.#plants) {
      const { center, radius } = mesh.boundingSphere!
      mesh.visible = center.distanceTo(viewer) - radius < PLANT_RANGE
    }
    for (const rotor of this.#kit.spinners) rotor.rotation.z -= dt * 1.4
    this.#floating.forEach(({ group, y }, i) => {
      group.position.y = y + Math.sin(sea.time.value * 0.5 + i * 1.7) * 0.6
      group.rotation.y += dt * 0.05
    })
  }
}

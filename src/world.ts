import {
  BoxGeometry, BufferAttribute, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group,
  LatheGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
  type DataTexture, type InstancedMesh, type Material, type Scene,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { corals, grass, showPlants } from '@/coral'
import { CITY, floorAt, ISLANDS, landMap, newTerrain, noise } from '@/ground'
import { isOpen, type HoopSpot } from '@/hoops'
import { bubbles, place } from '@/layout'
import type { Solid, Solids } from '@/solids'
import { newGlass, sea, type Pearl } from '@/water'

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
  hoops: HoopSpot[] = []
  /** How high the ground is everywhere. */
  land: DataTexture
  #kit = newKit()
  #plants: InstancedMesh[]
  #floating: { group: Group; y: number; shell?: Solid }[] = []

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const terrain = newTerrain()
    this.land = landMap(terrain)
    scene.add(terrain)
    this.#plants = [...corals(scene, random, solids), ...grass(scene, random)]
    this.#city(scene, random, solids)
    this.#islands(scene, random, solids)
    for (const [x, y, z, radius, kind] of bubbles) {
      const height = Math.max(y, floorAt(x, z) + radius + 1)
      this.#float(scene, bubbleWorld(this.#kit, radius, kind), x, height, z, solids.ball(x, height, z, radius))
    }
    for (const [x, y, z, stripe] of [[-55, 34, 150, '#ff7a00'], [70, 44, 170, '#19b5f5'], [130, 38, -60, '#7bd600']] as const) {
      this.#float(scene, balloon(this.#kit, stripe), x, y, z)
    }
    this.#arches(scene, random, solids)
    // Last, so that they can keep clear of everything solid.
    this.#layPearls(random, solids)
    this.#hangHoops(random, solids)
  }

  #float(scene: Scene, group: Group, x: number, y: number, z: number, shell?: Solid) {
    group.position.set(x, y, z)
    scene.add(group)
    this.#floating.push({ group, y, shell })
  }

  #city(scene: Scene, random: () => number, solids: Solids) {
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
    solids.ball(CITY.x, ground, CITY.z, 17)
    scene.add(city)
  }

  #islands(scene: Scene, random: () => number, solids: Solids) {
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
        solids.add({ a: { x, y, z }, b: { x, y: y + 9, z }, radius: 0.9 })
        // Turbines face the middle of the reef.
        item.rotation.y = Math.atan2(-ix, -iz)
        scene.add(item)
      }
    })
  }

  #arches(scene: Scene, random: () => number, solids: Solids) {
    const material = new MeshStandardMaterial({ color: '#8fd0c0', roughness: 0.7 })
    // The first stands across the first swim.
    const others = [[-42, 40], [35, -70], [-70, -60], [95, 5]].map(([x, z]) => place(x, z, 9, 9))
    for (const [x, z] of [[0, 24], ...others]) {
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
      // The rock is a chain of capsules that follows the same lumps as the shape above.
      arch.updateMatrixWorld()
      const spine = Array.from({ length: 13 }, (_, i) => {
        const [px, py] = [Math.cos(i / 12 * Math.PI) * 6, Math.sin(i / 12 * Math.PI) * 6]
        const swell = 1 + (noise(px * 0.55 + x, py * 0.55) - 0.5) * 0.34
        return arch.localToWorld(new Vector3(px * swell, py * swell - 0.6, 0))
      })
      for (let i = 1; i < spine.length; i++) solids.add({ a: spine[i - 1], b: spine[i], radius: 1.45 })
    }
  }

  /** Pearls lie along curves. Every third one arcs through the air. */
  #layPearls(random: () => number, solids: Solids) {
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
        let y = leap && ground < -5 ? [-1.8, 1.6, 2.8, 1.6, -1.8][i] : deep
        // A hoop round the top of each arc, and round the middle of some of the trails below.
        const hooped = i === 2 && ground < -7 && (leap || trail % 3 === 0 && trail > 0)
        // Go over whatever is in the way, such as the glass dome of the city.
        while (y < -2 && !(hooped ? isOpen({ x, y, z, yaw: heading }, solids) : !solids.push({ x, y, z }, 1))) y += 0.25
        // Out of the water if need be. A pearl inside something could never be taken.
        while (y < 6 && solids.push({ x, y, z }, 1)) y += 0.25
        // Skip the few that would land on a beach.
        if (ground < -4) this.pearls.push({ x, y, z, taken: false })
        const hoop = { x, y: leap ? 3.1 : y, z, yaw: heading }
        if (hooped && isOpen(hoop, solids)) this.hoops.push(hoop)
        heading += curl
        x += Math.sin(heading) * (leap ? 2.9 : 4.5)
        z += Math.cos(heading) * (leap ? 2.9 : 4.5)
      }
    }
  }

  /** More hoops over open water. The gold ones hang too high for a leap without momentum. */
  #hangHoops(random: () => number, solids: Solids) {
    for (let i = 0; i < 12; i++) {
      const [angle, away] = [i * 2.4 + 0.7, 28 + i * 12]
      const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away]
      // Leave room to dive back in on both sides.
      const yaw = random() * 6.283
      const clear = [-9, 0, 9].every((step) => floorAt(x + Math.sin(yaw) * step, z + Math.cos(yaw) * step) < -7)
      const hoop = { x, y: i % 3 === 2 ? 10.5 : 3.4, z, yaw }
      if (clear && isOpen(hoop, solids)) this.hoops.push(hoop)
    }
  }

  update(viewer: Vector3, dt: number) {
    showPlants(this.#plants, viewer)
    for (const rotor of this.#kit.spinners) rotor.rotation.z -= dt * 1.4
    this.#floating.forEach(({ group, y, shell }, i) => {
      group.position.y = y + Math.sin(sea.time.value * 0.5 + i * 1.7) * 0.6
      if (shell) shell.a.y = shell.b.y = group.position.y
      group.rotation.y += dt * 0.05
    })
  }
}

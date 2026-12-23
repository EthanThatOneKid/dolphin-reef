import {
  BufferAttribute, Color, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3,
  type BufferGeometry, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sea } from '@/water'

type Paint = (z: number, y: number) => string

// Reef fish, painted by position: z runs from -1 (tail) to 1 (nose), y from -1 to 1.
const KINDS: readonly { paint: Paint; tall: number; size: number }[] = [
  { tall: 0.42, size: 0.5, paint: (z) => [0.55, 0.02, -0.52].some((at) => Math.abs(z - at) < 0.1) ? '#ffffff' : '#ff6a00' },
  { tall: 0.62, size: 0.6, paint: (z) => z < -0.62 ? '#ffffff' : '#ffe100' },
  { tall: 0.5, size: 0.62, paint: (z, y) => z < -0.66 ? '#ffe000' : y > 0.2 - z * 0.35 && z < 0.5 ? '#0a1c78' : '#1673ff' },
  { tall: 0.38, size: 0.42, paint: (z, y) => y > 0 ? '#ff3fa8' : z > -0.2 ? '#ffd34d' : '#ff8f3a' },
]
const SCHOOLS = 4
const EACH = 16

function fishShape(paint: Paint, tall: number): BufferGeometry {
  const geometry = new SphereGeometry(1, 22, 26).rotateX(Math.PI / 2)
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
      const eye = new SphereGeometry(size, 12, 8).deleteAttribute('uv').translate(side * out, 0.2 * tall, 0.68)
      const paints = new Float32Array(eye.getAttribute('position').count * 3)
      for (let i = 0; i < paints.length; i += 3) color.set(hex).toArray(paints, i)
      parts.push(eye.setAttribute('color', new BufferAttribute(paints, 3)))
    }
  }
  return mergeGeometries(parts)
}

type Member = { angle: number; radius: number; height: number; lag: number; dodge: Vector3 }
type School = { center: Vector3; radius: number; speed: number; start: number; members: Member[] }

/** Fish swims the schools round the reef. They scatter from the dolphin. */
export class Fish {
  #kinds: { mesh: InstancedMesh; schools: School[]; size: number }[] = []

  constructor(scene: Scene, random: () => number, floor: (x: number, z: number) => number) {
    for (const { paint, tall, size } of KINDS) {
      const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, envMapIntensity: 0.8 })
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = sea.time
        shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          float back = 0.6 - position.z;
          transformed.x += sin(uTime * 11.0 + position.z * 2.6 + float(gl_InstanceID) * 1.7) * 0.075 * back * back;`)
      }
      const mesh = new InstancedMesh(fishShape(paint, tall), material, SCHOOLS * EACH)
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
            angle: random() * 6.283, radius: random() * 2.8, height: (random() - 0.5) * 3, lag: (random() - 0.5) * 0.55, dodge: new Vector3(),
          })),
        }
      })
      scene.add(mesh)
      this.#kinds.push({ mesh, schools, size })
    }
  }

  #matrix = new Matrix4()
  #turn = new Quaternion()
  #euler = new Euler()
  #point = new Vector3()
  #scale = new Vector3()
  #away = new Vector3()

  update(dolphin: Vector3, floor: (x: number, z: number) => number, dt: number) {
    const t = sea.time.value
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
        this.#euler.set(0, Math.atan2(-Math.sin(along) * school.speed, Math.cos(along) * school.speed), 0)
        this.#turn.setFromEuler(this.#euler)
        this.#scale.setScalar(size * (0.8 + 0.4 * ((i * 7) % 10) / 10))
        mesh.setMatrixAt(n * EACH + i, this.#matrix.compose(this.#point, this.#turn, this.#scale))
      }))
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

import {
  BufferAttribute, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, SphereGeometry, Vector3,
  type BufferGeometry, type MeshStandardMaterial, type Scene,
} from 'three'
import { rod, sheet } from '@/coral-shapes'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { join, paint } from '@/life/anatomy'
import { between, ease } from '@/life/homes'
import { living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** How long one piece of a plant is. Plants hang from the surface in whole pieces, and the last goes into the sand. */
const PIECE = 5.5
/** The top of each plant lies this far under the surface. */
const TOP = 0.75
/** The middle of each forest, how far it reaches along x and z, and how many plants it has. */
export const FORESTS = [
  { x: -32, z: -5, wide: 13, deep: 9, plants: 22 }, { x: 34, z: 98, wide: 11, deep: 10, plants: 16 },
  { x: -75, z: -28, wide: 11, deep: 9, plants: 16 },
] as const
/** Past this the water hides kelp. */
const RANGE = 88

const [DEEP, GREEN, GOLD, LIGHT] = ['#24560f', '#4c9414', '#93ab1c', '#dcd84a']

/** frond is one blade with the gas bulb that holds it up. uv.x says how loose each point is, and uv.y its rhythm. */
function frond(parts: BufferGeometry[], root: Vector3, angle: number, long: number, rise: number, beat: number) {
  const [outX, outZ] = [Math.cos(angle), Math.sin(angle)]
  const blade = sheet(2, 3, (u, v, out) => {
    const side = (u - 0.5) * 2
    // Wide near the bulb and drawn out to a point, with a crease down the middle and a wavy edge.
    const wide = 0.33 * Math.sin(Math.PI * (0.1 + 0.88 * v ** 0.62)) * side
    const away = 0.2 + v * long
    const wave = Math.abs(side) * (Math.sin(v * 11 + side * 1.3) * 0.09 + 0.05)
    out.set(
      root.x + outX * away - outZ * wide, root.y + 0.12 + rise * v - v * v * long * 0.3 + wave,
      root.z + outZ * away + outX * wide,
    )
  })
  const loose = ({ x, z }: Vector3) => Math.min(1, Math.hypot(x - root.x, z - root.z) / long)
  parts.push(paint(blade, (point) => loose(point) > 0.75 ? LIGHT : loose(point) > 0.4 ? GOLD : GREEN))
  mark(blade, loose, beat)
  const bulb = new SphereGeometry(0.12, 4, 2).scale(1, 1.6, 1).rotateZ(-0.7 * outX).rotateX(0.7 * outZ)
    .translate(root.x + outX * 0.15, root.y + 0.08, root.z + outZ * 0.15)
  parts.push(paint(bulb, GOLD))
}

function mark(shape: BufferGeometry, loose: (point: Vector3) => number, beat: number) {
  const [points, marks, point] = [
    shape.getAttribute('position'), shape.getAttribute('uv') as BufferAttribute, new Vector3(),
  ]
  for (let i = 0; i < points.count; i++) marks.setXY(i, loose(point.fromBufferAttribute(points, i)), beat)
}

/** Light the blades mostly from above, whichever way they lie, so the forest glows instead of flickering. */
function lift(geometry: BufferGeometry) {
  const [normals, normal] = [geometry.getAttribute('normal') as BufferAttribute, new Vector3()]
  for (let i = 0; i < normals.count; i++) {
    normal.fromBufferAttribute(normals, i)
    normal.set(normal.x * 0.6, Math.abs(normal.y) * 0.6 + 0.7, normal.z * 0.6).normalize()
    normals.setXYZ(i, normal.x, normal.y, normal.z)
  }
  return geometry
}

/** The two stipes of a plant twist round each other. A whole turn per piece makes the pieces fit end to end. */
const twine = (y: number, side: number) => {
  const angle = y / PIECE * Math.PI * 2 + side * Math.PI
  return new Vector3(Math.cos(angle) * 0.1, y, Math.sin(angle) * 0.1)
}

/** middle is the piece that plants are mostly made of, and crown the topmost one, with fronds spread on the surface. */
function piece(crown: boolean): BufferGeometry {
  const parts: BufferGeometry[] = []
  const steps = 3
  for (const side of [0, 1]) {
    for (let i = 0; i < steps; i++) {
      parts.push(
        paint(rod(twine(PIECE * i / steps, side), twine(PIECE * (i + 1) / steps, side), 0.055, 0.055, 3), DEEP),
      )
    }
  }
  const count = crown ? 12 : 8
  for (let i = 0; i < count; i++) {
    const y = PIECE * (i + 0.5) / count
    const top = crown && i > 5
    // In the crown the fronds are long and lie nearly flat.
    const [long, rise] = top ? [2 + (i * 5 % 4) * 0.35, 0.55 + (PIECE - y) * 0.2] : [1.25 + (i * 3 % 4) * 0.16, 0.75]
    frond(parts, twine(y, i % 2), i * 2.39996, long, rise, i * 0.37 % 1)
  }
  return lift(join(parts))
}

/** holdfast is the knot of roots that grips the sea bed. */
function holdfast(): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const [angle, far] = [i * 1.047, 0.62 + (i * 5 % 3) * 0.14]
    const knee = new Vector3(Math.cos(angle) * far * 0.55, 0.32, Math.sin(angle) * far * 0.55)
    parts.push(paint(rod(new Vector3(0, 0.62, 0), knee, 0.11, 0.09, 3), '#8a7a1a'))
    const tip = new Vector3(Math.cos(angle + 0.25) * far, -0.2, Math.sin(angle + 0.25) * far)
    parts.push(paint(rod(knee, tip, 0.09, 0.04, 3), '#6a5a18'))
  }
  return join(parts)
}

// Mood: rhythm of the plant, how high the bottom of this piece is above the sea bed, how tall the plant is.
// The sway depends only on height, so the pieces of a plant stay joined. Pieces are turned but never scaled, so
// going from world to plant is only a turn back.
const SWAY = `
  float high = clamp((aMood.y + position.y) / aMood.z, 0.0, 1.0);
  float bend = high * high;
  float slow = uTime * 0.55 + aMood.x;
  float pushX = bend * (sin(slow) * 1.15 + sin(slow * 2.3 + high * 4.0) * 0.28 + 0.5);
  float pushZ = bend * (cos(slow * 0.8) * 0.85 + sin(slow * 1.9 + high * 5.0) * 0.24);
  float flap = uTime * 1.6 + uv.y * 6.2832 + aMood.x + aMood.y;
  transformed.y += uv.x * uv.x * sin(flap) * 0.2;
  float worldX = instanceMatrix[3].x + position.x + pushX;
  float worldY = instanceMatrix[3].y + position.y;
  float worldZ = instanceMatrix[3].z + position.z + pushZ;
  float gapX = worldX - uDolphin.x;
  float gapY = worldY - uDolphin.y;
  float gapZ = worldZ - uDolphin.z;
  float aside = gapX * gapX + gapZ * gapZ;
  float part = 1.5 * exp(-(aside + gapY * gapY * 0.6) / 5.0) / sqrt(aside + 0.3);
  pushX += gapX * part * min(high * 4.0, 1.0);
  pushZ += gapZ * part * min(high * 4.0, 1.0);
  transformed.x += instanceMatrix[0].x * pushX + instanceMatrix[0].z * pushZ;
  transformed.z += instanceMatrix[2].x * pushX + instanceMatrix[2].z * pushZ;
`

/**
 * Kelp grows in forests, from a holdfast on the sea bed to a canopy that spreads just under the surface. Gas bulbs
 * hold every blade up to the light. The whole forest leans with each swell, and parts for a dolphin.
 */
export class Kelp implements Life {
  /** The foot of every plant, for testing. */
  feet: Vector3[] = []
  #stands: InstancedMesh[] = []
  #dolphin = { value: new Vector3(0, 99, 0) }

  constructor(scene: Scene, random: () => number, solids: Solids) {
    const material = living(SWAY, { roughness: 0.35, emissive: '#8fb020', emissiveIntensity: 0.35 })
    this.#wire(material)
    for (const { x: nearX, z: nearZ, wide, deep, plants } of FORESTS) {
      const [x, z] = place(nearX, nearZ, 9.5, 7)
      const feet: Vector3[] = []
      for (let tries = 0; feet.length < plants && tries < 600; tries++) {
        const [angle, away] = [random() * 6.283, Math.sqrt(random())]
        const [px, pz] = [x + Math.cos(angle) * away * wide, z + Math.sin(angle) * away * deep]
        const foot = new Vector3(px, floorAt(px, pz), pz)
        const crowded = feet.some((other) => Math.hypot(other.x - px, other.z - pz) < 2.7)
        if (crowded || foot.y > -8 || solids.push(foot.clone().setY(foot.y + 1), 0.8)) continue
        feet.push(foot)
      }
      this.#grow(scene, random, material, feet)
      for (const { x, y, z } of feet) solids.add({ a: { x, y, z }, b: { x, y: y + 0.45, z }, radius: 0.4 })
      this.feet.push(...feet)
    }
  }

  /** The material also has to know where the dolphin is, and to let more light through the pale parts. */
  #wire(material: MeshStandardMaterial) {
    const before = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer)
      shader.uniforms.uDolphin = this.#dolphin
      shader.vertexShader = `uniform vec3 uDolphin;\n${shader.vertexShader}`
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;')
    }
  }

  #grow(scene: Scene, random: () => number, material: MeshStandardMaterial, feet: readonly Vector3[]) {
    type Item = { at: Vector3; mood: [number, number, number]; color: Color }
    const [crowns, middles, roots]: Item[][] = [[], [], []]
    for (const { x, y, z } of feet) {
      const top = -TOP - random() * 0.6
      const tall = top - y
      const rhythm = x * 0.12 + z * 0.08 + random() * 0.8
      const color = new Color().setHSL(between(random, 0.13, 0.2), 0.75, between(random, 0.8, 0.93))
      const add = (list: Item[], from: number) => {
        list.push({ at: new Vector3(x, from, z), mood: [rhythm, from - y, tall], color })
      }
      for (let n = 1; n === 1 || top - (n - 1) * PIECE > y; n++) add(n === 1 ? crowns : middles, top - n * PIECE)
      add(roots, y)
    }
    for (const [shape, items] of [[piece(true), crowns], [piece(false), middles], [holdfast(), roots]] as const) {
      const mesh = new InstancedMesh(shape, material, items.length)
      const moods = new Float32Array(items.length * 4)
      items.forEach(({ at, mood, color }, i) => {
        // Whole pieces must line up with the next, so all the pieces of one plant are turned alike.
        mesh.setMatrixAt(i, new Matrix4().makeRotationY(mood[0] * 40).setPosition(at))
        mesh.setColorAt(i, color)
        moods.set(mood, i * 4)
      })
      shape.setAttribute('aMood', new InstancedBufferAttribute(moods, 4))
      mesh.computeBoundingSphere()
      // Room for the swaying.
      mesh.boundingSphere!.radius += 2.5
      scene.add(mesh)
      this.#stands.push(mesh)
    }
  }

  update({ camera, dolphin, dt }: Around) {
    // Blades swing back a moment after the dolphin has gone by.
    this.#dolphin.value.lerp(dolphin, ease(6, dt))
    for (const mesh of this.#stands) {
      const { center, radius } = mesh.boundingSphere!
      mesh.visible = center.distanceTo(camera.position) - radius < RANGE
    }
  }
}

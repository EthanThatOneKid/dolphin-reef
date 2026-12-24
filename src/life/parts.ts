import { BufferAttribute, Color, SphereGeometry, type BufferGeometry, type Vector3 } from 'three'
import { sheet } from '@/coral'

/**
 * Every part carries aPart, four numbers that tell the shader how that part may move. It is all 0 for anything stiff.
 * On an arm: where its root is, and how far along it a point lies, from 0 to 1. On a fin the last number is
 * negative instead, and grows toward the edge. Legs and shells have their own meanings, given with their motion.
 */
type Tag = (u: number, v: number, out: number[]) => void

/** surface is a sheet with a colour and a tag for every point. */
export function surface(
  across: number, along: number, bend: (u: number, v: number, out: Vector3) => void,
  paint: (u: number, v: number) => Color, tag?: Tag,
): BufferGeometry {
  const spots: [number, number][] = []
  const geometry = sheet(across, along, (u, v, out) => {
    spots.push([u, v])
    bend(u, v, out)
  })
  const [colors, tags, held] = [new Float32Array(spots.length * 3), new Float32Array(spots.length * 4), [0, 0, 0, 0]]
  spots.forEach(([u, v], i) => {
    paint(u, v).toArray(colors, i * 3)
    tag?.(u, v, held)
    tags.set(held, i * 4)
  })
  return geometry.setAttribute('color', new BufferAttribute(colors, 3)).setAttribute('aPart', new BufferAttribute(tags, 4))
}

export function ball(radius: number, x: number, y: number, z: number, hex: string): BufferGeometry {
  const geometry = new SphereGeometry(radius, 10, 8).translate(x, y, z)
  const count = geometry.getAttribute('position').count
  const [colors, color] = [new Float32Array(count * 3), new Color(hex)]
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
  return geometry.setAttribute('color', new BufferAttribute(colors, 3))
    .setAttribute('aPart', new BufferAttribute(new Float32Array(count * 4), 4))
}

/** eyes are a pair, looking out sideways. */
export const eyes = (radius: number, x: number, y: number, z: number, hex: string) => [-1, 1].flatMap((side) => [
  ball(radius, side * x, y, z, hex), ball(radius * 0.62, side * (x + radius * 0.55), y, z + radius * 0.1, '#0b1020'),
])

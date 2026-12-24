import { BufferAttribute, Color, CubicInterpolant, SphereGeometry, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'

type Triple = readonly [number, number, number]
export type Paint = (point: Vector3) => string | Color

const color = new Color()

/** paint colours a shape by position, and marks all of it as body part "part", which the shader reads as uv.x. */
export function paint(
  geometry: BufferGeometry, how: Paint | string, part = 0, along: (point: Vector3) => number = () => 0,
) {
  painted(geometry, (point) => color.set(typeof how === 'string' ? how : how(point)))
  const points = geometry.getAttribute('position')
  const marks = new Float32Array(points.count * 2)
  const point = new Vector3()
  for (let i = 0; i < points.count; i++) marks.set([part, along(point.fromBufferAttribute(points, i))], i * 2)
  return geometry.setAttribute('uv', new BufferAttribute(marks, 2))
}

/** curve draws a smooth line through rows of numbers. The first number of each row is where it is. */
export function curve(rows: readonly (readonly number[])[]): (at: number) => ArrayLike<number> {
  const line = new CubicInterpolant(
    new Float32Array(rows.map(([at]) => at)), new Float32Array(rows.flatMap(([, ...rest]) => rest)), rows[0].length - 1,
  )
  return (at) => line.evaluate(at)
}

/** steps are "count" + 1 even steps from one number to another, with a pair of cuts at each edge of a pattern. */
export function steps(from: number, to: number, count: number, edges: readonly number[] = []) {
  const even = Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count)
  return [...even, ...edges.flatMap((at) => [at - 0.006, at + 0.006])].sort((one, other) => one - other)
}

/**
 * skinOf says where the skin of a lofted body is, for an angle round it (0 is the left side, a quarter turn the back)
 * and a place along z. Each row is where, how far up, how far down, half as wide, and optionally how high its middle
 * is. "square" above 1 makes the outline boxier.
 */
export function skinOf(rows: readonly (readonly number[])[], square = 1) {
  const slice = curve(rows.map(([at, up, down, wide, middle = 0]) => [at, up, down, wide, middle]))
  const round = (value: number) => Math.sign(value) * Math.abs(value) ** (1 / square)
  return (angle: number, z: number, out: Vector3) => {
    const [up, down, wide, middle] = Array.from(slice(z))
    const high = round(Math.sin(angle))
    return out.set(round(Math.cos(angle)) * wide, middle + high * (high > 0 ? up : down), z)
  }
}

/** hull is a body lofted along z. The seam runs along the belly. */
export function hull(rows: readonly (readonly number[])[], around: number, cuts: readonly number[], square = 1) {
  const skin = skinOf(rows, square)
  return sheet(around, cuts.length - 1, (u, v, out) => {
    skin((u - 0.25) * Math.PI * 2, cuts[Math.round(v * (cuts.length - 1))], out)
  })
}

/** Rib is one slice of a fin or wing: its front edge, its back edge, and half its thickness above and below. */
export type Rib = readonly [front: Triple, back: Triple, over: number, under?: number]

/** blade is a fin or wing through some ribs, thick at the front and thin at the back. "out" is across its thickness. */
export function blade(ribs: readonly Rib[], out: Triple, around: number, along: number): BufferGeometry {
  const rib = curve(ribs.map(([front, back, over, under = over], i) => [i, ...front, ...back, over, under]))
  return sheet(around, along, (u, v, point) => {
    const [fx, fy, fz, bx, by, bz, over, under] = Array.from(rib(v * (ribs.length - 1)))
    const angle = (u + 0.5) * Math.PI * 2
    const share = (1 + Math.cos(angle)) / 2
    const swell = Math.sin(angle) * (0.45 + 0.55 * share)
    const thick = Math.max(0, swell > 0 ? over : under) * swell
    point.set(
      bx + (fx - bx) * share + out[0] * thick, by + (fy - by) * share + out[1] * thick,
      bz + (fz - bz) * share + out[2] * thick,
    )
  })
}

/** Across is one slice of a ray, seen from above: how far out, its front and back edge, and its thickness. */
export type Across = readonly [x: number, front: number, back: number, up: number, down: number]

/**
 * disc is the flat body of a ray, wing tip to wing tip. "top" and "bottom" say where its skin is. "crowd" above 1
 * puts more slices near the middle, where the body bulges, and below 1 more near the tips.
 */
export function disc(half: readonly Across[], around: number, along: number, crowd = 1.25) {
  const slice = curve(half)
  const most = half[half.length - 1][0]
  const geometry = sheet(around, along, (u, v, point) => {
    const side = v * 2 - 1
    const x = Math.sign(side) * Math.abs(side) ** crowd * most
    const [front, back, up, down] = Array.from(slice(Math.abs(x)))
    const angle = (u + 0.5) * Math.PI * 2
    const share = (1 + Math.cos(angle)) / 2
    const swell = Math.sin(angle) * (0.45 + 0.55 * share)
    point.set(x, swell * Math.max(0.004, swell > 0 ? up : down), back + (front - back) * share)
  })
  const height = (x: number, z: number) => {
    const [front, back, up, down] = Array.from(slice(Math.min(most, Math.abs(x))))
    const share = Math.min(1, Math.max(0, (z - back) / (front - back)))
    const swell = 2 * Math.sqrt(share * (1 - share)) * (0.45 + 0.55 * share)
    return [swell * up, -swell * down]
  }
  return { geometry, top: (x: number, z: number) => height(x, z)[0], bottom: (x: number, z: number) => height(x, z)[1] }
}

/**
 * dot is a flat spot painted on a back, "size" wide and "long" times that lengthwise. Its own shape keeps its edge
 * sharp. A negative "lift" is for bellies.
 */
export function dot(
  x: number, z: number, size: number, top: (x: number, z: number) => number, { long = 1, sides = 6, lift = 0.018 } = {},
): BufferGeometry {
  return sheet(sides, sides > 8 ? 3 : 1, (u, v, point) => {
    const angle = u * Math.PI * 2
    const [px, pz] = [x + Math.cos(angle) * size * v, z - Math.sin(angle) * size * v * long]
    point.set(px, top(px, pz) + lift, pz)
  })
}

/** whip is a tapering tail or arm along a line of points. */
export function whip(
  points: readonly Triple[], thick: number, thin: number, around: number, along: number,
): BufferGeometry {
  const line = curve(points.map((point, i) => [i, ...point]))
  const [middle, ahead, side, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const place = (v: number, out: Vector3) => out.fromArray(
    Array.from(line(Math.min(1, Math.max(0, v)) * (points.length - 1)))
  )
  return sheet(around, along, (u, v, point) => {
    place(v - 0.02, middle)
    place(v + 0.02, ahead).sub(middle).normalize()
    place(v, middle)
    side.set(0, 1, 0).cross(ahead).normalize()
    up.crossVectors(ahead, side)
    const [angle, size] = [u * Math.PI * 2, thick + (thin - thick) * v]
    point.copy(middle).addScaledVector(side, Math.cos(angle) * size).addScaledVector(up, Math.sin(angle) * size)
  })
}

/** ball is an eye, a knob or a head. */
export const ball = (x: number, y: number, z: number, size: number, around = 8) =>
  new SphereGeometry(size, around, Math.ceil(around * 0.7)).translate(x, y, z)

/** eyes are a pair of dark, shiny eyes, with a bright glint so that they look alive. */
export function eyes(x: number, y: number, z: number, size: number, iris = '#0a0d16'): BufferGeometry[] {
  return [-1, 1].flatMap((side) => [
    paint(ball(side * x, y, z, size), iris),
    paint(ball(side * (x + size * 0.62), y + size * 0.42, z + size * 0.38, size * 0.36, 5), '#ffffff'),
  ])
}

/** join makes one shape of many, without the triangles that were squashed flat where a sheet closes to a point. */
export function join(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts)
  const [points, index] = [whole.getAttribute('position'), whole.index!]
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    ;[a, b, c].forEach((point, n) => point.fromBufferAttribute(points, corners[n]))
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-14) kept.push(...corners)
  }
  return whole.setIndex(kept)
}

/** glsl writes a number so that a shader reads it as a float. */
export const glsl = (value: number) => value.toFixed(4)

/** bentNormal is the last line of a motion that has worked out "nx", "ny" and "nz", the direction the skin faces. */
export const BENT_NORMAL = 'vNormal = normalize(normalMatrix * mat3(instanceMatrix) * vec3(nx, ny, nz));'

/**
 * flap beats a pair of wings "span" long, up and down by "reach", with the tips following "lag" radians behind.
 * Mood: phase, effort (0 glides), how far the tips are held up.
 */
export const flap = (span: number, reach: number, lag: number) => `
  float side = position.x < 0.0 ? -1.0 : 1.0;
  float wing = min(abs(position.x) / ${glsl(span)}, 1.0);
  float beat = aMood.x - wing * ${glsl(lag)} + position.z * 0.25;
  float swing = ${glsl(reach)} * aMood.y;
  float lift = wing * wing * (swing * sin(beat) + aMood.z);
  float slope = 2.0 * wing * (swing * sin(beat) + aMood.z) - wing * wing * swing * ${glsl(lag)} * cos(beat);
  slope = slope * side / ${glsl(span)};
  transformed.y += lift - swing * 0.12 * sin(aMood.x);
  transformed.x -= side * wing * lift * lift * ${glsl(0.6 / span)};
  float nx = objectNormal.x - slope * objectNormal.y;
  float ny = objectNormal.y;
  float nz = objectNormal.z;
`

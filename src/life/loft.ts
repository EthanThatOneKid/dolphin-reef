import { Color, CubicInterpolant, SphereGeometry, Vector3, type BufferGeometry } from 'three'
import { painted, sheet } from '@/coral'

/** Slice is one cut through a body: where along it, how far up and down it reaches, and half its width. */
export type Slice = readonly [z: number, up: number, down: number, wide: number]
export type Paint = (z: number, y: number) => string

/**
 * mark writes the same two numbers into every point's uv. Nothing here has a texture, so uv is free to tell
 * the motion GLSL which part of the animal a point belongs to.
 */
export function mark(geometry: BufferGeometry, part: number, root = 0): BufferGeometry {
  const [uv, normal] = [geometry.getAttribute('uv'), geometry.getAttribute('normal')]
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, part, root)
    // Where a fin closes to a point, some points get no normal, and would shade as black specks.
    if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.5) normal.setXYZ(i, 1, 0, 0)
  }
  return geometry
}

/**
 * loft stretches a skin over slices, listed from tail to nose, with a ring of points at each cut. "around" is how
 * many points a ring has, or where each is, from 0 through 0.25 (one side) and 0.5 (the back) to 1 at the belly.
 * "paint" also gets how far round toward the back a point is: -1 at the belly, 1 on top.
 */
export function loft(
  slices: readonly Slice[], cuts: readonly number[], around: number | readonly number[],
  paint: (z: number, y: number, rise: number) => string,
) {
  const ring = typeof around === 'number' ? Array.from({ length: around + 1 }, (_, i) => i / around) : around
  const curve = new CubicInterpolant(
    new Float32Array(slices.map(([z]) => z)), new Float32Array(slices.flatMap(([, ...slice]) => slice)), 3,
  )
  const color = new Color()
  // The seam runs along the belly, where nobody looks.
  const skin = sheet(ring.length - 1, cuts.length - 1, (u, v, out) => {
    const z = cuts[Math.round(v * (cuts.length - 1))]
    const [up, down, wide] = curve.evaluate(z) as ArrayLike<number> & Iterable<number>
    const angle = (ring[Math.round(u * (ring.length - 1))] - 0.25) * Math.PI * 2
    out.set(Math.cos(angle) * wide, Math.sin(angle) * (Math.sin(angle) > 0 ? up : down), z)
  })
  let n = 0
  return mark(painted(skin, ({ y, z }) => {
    const rise = Math.sin((ring[n++ % ring.length] - 0.25) * Math.PI * 2)
    return color.set(paint(z, y, rise))
  }), 0)
}

/** blade is a flat upright fin. place gives how high and how far along each point is, u along it and v outward. */
export function blade(
  across: number, along: number, place: (u: number, v: number) => readonly [y: number, z: number], paint: Paint,
) {
  const color = new Color()
  const fin = sheet(across, along, (u, v, out) => {
    const [y, z] = place(u, v)
    out.set(0, y, z)
  })
  return mark(painted(fin, ({ y, z }) => color.set(paint(z, y))), 0)
}

/** fork is a tail fin. "up" and "down" are its two lobes, "notch" how deep the cut between them is. */
export function fork(root: number, up: number, down: number, length: number, notch: number, paint: Paint, fine = 4) {
  return blade(fine, 2, (u, v) => {
    const side = u * 2 - 1
    const lobe = side > 0 ? up : down
    return [side * (0.03 + lobe * v), root - v * (length - notch * (1 - Math.abs(side)))]
  }, paint)
}

/** eyes are a pair of glossy eyes: a bright ring with a dark middle. */
export function eyes(x: number, y: number, z: number, size: number, ring = '#fff3c4'): BufferGeometry[] {
  const color = new Color()
  const balls = [[size, 0, ring, 6], [size * 0.66, size * 0.5, '#05070d', 5]] as const
  return [-1, 1].flatMap((side) => balls.map(([radius, out, hex, fine]) => {
    const ball = new SphereGeometry(radius, fine, fine - 2).translate(side * (x + out), y, z)
    return mark(painted(ball, () => color.set(hex)), 0)
  }))
}

/** paddles are a pair of small side fins, swept back from the body. */
export function paddles(x: number, y: number, z: number, length: number, width: number, hex: string): BufferGeometry[] {
  const color = new Color(hex)
  return [-1, 1].map((side) => mark(painted(sheet(1, 2, (u, v, out: Vector3) => {
    out.set(side * (x + v * length * 0.5), y - v * length * 0.25, z - v * length - (u - 0.5) * width * (1 - v * 0.75))
  }), () => color), 0))
}

import type { BufferGeometry, Vector3 } from 'three'
import { sheet } from '@/coral'
import {
  BENT_NORMAL, blade, disc, dot, eyes, flap, glsl, hull, join, paint, steps, whip, type Across,
} from '@/life/anatomy'

/** backAndBelly paints everything above the edge in one colour and everything below in another. */
const backAndBelly = (back: string, belly: string, rim = back) => (point: Vector3) =>
  point.y >= -0.006 ? back : point.y > -0.02 ? rim : belly

/** tail sways behind a ray, and follows the bend of its path. Mood 4 is the bend: turning over speed. */
const tail = (root: number, sway: number) => `
  float trail = max(${glsl(root)} - position.z, 0.0);
  transformed.x += trail * trail * (0.5 * aMood.w + ${glsl(sway)} * sin(aMood.x * 0.5 + position.z * 0.7));
`

const MANTA_WING: Across[] = [
  [0, 1.32, -1.25, 0.42, 0.3], [0.5, 1.28, -1.22, 0.34, 0.25], [0.8, 0.98, -1.12, 0.25, 0.17],
  [1.4, 0.78, -0.9, 0.17, 0.1],
  [2.1, 0.36, -0.75, 0.1, 0.06], [2.8, -0.24, -0.86, 0.05, 0.03], [3.3, -1.08, -1.14, 0.012, 0.01],
]
/** Phase, effort, tips held up, and how far the scoops beside the mouth are open. */
export const MANTA_MOTION = `${flap(3.3, 1.35, 1.15)}
  if (uv.x > 0.5) {
    // The scoops: rolled into horns while travelling, spread and curled down to feed.
    transformed.x += side * aMood.w * 0.3 * uv.y * (1.35 - uv.y);
    transformed.y -= aMood.w * 0.34 * uv.y * uv.y;
  }
  ${BENT_NORMAL}`

/** mantaShape is dark above with pale shoulders, white below with a grey hem, about 6.6 across. */
export function mantaShape(): BufferGeometry {
  const { geometry, top, bottom } = disc(MANTA_WING, 14, 30)
  const parts = [
    paint(geometry, ({ x, y, z }) => {
      if (y >= -0.006) return z > 1.1 && Math.abs(x) < 0.6 ? '#0d1220' : '#182236'
      return Math.abs(x) > 2.5 || z < -0.85 ? '#75849a' : '#f7fbff'
    }),
    paint(whip([[0, 0, -1.1], [0, 0.02, -2], [0, 0, -3.1]], 0.07, 0.012, 5, 5), '#141b2b'),
    paint(
      blade([[[0, 0.1, -0.85], [0, 0.1, -1.2], 0.03], [[0, 0.3, -1.12], [0, 0.28, -1.3], 0.01]], [1, 0, 0], 6, 2),
      '#141b2b',
    ),
    ...eyes(0.6, 0.02, 1.12, 0.075),
  ]
  for (const side of [-1, 1]) {
    // The shoulder patches run out and back from the head, and end in a hook.
    const patch = sheet(10, 3, (u, v, point) => {
      const wide = 0.27 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92))) * (1.1 - u * 0.5)
      const [x, z] = [0.42 + u * 1.35, 0.56 - u * u * 0.55 + (v - 0.5) * 2 * wide]
      point.set(side * x, top(x, z) + 0.025, z)
    })
    parts.push(paint(patch, '#dfe8f0'))
    for (let i = 0; i < 5; i++) {
      parts.push(
        paint(dot(side * (0.42 - i * 0.03), 0.55 - i * 0.2, 0.16, bottom, { long: 0.2, lift: -0.02 }), '#5d6b80')
      )
    }
    const scoop = blade([
      [[side * 0.5, 0.14, 1.12], [side * 0.5, -0.16, 1.12], 0.09],
      [[side * 0.56, 0.14, 1.5], [side * 0.55, -0.16, 1.5], 0.06],
      [[side * 0.5, 0.06, 1.85], [side * 0.5, -0.14, 1.85], 0.045],
      [[side * 0.42, -0.04, 2.05], [side * 0.42, -0.06, 2.05], 0.01],
    ], [side, 0, 0], 8, 6)
    parts.push(
      paint(scoop, ({ x }) => Math.abs(x) > 0.52 ? '#141b2b' : '#e9f1f8', 1, ({ z }) => Math.max(0, (z - 1.12) / 0.93))
    )
  }
  return join(parts)
}

const EAGLE_WING: Across[] = [
  [0, 0.95, -0.85, 0.3, 0.2], [0.3, 0.85, -0.85, 0.24, 0.15], [0.6, 0.52, -0.74, 0.14, 0.09],
  [1.1, 0.16, -0.58, 0.075, 0.045],
  [1.6, -0.26, -0.56, 0.035, 0.02], [1.95, -0.68, -0.72, 0.008, 0.008],
]
export const EAGLE_MOTION = `${flap(1.95, 0.95, 0.95)}${tail(-0.8, 0.012)}${BENT_NORMAL}`

/** eagleShape is navy with white spots and rings, a duck-billed snout and a long whip of a tail. About 3.9 across. */
export function eagleShape(random: () => number): BufferGeometry {
  const { geometry, top } = disc(EAGLE_WING, 10, 22)
  const navy = '#14264d'
  const parts = [
    paint(geometry, backAndBelly(navy, '#fbfdff')),
    paint(hull([
      [0.45, 0.2, 0.16, 0.2], [0.8, 0.26, 0.2, 0.27], [1.1, 0.22, 0.2, 0.25], [1.35, 0.1, 0.14, 0.17, -0.03],
      [1.6, 0.045, 0.06, 0.12, -0.08], [1.72, 0.01, 0.01, 0.05, -0.09],
    ], 10, steps(0.45, 1.72, 9)), ({ y, z }) => y < -0.05 ? '#f4f8ff' : z > 1.42 ? '#3c5487' : navy),
    paint(whip([[0, 0, -0.75], [0, 0.03, -1.8], [0, 0.02, -3.2], [0, 0, -5]], 0.05, 0.008, 5, 8), '#0c1530'),
    paint(
      blade([[[0, 0.05, -0.68], [0, 0.05, -0.95], 0.02], [[0, 0.19, -0.86], [0, 0.17, -1], 0.008]], [1, 0, 0], 6, 1),
      navy,
    ),
    ...eyes(0.25, 0.05, 1.05, 0.06),
  ]
  // Spots on a loose grid, mirrored only roughly, as on the real animal.
  for (let i = 0; i < 64; i++) {
    const [column, row] = [i % 8, Math.floor(i / 8)]
    const x = (column - 3.5) * 0.44 + (row % 2 ? 0.2 : 0) + (random() - 0.5) * 0.14
    const z = 0.6 - row * 0.185 + (random() - 0.5) * 0.08
    const out = Math.abs(x)
    const [front, back] = [0.88 - out * 0.68, -0.76 + out * 0.08]
    if (out > 1.6 || z > front - 0.12 || z < back + 0.08) continue
    const size = 0.075 - out * 0.018
    parts.push(paint(dot(x, z, size, top), '#ffffff'))
    if (out < 0.9 && row > 3) parts.push(paint(dot(x, z, size * 0.45, top, { lift: 0.03 }), navy))
  }
  return join(parts)
}

const COWNOSE_WING: Across[] = [
  [0, 0.66, -0.55, 0.19, 0.12], [0.2, 0.7, -0.55, 0.16, 0.1], [0.36, 0.42, -0.5, 0.1, 0.06],
  [0.75, 0.08, -0.42, 0.045, 0.03],
  [1.15, -0.4, -0.45, 0.006, 0.006],
]
export const COWNOSE_MOTION = `${flap(1.15, 0.55, 0.8)}${tail(-0.5, 0.02)}${BENT_NORMAL}`

/** cownoseShape is golden brown, kite-shaped, with a notched double brow. It is simple, as dozens are drawn. */
export function cownoseShape(): BufferGeometry {
  const gold = '#a8691c'
  return join([
    paint(
      disc(COWNOSE_WING, 8, 14).geometry, ({ x, y }) => y < -0.006 ? '#fff6df' : Math.abs(x) > 0.85 ? '#8a5212' : gold,
    ),
    // Two lobes under the brow, with the notch between them.
    ...[-1, 1].map((side) => paint(hull([
      [0.3, 0.08, 0.08, 0.1, -0.01], [0.6, 0.1, 0.09, 0.15, -0.02], [0.74, 0.06, 0.06, 0.12, -0.03],
      [0.8, 0.005, 0.005, 0.02, -0.03],
    ], 6, [0.3, 0.6, 0.7, 0.77, 0.8]).translate(side * 0.135, 0, 0), ({ y }) => y < -0.05 ? '#ffeec8' : gold)),
    ...[-1, 1].map((side) => paint(hull(
      [[0.48, 0.01, 0.01, 0.01], [0.53, 0.04, 0.04, 0.04], [0.58, 0.01, 0.01, 0.01]], 5, [0.48, 0.53, 0.58],
    )
      .translate(side * 0.27, 0.03, 0), '#14100c')),
    paint(whip([[0, 0, -0.5], [0, 0.02, -1.1], [0, 0, -1.9]], 0.028, 0.006, 4, 4), '#4a2c0c'),
  ])
}

const STING_WING: Across[] = [
  [0, 1.1, -0.95, 0.27, 0.05], [0.25, 1.04, -0.95, 0.24, 0.05], [0.5, 0.86, -0.88, 0.15, 0.04],
  [0.75, 0.52, -0.68, 0.08, 0.03],
  [0.93, 0.06, -0.3, 0.03, 0.02], [0.96, -0.1, -0.14, 0.01, 0.01],
]
/** Phase, how strongly the edge ripples, how far the edge is pressed down, and how sharply it is turning. */
export const STING_MOTION = `
  float rim = smoothstep(0.45, 1.0, length(vec2(position.x / 0.96, position.z / 1.08)));
  float wave = aMood.x + position.z * 4.5;
  if (position.z < -1.0) rim = 0.0;
  transformed.y += rim * (0.17 * aMood.y * sin(wave) - 0.08 * aMood.z);
  float nx = objectNormal.x;
  float ny = objectNormal.y;
  float nz = objectNormal.z - rim * 0.76 * aMood.y * cos(wave) * objectNormal.y;
${tail(-0.9, 0.05)}${BENT_NORMAL}`

/** stingShape is a sandy oval with electric blue spots, raised golden eyes and blue stripes down its tail. */
export function stingShape(random: () => number): BufferGeometry {
  const { geometry, top } = disc(STING_WING, 12, 22, 0.75)
  const blue = '#0a8cff'
  const tailLine = [[0, 0.05, -0.85], [0, 0.04, -1.5], [0, 0.04, -2.5]] as const
  const parts = [
    paint(geometry, backAndBelly('#c2933f', '#fff8e8', '#d8ad5c')),
    paint(whip(tailLine, 0.09, 0.02, 8, 7), ({ x, z }) => Math.abs(x) > 0.045 + z * 0.012 && z > -2 ? blue : '#a87a30'),
    paint(
      blade([[[0, 0.05, -1.9], [0, 0.05, -2.55], 0.01], [[0, -0.07, -2.05], [0, -0.05, -2.5], 0.005]], [1, 0, 0], 6, 1),
      blue,
    ),
  ]
  for (const side of [-1, 1]) {
    // The eyes stand well up, so that they still look out when the rest is under the sand.
    parts.push(paint(hull([
      [0.36, 0.02, 0.02, 0.02], [0.44, 0.13, 0.1, 0.09], [0.56, 0.14, 0.1, 0.095], [0.66, 0.02, 0.02, 0.02],
    ], 8,
      [0.36, 0.42, 0.5, 0.58, 0.66]).translate(side * 0.24, 0.27, 0), '#d9a94c'))
  }
  parts.push(...eyes(0.3, 0.33, 0.53, 0.07, '#ffd21f'), ...eyes(0.345, 0.335, 0.54, 0.042))
  for (let i = 0; i < 46; i++) {
    // A sunflower pattern covers the oval evenly.
    const [angle, away] = [i * 2.4, Math.sqrt((i + 0.6) / 46)]
    const [x, z] = [Math.sin(angle) * away * 0.8, Math.cos(angle) * away * 0.88 + 0.06]
    if (Math.abs(Math.abs(x) - 0.24) < 0.15 && z > 0.34 && z < 0.7) continue
    parts.push(paint(dot(x, z, 0.045 + random() * 0.03, top), blue))
  }
  return join(parts)
}

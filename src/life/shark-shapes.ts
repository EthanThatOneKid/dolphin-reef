import { Color, Vector3, type BufferGeometry } from 'three'
import { sheet } from '@/coral'
import {
  BENT_NORMAL, blade, disc, eyes, hull, join, paint, skinOf, steps, whip, type Across, type Paint, type Rib,
} from '@/life/anatomy'

/**
 * A shark swims with its whole body: a wave runs back from the head and grows toward the tail.
 * Mood: phase, effort, and the bend of its path.
 */
export const SHARK_MOTION = `
  float back = clamp((1.9 - position.z) / 5.2, 0.0, 1.0);
  float reach = aMood.y * (0.03 + 0.42 * back * back);
  float wave = aMood.x + position.z * 1.05;
  transformed.x += reach * sin(wave) + 0.5 * aMood.z * position.z * position.z;
  float slope = reach * 1.05 * cos(wave) - aMood.y * 0.1615 * back * sin(wave) + aMood.z * position.z;
  float nx = objectNormal.x;
  float ny = objectNormal.y;
  float nz = objectNormal.z - slope * objectNormal.x;
  ${BENT_NORMAL}`

type Shark = {
  rows: readonly (readonly number[])[]; square: number; edges: readonly number[]
  skin: Paint
  /** The colour of a fin, given how far out along it (0 to 1). */
  fin: (out: number) => string
  eye: number; tall: number
  /** Half of a hammer to wear on the snout, with the eyes at its ends. */
  hammer?: readonly Across[]
}

/** sharkShape is about 5.7 long, from the snout to the tip of the tail. */
function sharkShape({ rows, square, edges, skin, fin, eye, tall, hammer }: Shark): BufferGeometry {
  const [snout, end] = [rows[rows.length - 1][0], rows[0][0]]
  const surface = skinOf(rows, square)
  const at = new Vector3()
  const parts = [paint(hull(rows, 14, steps(end, snout, 18, edges), square), skin)]
  const add = (ribs: Rib[], out: readonly [number, number, number], far: (point: Vector3) => number, along = 6) =>
    parts.push(paint(blade(ribs, out, 8, along), (point) => fin(far(point))))
  // Back fin, second back fin, and the one under the tail.
  add([
    [[0, 0.4, 0.62], [0, 0.4, -0.3], 0.07], [[0, 0.72, 0.28], [0, 0.66, -0.26], 0.05],
    [[0, 0.98 * tall, -0.02], [0, 0.94 * tall, -0.3], 0.03], [[0, 1.16 * tall, -0.32], [0, 1.15 * tall, -0.42], 0.006],
  ], [1, 0, 0], ({ y }) => (y - 0.4) / 0.76 / tall)
  add(
    [[[0, 0.18, -1.32], [0, 0.16, -1.62], 0.025], [[0, 0.4, -1.58], [0, 0.36, -1.78], 0.006]], [1, 0, 0],
    ({ y }) => (y - 0.17) / 0.23, 3,
  )
  add(
    [[[0, -0.16, -1.38], [0, -0.14, -1.68], 0.025], [[0, -0.4, -1.66], [0, -0.36, -1.84], 0.006]], [1, 0, 0],
    ({ y }) => (-0.15 - y) / 0.25, 3,
  )
  // The upper lobe of the tail is the longer one.
  add([
    [[0, 0.12, -2.05], [0, -0.02, -2.5], 0.05], [[0, 0.42, -2.52], [0, 0.22, -2.8], 0.035],
    [[0, 0.8, -2.92], [0, 0.66, -3.08], 0.02], [[0, 1.12, -3.26], [0, 1.08, -3.32], 0.005],
  ], [1, 0, 0], ({ y }) => y / 1.12, 7)
  add([
    [[0, 0.02, -2.1], [0, 0.04, -2.5], 0.045], [[0, -0.32, -2.42], [0, -0.22, -2.62], 0.025],
    [[0, -0.62, -2.72], [0, -0.6, -2.78], 0.005],
  ],
    [1, 0, 0], ({ y }) => -y / 0.62, 5)
  for (const side of [-1, 1]) {
    add([
      [[side * 0.3, -0.22, 1.02], [side * 0.3, -0.24, 0.36], 0.07],
      [[side * 0.72, -0.34, 0.72], [side * 0.68, -0.35, 0.22], 0.045],
      [[side * 1.14, -0.48, 0.3], [side * 1.08, -0.48, 0.02], 0.025],
      [[side * 1.46, -0.6, -0.16], [side * 1.43, -0.59, -0.22], 0.005],
    ], [0, 1, 0], ({ x }) => (Math.abs(x) - 0.3) / 1.16)
    add([
      [[side * 0.12, -0.28, -0.72], [side * 0.12, -0.26, -1.06], 0.03],
      [[side * 0.42, -0.4, -1.08], [side * 0.4, -0.4, -1.2], 0.006],
    ],
      [0, 1, 0], ({ x }) => (Math.abs(x) - 0.12) / 0.3, 3)
    // Five slits, on the skin itself.
    for (let i = 0; i < 5; i++) {
      parts.push(paint(sheet(1, 4, (u, v, point) => {
        surface(side > 0 ? -0.35 + v * 0.75 : Math.PI + 0.35 - v * 0.75, 0.98 + i * 0.1 + u * 0.028, point)
        point.x += side * 0.012
      }), '#3a4442'))
    }
  }
  if (hammer) {
    const [wide, front, back] = hammer[hammer.length - 1]
    parts.push(paint(disc(hammer, 12, 26, 1).geometry, skin), ...eyes(wide - 0.02, 0.01, (front + back) / 2, eye))
  } else {
    surface(0.32, 1.98, at)
    parts.push(...eyes(at.x - 0.015, at.y, at.z, eye))
  }
  // The mouth is a wide curve under the snout.
  const lip = [-1, -0.62, 0, 0.62, 1].map((side) => {
    surface(-Math.PI / 2 + side * 0.95, (hammer ? 1.96 : 2.12) - side * side * 0.42, at)
    return [at.x, at.y - 0.004, at.z] as const
  })
  parts.push(paint(whip(lip, 0.018, 0.018, 4, 10), '#4a2f35'))
  return join(parts)
}

// Bars get narrower and fainter toward the tail.
const BARS = Array.from({ length: 13 }, (_, i) => ({ at: 1.28 - i * 0.27, wide: 0.066 - i * 0.0022 }))

/** tigerShape is blunt and heavy at the front, olive grey, with dark bars down its flanks. */
export function tigerShape(): BufferGeometry {
  const [back, belly, bar, color] = [new Color('#72857f'), new Color('#f6f4e2'), new Color('#25302f'), new Color()]
  return sharkShape({
    square: 1.22, eye: 0.062, tall: 1,
    rows: [
      [-2.45, 0.05, 0.05, 0.04, 0.04], [-2.1, 0.12, 0.11, 0.09, 0.03], [-1.4, 0.24, 0.23, 0.18],
      [-0.6, 0.43, 0.41, 0.36],
      [0.2, 0.55, 0.53, 0.47], [0.9, 0.53, 0.52, 0.48], [1.5, 0.43, 0.42, 0.45], [2, 0.32, 0.29, 0.41],
      [2.3, 0.26, 0.21, 0.38],
      [2.44, 0.19, 0.15, 0.33], [2.5, 0.02, 0.02, 0.22],
    ],
    edges: BARS.flatMap(({ at, wide }) => [at - wide, at + wide]),
    skin: ({ x, y, z }) => {
      const high = Math.min(1, Math.max(0, (y + 0.2) / 0.16))
      color.copy(belly).lerp(back, high)
      const n = BARS.findIndex(({ at, wide }) => Math.abs(z - at) < wide)
      // Every other bar stops short, and none reaches the belly.
      if (n >= 0) color.lerp(
        bar, high * (n % 2 && y < 0.08 ? 0.35 : 0.92) * (1 - n * 0.055) * (Math.abs(x) < 0.02 ? 0.8 : 1),
      )
      return color
    },
    fin: (out) => out > 0.75 ? '#55655f' : '#6c7f79',
  })
}

/** blacktipShape is slim and sandy, with a pointed snout, black tips to its fins and a white band below them. */
export function blacktipShape(): BufferGeometry {
  const [back, belly, color] = [new Color('#a58f6c'), new Color('#ffffff'), new Color()]
  return sharkShape({
    square: 1, eye: 0.07, tall: 1.12,
    rows: [
      [-2.45, 0.05, 0.05, 0.04, 0.04], [-2.1, 0.1, 0.1, 0.08, 0.03], [-1.4, 0.2, 0.2, 0.15], [-0.6, 0.37, 0.35, 0.29],
      [0.2, 0.46, 0.43, 0.36], [0.9, 0.44, 0.41, 0.36], [1.5, 0.36, 0.33, 0.33], [2, 0.25, 0.21, 0.27],
      [2.4, 0.13, 0.1, 0.17],
      [2.62, 0.05, 0.04, 0.08], [2.68, 0.01, 0.01, 0.01],
    ],
    edges: [],
    skin: ({ y, z }) => color.copy(belly).lerp(
      back, Math.min(1, Math.max(0, (y + 0.1 + Math.max(0, -z) * 0.04) / 0.09)),
    ),
    fin: (out) => out > 0.68 ? '#0d0f14' : out > 0.42 ? '#fbf6ea' : '#a58f6c',
  })
}

/** Hammerheads also sweep their heads from side to side. The last number of the mood is how far, and which way. */
export const HAMMER_MOTION = `
  float sweep = aMood.w * smoothstep(0.5, 2.2, position.z);
  transformed.x += sweep * max(0.0, position.z - 0.5);
  transformed.z -= sweep * position.x;
  ${SHARK_MOTION}`

/** hammerheadShape is slim and steel grey, with a tall back fin and a wide, flat head with a notched front edge. */
export function hammerheadShape(): BufferGeometry {
  const [back, belly, color] = [new Color('#6d8290'), new Color('#ffffff'), new Color()]
  return sharkShape({
    square: 1, eye: 0.085, tall: 1.3,
    rows: [
      [-2.45, 0.05, 0.05, 0.04, 0.04], [-2.1, 0.1, 0.1, 0.08, 0.03], [-1.4, 0.21, 0.2, 0.16], [-0.6, 0.4, 0.36, 0.31],
      [0.2, 0.5, 0.44, 0.39], [0.9, 0.45, 0.42, 0.39], [1.5, 0.31, 0.32, 0.33], [2, 0.18, 0.21, 0.27],
      [2.35, 0.1, 0.1, 0.18], [2.5, 0.01, 0.01, 0.05],
    ],
    edges: [],
    hammer: [
      [0, 2.6, 1.95, 0.13, 0.12], [0.1, 2.66, 1.95, 0.13, 0.12], [0.36, 2.67, 1.97, 0.12, 0.11],
      [0.46, 2.6, 1.99, 0.115, 0.105], [0.58, 2.62, 2.01, 0.11, 0.1], [0.84, 2.48, 2.06, 0.095, 0.09],
      [0.96, 2.4, 2.1, 0.085, 0.08], [1.03, 2.31, 2.17, 0.05, 0.05],
    ],
    skin: ({ y, z }) => color.copy(belly).lerp(
      back, Math.min(1, Math.max(0, (y + 0.06 + Math.max(0, -z) * 0.03) / 0.08)),
    ),
    fin: (out) => out > 0.85 ? '#46586a' : '#6d8290',
  })
}

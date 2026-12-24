import { CatmullRomCurve3, Color, MathUtils, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, eyes, surface } from '@/life/parts'

type Spot = readonly [x: number, y: number, z: number]
type Paint = (u: number, v: number) => Color

// What aPart means here: which side (-1 or 1), when in the step it moves, what it is, and how far along it.
export const [LEG, CLAW, FEELER, TAIL, TUCKS] = [1, 2, 3, 4, 5]

const mix = new Color()
const plain = (hex: string): Paint => {
  const color = new Color(hex)
  return () => color
}
const banded = (one: string, other: string, bands: number): Paint => {
  const [a, b] = [new Color(one), new Color(other)]
  return (_, v) => mix.lerpColors(a, b, MathUtils.smoothstep(Math.sin(v * bands * Math.PI * 2), -0.2, 0.2))
}

/** limb is a tapering tube through a few joints. */
function limb(joints: readonly Spot[], thick: number, thin: number, paint: Paint, tag: readonly [number, number, number], steps = 7) {
  const curve = new CatmullRomCurve3(joints.map((joint) => new Vector3(...joint)), false, 'catmullrom', 0.3)
  const [at, way, side, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  return surface(5, steps, (u, v, out) => {
    curve.getPoint(v, at)
    curve.getTangent(v, way)
    side.set(way.z, 0, -way.x)
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
    up.crossVectors(way, side.normalize())
    const [turn, width] = [u * Math.PI * 2, MathUtils.lerp(thick, thin, v)]
    out.copy(at).addScaledVector(side, Math.cos(turn) * width).addScaledVector(up, Math.sin(turn) * width)
  }, paint, (_, v, out) => {
    [out[0], out[1], out[2]] = tag
    out[3] = v
  })
}

/** blob is an egg with a radius each way. "shape" may push its points about. */
function blob(
  [rx, ry, rz]: Spot, [x, y, z]: Spot, paint: Paint, tag?: readonly [number, number, number, number], shape?: (p: Vector3) => void,
) {
  return surface(18, 10, (u, v, out) => {
    const [turn, lift] = [u * Math.PI * 2, (v - 0.5) * Math.PI]
    out.set(Math.cos(turn) * Math.cos(lift), Math.sin(lift), Math.sin(turn) * Math.cos(lift))
    shape?.(out)
    out.set(out.x * rx + x, out.y * ry + y, out.z * rz + z)
  }, paint, tag && ((_, __, out) => tag.forEach((value, i) => out[i] = value))
  )
}

/** mirrored makes a part for each side. */
const mirrored = (make: (side: number) => BufferGeometry[]) => [-1, 1].flatMap(make)

/** claw is an arm with a pincer: a fat hand and two fingers, one over the other. */
function claw(side: number, root: Spot, elbow: Spot, hand: Spot, size: number, shell: string, tip: string): BufferGeometry[] {
  const at = (spot: Spot): Spot => [spot[0] * side, spot[1], spot[2]]
  const tag = [side, 0, CLAW] as const
  const [x, y, z] = at(hand)
  const fingers = banded(shell, tip, 0.5)
  return [
    limb([at(root), at(elbow), [x, y, z - size * 0.4]], size * 0.24, size * 0.26, plain(shell), tag, 5),
    blob([size * 0.36, size * 0.26, size * 0.55], [x, y, z], plain(shell), [...tag, 1]),
    ...[-1, 1].map((n) => limb([
      [x + n * size * 0.17, y, z + size * 0.35], [x + n * size * 0.27, y, z + size * 0.72], [x + n * size * 0.03, y, z + size * 1.08],
    ], size * 0.15, size * 0.02, fingers, [side, 0, CLAW], 4)),
  ]
}

type Legs = { pairs: number; from: number; to: number; out: number; knee: number; reach: number; thick: number; paint: Paint; z?: number }

/** legs stand in a row down each side, knees up, feet on the ground (y = 0). Neighbours step in turn. */
function legs({ pairs, from, to, out, knee, reach, thick, paint, z = 0 }: Legs, body: number) {
  return mirrored((side) => Array.from({ length: pairs }, (_, i) => {
    const fan = pairs > 1 ? i / (pairs - 1) * 2 - 1 : 0
    const root = MathUtils.lerp(from, to, (fan + 1) / 2) + z
    const wide = reach * (1 - fan * fan * 0.22)
    return limb([
      [side * out, body, root], [side * (out + wide * 0.45), knee, root + fan * reach * 0.25], [side * (out + wide), 0, root + fan * reach * 0.6],
    ], thick, thick * 0.25, paint, [side, (i + (side > 0 ? 0.5 : 0)) * Math.PI, LEG])
  }))
}

/** swimmingCrab is a blue crab: broad, sharp at both sides, with paddles for back legs. */
export function swimmingCrab() {
  const [back, belly] = [new Color('#1f6fd6'), new Color('#f2fbff')]
  return mergeGeometries([
    blob([0.6, 0.2, 0.36], [0, 0.32, 0], (_, v) => mix.lerpColors(belly, back, MathUtils.smoothstep(v, 0.35, 0.55)), undefined, (p) => {
      p.x += Math.sign(p.x) * Math.abs(p.x) ** 9 * 0.45
    }),
    ...eyes(0.05, 0.13, 0.46, 0.33, '#fff2cc'),
    ...legs({ pairs: 3, from: 0.18, to: -0.16, out: 0.4, knee: 0.5, reach: 0.62, thick: 0.05, paint: banded('#4fb4ff', '#ff7a4a', 0.5) }, 0.3),
    ...mirrored((side) => [
      limb([[side * 0.4, 0.3, -0.25], [side * 0.75, 0.42, -0.45], [side * 0.95, 0.3, -0.55]], 0.05, 0.05, plain('#4fb4ff'), [side, 1, LEG]),
      blob([0.13, 0.025, 0.2], [side * 1, 0.28, -0.62], plain('#8fdcff'), [side, 1, LEG, 1]),
      ...claw(side, [0.4, 0.3, 0.22], [0.85, 0.36, 0.38], [0.6, 0.34, 0.85], 0.34, '#3a9cff', '#ff5a3c'),
    ]),
  ])
}

/** spiderCrab stands high on very long, banded legs. */
export function spiderCrab() {
  const [red, pale] = [new Color('#ff6a2c'), new Color('#fff0d8')]
  return mergeGeometries([
    blob([0.36, 0.28, 0.46], [0, 0.95, 0], (u, v) => {
      // Knobbly and spotted.
      return mix.lerpColors(red, pale, Math.max(MathUtils.smoothstep(0.35 - v, 0, 0.2), Math.max(0, Math.sin(u * 38) * Math.sin(v * 30)) ** 3))
    }, undefined, (p) => p.multiplyScalar(1 + Math.max(0, Math.sin(p.x * 11) * Math.sin(p.z * 10)) * 0.14)),
    ...eyes(0.05, 0.1, 1.02, 0.46, '#fff2cc'),
    ...legs({ pairs: 4, from: 0.26, to: -0.26, out: 0.26, knee: 1.5, reach: 1.75, thick: 0.065, paint: banded('#ff6a2c', '#fff0d8', 3) }, 0.9),
    ...mirrored((side) => claw(side, [0.24, 0.9, 0.35], [0.7, 0.85, 0.75], [0.42, 0.62, 1.25], 0.24, '#ff7a3c', '#fff0d8')),
  ])
}

/** hermitCrab carries a borrowed turban shell, and can pull everything into it. */
export function hermitCrab() {
  const [cream, rose, violet] = ['#fff2dc', '#ff8f9c', '#8a5cff'].map((hex) => new Color(hex))
  const TURNS = 3.4
  const shell = surface(12, 80, (u, v, out) => {
    const grown = 1.9 ** (v * TURNS - TURNS)
    const [angle, round] = [(v * TURNS - TURNS) * Math.PI * 2 - 0.5, u * Math.PI * 2]
    const width = 0.33 * grown * (1 + Math.max(0, Math.cos(angle * 5)) * 0.1) * Math.min(1, v * 10)
    const far = 0.3 * grown + Math.cos(round) * width
    // The point of the spiral leans up and back.
    out.set(Math.cos(angle) * far, (1 - grown) * 0.85 + Math.sin(round) * width, Math.sin(angle) * far)
    out.applyAxisAngle(ACROSS, -0.75).add(PERCH)
  }, (u, v) => mix.lerpColors(cream, Math.cos(u * 6.283) > 0 ? rose : violet, 0.5 + Math.sin(v * 60 + u * 6) * 0.4))
  return mergeGeometries([
    shell,
    blob([0.2, 0.17, 0.3], [0, 0.26, 0.28], plain('#ff5a36'), [0, 0, TUCKS, 1]),
    ...tucking(eyes(0.05, 0.08, 0.48, 0.56, '#fff7d0')),
    ...legs({ pairs: 2, from: 0.15, to: 0, out: 0.12, knee: 0.5, reach: 0.62, thick: 0.055, paint: banded('#ff5a36', '#ffd0a0', 1.5), z: 0.3 }, 0.24),
    ...claw(1, [0.12, 0.24, 0.45], [0.36, 0.26, 0.62], [0.24, 0.24, 0.9], 0.32, '#ff4a2c', '#ffffff'),
    ...claw(-1, [0.12, 0.24, 0.45], [0.32, 0.22, 0.6], [0.22, 0.18, 0.82], 0.2, '#ff4a2c', '#ffffff'),
    ...feelers(0.7, [0.05, 0.4, 0.55], '#ffb08a'),
  ])
}
const [ACROSS, PERCH] = [new Vector3(1, 0, 0), new Vector3(0, 0.42, -0.12)]

/** tucking lets parts be pulled into the shell. */
const tucking = (parts: BufferGeometry[]) => {
  for (const part of parts) {
    const tags = part.getAttribute('aPart')
    for (let i = 0; i < tags.count; i++) tags.setXYZW(i, 0, 0, TUCKS, 1)
  }
  return parts
}

function feelers(length: number, [x, y, z]: Spot, hex: string, back = 0) {
  return mirrored((side) => [limb([
    [side * x, y, z], [side * (x + length * 0.3), y + length * 0.35, z + length * (0.45 - back * 0.5)],
    [side * (x + length * 0.55), y + length * 0.4, z + length * (0.95 - back * 1.7)],
  ], 0.022, 0.006, plain(hex), [side, side, FEELER], 9)])
}

/** horseshoeCrab is a dome with a spike for a tail. It has looked the same since before there were ammonites. */
export function horseshoeCrab() {
  const [dark, light] = [new Color('#6b7a2a'), new Color('#d8c25a')]
  const half = (p: Vector3) => p.setY(Math.max(-0.08, p.y))
  return mergeGeometries([
    blob([0.62, 0.36, 0.6], [0, 0.08, 0.15], (u, v) => {
      // Three ridges run along the back.
      const ridge = Math.abs(Math.cos(u * Math.PI * 2) * Math.cos((v - 0.5) * Math.PI))
      return mix.lerpColors(dark, light, MathUtils.smoothstep(Math.cos(ridge * 14), 0.5, 1) * 0.8)
    }, undefined, (p) => {
      half(p)
      // The front is a half moon, its corners swept back.
      p.z -= Math.abs(p.x) ** 3 * 0.45
    }),
    blob([0.42, 0.24, 0.42], [0, 0.07, -0.48], (_, v) => mix.lerpColors(dark, light, v * 0.6), undefined, (p) => {
      half(p)
      p.x *= 1 - Math.max(0, -p.z) * 0.45
    }),
    limb([[0, 0.12, -0.85], [0, 0.14, -1.3], [0, 0.1, -1.75]], 0.05, 0.01, plain('#4d5a1c'), [0, 0, FEELER]),
    ...eyes(0.05, 0.34, 0.28, 0.2, '#ffe27a'),
  ])
}

/** lobster is cobalt, as they are before the pot. */
export function lobster() {
  const [cobalt, sky, coral] = ['#1746d1', '#59c8ff', '#ff6b3a'].map((hex) => new Color(hex))
  const shell: Paint = (u, v) => mix.lerpColors(cobalt, sky, 0.18 + Math.max(0, Math.sin(u * 40) * Math.sin(v * 36)) * 0.5)
  const rings = Array.from({ length: 6 }, (_, i) =>
    blob([0.22 - i * 0.016, 0.18 - i * 0.012, 0.14], [0, 0.3 - i * 0.022, -0.38 - i * 0.185], (_, v) => v < 0.42 ? coral : shell(i * 0.3, v), [0, 0, TAIL, (i + 1) / 7]))
  const fan = [-2, -1, 0, 1, 2].map((n) => blob(
    [0.1, 0.022, 0.2], [n * 0.15, 0.17, -1.52 + Math.abs(n) * 0.06], (_, v) => v > 0.5 ? cobalt : coral, [0, 0, TAIL, 1],
  ))
  return mergeGeometries([
    blob([0.25, 0.23, 0.52], [0, 0.34, 0.12], shell, undefined, (p) => p.x *= 1 - Math.max(0, p.z) * 0.45), ...rings, ...fan,
    ...eyes(0.05, 0.1, 0.46, 0.56, '#ffe9a0'),
    ...legs({ pairs: 4, from: 0.3, to: -0.2, out: 0.18, knee: 0.42, reach: 0.5, thick: 0.035, paint: banded('#1746d1', '#ff6b3a', 1) }, 0.26),
    ...claw(1, [0.16, 0.3, 0.45], [0.48, 0.28, 0.8], [0.36, 0.24, 1.32], 0.5, '#1a4fe0', '#ff6b3a'),
    ...claw(-1, [0.16, 0.3, 0.45], [0.48, 0.28, 0.8], [0.36, 0.24, 1.28], 0.4, '#1a4fe0', '#ff6b3a'),
    ...feelers(1.9, [0.08, 0.42, 0.6], '#ff7f50', 0.75),
  ])
}

/** shrimp is a banded cleaner, all white whiskers. */
export function shrimp() {
  const body = banded('#ff2f3f', '#ffffff', 2.5)
  return mergeGeometries([
    limb([[0, 0.3, 0.42], [0, 0.4, 0.1], [0, 0.42, -0.2], [0, 0.26, -0.5], [0, 0.12, -0.62]], 0.13, 0.05, body, [0, 0, 0], 16),
    blob([0.13, 0.12, 0.12], [0, 0.3, 0.42], plain('#ff2f3f')), blob([0.15, 0.02, 0.16], [0, 0.1, -0.72], plain('#ffffff'), [0, 0, TAIL, 0.6]),
    ...eyes(0.035, 0.08, 0.37, 0.5, '#ffffff'),
    ...legs({ pairs: 4, from: 0.25, to: -0.15, out: 0.06, knee: 0.3, reach: 0.26, thick: 0.018, paint: plain('#ffe0e0') }, 0.26),
    ...feelers(1.1, [0.04, 0.38, 0.5], '#ffffff'), ...feelers(1.1, [0.05, 0.34, 0.5], '#ffffff', 0.9),
  ])
}

/** conch is a big spiny snail whose shell flares into a glossy pink lip. */
export function conch() {
  const [cream, tan, pink] = ['#fff4de', '#f0a860', '#ff6fa5'].map((hex) => new Color(hex))
  const TURNS = 4
  return mergeGeometries([
    surface(16, 96, (u, v, out) => {
      const turn = v * TURNS
      const grown = 1.75 ** (turn - TURNS)
      const [angle, round] = [(turn - TURNS) * Math.PI * 2, u * Math.PI * 2]
      const spike = Math.max(0, Math.cos(angle * 4)) ** 4 * Math.max(0, Math.cos(round - 0.9)) ** 4 * 0.6
      const flare = MathUtils.smoothstep(turn, TURNS - 0.16, TURNS) * Math.max(0, Math.cos(round)) * 0.9
      const width = 0.36 * grown * (1 + spike + flare) * Math.min(1, v * 12)
      const far = 0.24 * grown + Math.cos(round) * width
      // The spire points backward, and the long mouth lies along the ground.
      out.set(Math.sin(angle) * far, 0.42 + Math.cos(angle) * far, -0.75 + grown * 0.85 - Math.sin(round) * width * 1.5)
    }, (u, v) => {
      if (v > 0.955) return pink
      return mix.lerpColors(cream, tan, 0.5 + Math.sin(v * 90 + Math.sin(u * 12.566) * 2) * 0.5)
    }),
    blob([0.16, 0.1, 0.36], [0, 0.1, 0.6], plain('#ffb48a'), [0, 0, TUCKS, 1]),
    ...mirrored((side) => [
      limb([[side * 0.06, 0.16, 0.8], [side * 0.14, 0.34, 0.92], [side * 0.18, 0.46, 1.02]], 0.03, 0.022, plain('#ffcaa8'), [side, side, FEELER]),
    ]),
    ...tucking(eyes(0.05, 0.17, 0.48, 1.03, '#ffe600')),
  ])
}

/** cowrie is an egg of polished porcelain. */
export function cowrie() {
  const [base, spot, pale] = ['#ffcf8a', '#8a3d12', '#fff6ea'].map((hex) => new Color(hex))
  return mergeGeometries([
    blob([0.3, 0.27, 0.44], [0, 0.24, 0], (u, v) => {
      const dots = Math.max(0, Math.sin(u * 50 + v * 9) * Math.sin(v * 34))
      return mix.lerpColors(v < 0.3 ? pale : base, spot, v < 0.3 ? 0 : MathUtils.smoothstep(dots, 0.35, 0.6))
    }),
    // The foot and its frilly mantle peep out all round.
    blob([0.36, 0.05, 0.54], [0, 0.05, 0.02], plain('#5a4a8a'), [0, 0, TUCKS, 1]),
    ...feelers(0.3, [0.06, 0.1, 0.5], '#7a68b8'),
  ])
}

/** bivalve is two ribbed halves on a hinge at the back. In aPart: which half, how high and how far back the hinge is. */
function bivalve(long: number, wide: number, deep: number, rough: number, outside: Paint, inside: Paint, extra: BufferGeometry[]) {
  const HINGE = 0.12
  const half = (side: number, lining: boolean) => surface(16, 8, (u, v, out) => {
    const [turn, away] = [u * Math.PI * 2, v]
    const ruffle = 1 + Math.sin(turn * 9) * rough * away
    const reach = away * ruffle
    out.set(Math.sin(turn) * reach * wide, 0, (1 - Math.cos(turn) * reach) * long)
    out.y = HINGE + side * deep * (Math.sqrt(Math.max(0, 1 - away * away)) + Math.sin(turn * 9 + away * 9) * rough * 0.4) * (lining ? 0.8 : 1)
  }, lining ? inside : outside, (_, __, out) => {
    [out[0], out[1], out[2], out[3]] = [side, HINGE, 0, 1]
  })
  return mergeGeometries([half(1, false), half(1, true), half(-1, false), half(-1, true), ...extra])
}

/** oyster is rough outside and mother-of-pearl inside, where a pearl lies. */
export function oyster() {
  const [grey, violet, pearl, blush] = ['#8f9bb0', '#5b4a86', '#f4fbff', '#ffd6f2'].map((hex) => new Color(hex))
  return bivalve(0.48, 0.4, 0.17, 0.1,
    (u, v) => mix.lerpColors(grey, violet, 0.5 + Math.sin(v * 26 + Math.sin(u * 30)) * 0.5),
    (u, v) => mix.lerpColors(pearl, blush, 0.5 + Math.sin(v * 7 + u * 6.283) * 0.5),
    [ball(0.13, 0, 0.12, 0.5, '#ffffff')])
}

/** mussel is a smooth blue-black drop. */
export function mussel() {
  const [ink, blue] = [new Color('#141c4a'), new Color('#4f7dff')]
  return bivalve(0.42, 0.2, 0.13, 0, (_, v) => mix.lerpColors(blue, ink, 0.3 + Math.sin(v * 20) * 0.2 + v * 0.5), plain('#cfe4ff'), [])
}

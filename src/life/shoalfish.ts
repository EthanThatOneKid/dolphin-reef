import { Color, SphereGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { painted, sheet } from '@/coral'
import { blade, eyes, fork, loft, mark, paddles, type Paint, type Slice } from '@/life/loft'

/**
 * swimming is the motion of a schooling fish. A wave runs down the body to the tail, and the whole body bends
 * into a turn. Turning also tips the silver side to the sun, which flashes. "from" is where the body starts to
 * give: far back in stiff, fast fish.
 */
export const swimming = (from: number, wave: number, sway: number, shine: number) => `
  float behind = max(0.0, ${from.toFixed(2)} - position.z);
  float give = behind * behind;
  transformed.x += sin(aMood.x + position.z * ${wave.toFixed(2)}) * ${sway.toFixed(3)} * give * (0.35 + aMood.y);
  transformed.x += aMood.w * give * 0.22;
  vColor.rgb *= 1.0 + aMood.z * ${shine.toFixed(2)} * smoothstep(0.2, 0.9, abs(normal.x));`

/** newSardine is one small silver fish. There are hundreds, so it has few triangles: about 70. */
export function newSardine(): BufferGeometry {
  const slices: Slice[] = [
    [-0.72, 0.035, 0.035, 0.02], [-0.35, 0.13, 0.15, 0.08], [0.15, 0.2, 0.23, 0.12], [0.6, 0.15, 0.16, 0.09],
    [1, 0.02, 0.03, 0.015],
  ]
  const paint: Paint = (_, y) => y > 0.08 ? '#1f6fae' : y > -0.05 ? '#d9f4ff' : '#ffffff'
  const eye = [-1, 1].map((side) => mark(painted(sheet(1, 1, (u, v, out) => {
    out.set(side * (0.086 - Math.abs(u - 0.5) * 0.02), 0.04 + (v - 0.5) * 0.07, 0.69 + (u - 0.5) * 0.075)
  }), () => new Color('#07111f')), 0))
  return mergeGeometries([
    loft(slices, [-0.72, -0.35, 0.15, 0.6, 1], 6, paint),
    fork(-0.68, 0.24, 0.24, 0.36, 0.24, () => '#7fb6cf', 2),
    blade(1, 1, (u, v) => [0.18 + v * 0.13 * (1 - u), 0.12 - u * 0.24 - v * 0.1], () => '#4e94bd'),
    ...eye,
  ])
}

/** newBarracuda is long and level, with a jutting lower jaw, dark bars, black blotches and two separate back fins. */
export function newBarracuda(): BufferGeometry {
  const slices: Slice[] = [
    [-1.3, 0.055, 0.055, 0.04], [-0.95, 0.1, 0.1, 0.075], [-0.4, 0.165, 0.165, 0.13], [0.2, 0.18, 0.18, 0.145],
    [0.7, 0.155, 0.15, 0.12], [1.05, 0.09, 0.115, 0.075], [1.4, 0.022, 0.045, 0.025],
  ]
  const cuts = [
    -1.3, -1.12, -0.95, -0.8, -0.65, -0.5, -0.35, -0.2, -0.05,
    0.1, 0.25, 0.4, 0.55, 0.7, 0.88, 1.05, 1.22, 1.4,
  ]
  const bars = new Set([-1.12, -0.8, -0.5, -0.2, 0.1, 0.4, 0.7].map((z) => z.toFixed(2)))
  const body = loft(slices, cuts, 12, (z, y) => {
    if (y > 0.05) return bars.has(z.toFixed(2)) ? '#1d4256' : '#5d98ad'
    if (y > -0.03) return bars.has(z.toFixed(2)) ? '#7ea9b8' : '#cfeaf2'
    // A few ink blots low on the side are the mark of a great barracuda.
    return z < 0 && y > -0.13 && bars.has(z.toFixed(2)) && z !== -0.2 ? '#16212c' : '#ffffff'
  })
  const dark: Paint = () => '#27485a'
  const chin = new SphereGeometry(1, 6, 4).scale(0.03, 0.022, 0.2).translate(0, -0.035, 1.3)
  const jaw = mark(painted(chin, () => new Color('#8fb9c6')), 0)
  // The dark line of the mouth runs right back under the eye.
  const mouth = [-1, 1].map((side) => mark(painted(sheet(3, 1, (u, v, out) => {
    const z = 1.0 + u * 0.36
    out.set(side * (0.088 - u * 0.062), -0.028 + v * 0.016 + u * 0.012, z)
  }), () => new Color('#1c2d3a')), 0))
  return mergeGeometries([
    body, jaw, ...mouth,
    fork(-1.24, 0.34, 0.34, 0.46, 0.3, (_, y) => Math.abs(y) > 0.28 ? '#f4fbff' : '#1d3342'),
    blade(3, 1, (u, v) => [0.14 + v * 0.2 * (1 - u) ** 0.8, 0.22 - u * 0.24 - v * 0.12], dark),
    blade(3, 1, (u, v) => [0.1 + v * 0.22 * (1 - u) ** 0.8, -0.55 - u * 0.26 - v * 0.14], dark),
    blade(3, 1, (u, v) => [-0.1 - v * 0.22 * (1 - u) ** 0.8, -0.57 - u * 0.26 - v * 0.14], dark),
    ...paddles(0.12, -0.05, 0.62, 0.3, 0.13, '#8db4c2'),
    ...eyes(0.066, 0.035, 0.98, 0.038, '#ffe9a8'),
  ])
}

/** newYellowtail is a deep-chested jack: blue-green back, one gold stripe from eye to tail, gold sickle tail. */
export function newYellowtail(): BufferGeometry {
  const slices: Slice[] = [
    [-0.85, 0.04, 0.04, 0.035], [-0.6, 0.11, 0.11, 0.07], [-0.2, 0.25, 0.25, 0.15], [0.2, 0.3, 0.31, 0.19],
    [0.6, 0.23, 0.25, 0.155], [0.88, 0.11, 0.13, 0.08], [1, 0.03, 0.04, 0.03],
  ]
  const cuts = [-0.85, -0.72, -0.55, -0.35, -0.1, 0.15, 0.4, 0.6, 0.78, 0.9, 1]
  const gold = '#ffc400'
  // Extra points at both edges of the stripe keep it sharp.
  const half = [0, 0.1, 0.19, 0.265, 0.27, 0.325, 0.33, 0.42]
  const rings = [...half, 0.5, ...half.map((at) => 1 - at).reverse()]
  return mergeGeometries([
    loft(slices, cuts, rings, (z, _, rise) => {
      if (rise > 0.11 && rise < 0.47 && z < 0.8) return gold
      return rise > 0.11 ? z > 0.5 ? '#1c7f9e' : '#1590ad' : '#f7fdff'
    }),
    fork(-0.8, 0.44, 0.44, 0.44, 0.33, () => gold, 6),
    // One long sickle along the back and a shorter one below.
    blade(6, 1, (u, v) => [0.26 - u * 0.17 + v * (0.05 + 0.2 * (1 - u) ** 3), 0.2 - u * 0.86 - v * 0.12],
      () => '#d8b52a'),
    blade(5, 1, (u, v) => [-0.22 + u * 0.13 - v * (0.05 + 0.18 * (1 - u) ** 3), -0.14 - u * 0.54 - v * 0.12],
      () => gold),
    ...paddles(0.17, -0.06, 0.46, 0.34, 0.13, gold),
    ...eyes(0.085, 0.045, 0.76, 0.045, '#ffe27a'),
  ])
}

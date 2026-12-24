import { Color, MathUtils, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, eyes, surface } from '@/life/parts'

/** arms are a bunch of tentacles round a mouth at (0, y, z), spreading as they reach forward. */
function arms(count: number, y: number, z: number, ring: number, length: number, thick: number, from: string, to: string) {
  const [root, middle, tint] = [new Color(from), new Color(to), new Color()]
  return Array.from({ length: count }, (_, i) => {
    const angle = (i + 0.5) / count * Math.PI * 2
    const [ax, ay] = [Math.cos(angle), Math.sin(angle)]
    // Neighbours differ in length, as real ones do.
    const reach = length * (1 - (i % 3) * 0.13)
    return surface(5, 7, (u, v, out) => {
      const [turn, width] = [u * Math.PI * 2, thick * (1 - v * 0.88)]
      const spread = ring + Math.sin(v * 2.2) * reach * 0.34
      out.set(ax * spread + Math.cos(turn) * width, y + ay * spread * 0.85 + Math.sin(turn) * width, z + v * reach)
    }, (_, v) => tint.lerpColors(root, middle, v), (_, v, out) => {
      out[0] = ax * ring
      out[1] = y + ay * ring * 0.85
      out[2] = z
      out[3] = v
    })
  })
}

/**
 * coil winds a shell in the up-and-forward plane, with its mouth at the bottom, looking forward (+z).
 * "growth" is how much wider each turn is than the last, and "fat" how thick the tube is for its distance out.
 */
export function coil(
  turns: number, growth: number, fat: number, ribs: number, flat: number, paint: (turn: number, u: number) => Color,
) {
  const out = (turn: number) => 0.62 * growth ** (turn - turns)
  return surface(12, Math.round(turns * 46), (u, v, point) => {
    const turn = v * turns
    const [far, angle, round] = [out(turn), (turn - turns) * Math.PI * 2 - Math.PI / 2, u * Math.PI * 2]
    // The very middle closes to a point.
    const width = far * fat * (1 + Math.max(0, Math.cos(turn * ribs * Math.PI * 2)) * (ribs ? 0.13 : 0)) * Math.min(1, v * 12)
    const reach = far + Math.cos(round) * width
    point.set(Math.sin(round) * width * flat, Math.sin(angle) * reach, Math.cos(angle) * reach)
  }, (u, v) => paint(v * turns, u))
}

const mix = new Color()
const SPIRAL = 0.62

/** ammonite has open coils, all showing, with strong ribs, in the mother-of-pearl colours their fossils keep. */
export function ammonite(): BufferGeometry {
  const pearl = ['#ff7a3c', '#ffd35c', '#4fe0a0', '#38a8ff', '#c46bff'].map((hex) => new Color(hex))
  return mergeGeometries([
    coil(3.6, 1.95, 0.36, 17, 0.92, (turn, u) => {
      const at = (turn * 1.4 + Math.cos(u * 6.283) * 0.5 + 5) % pearl.length
      mix.lerpColors(pearl[Math.floor(at)], pearl[(Math.floor(at) + 1) % pearl.length], at % 1)
      // Grooves between the ribs are darker.
      return mix.multiplyScalar(0.62 + Math.max(0, Math.cos(turn * 17 * Math.PI * 2)) * 0.45)
    }),
    // The heart of the spiral, which would otherwise be a hole.
    ball(0.075, 0, 0, 0, '#4fe0a0'), ball(0.19, 0, -SPIRAL, 0.05, '#ff9d7a'), ...eyes(0.075, 0.16, -SPIRAL + 0.06, 0.12, '#fff3c4'),
    ...arms(10, -SPIRAL, 0.14, 0.1, 0.8, 0.036, '#ff8f70', '#ffe2b8'),
  ])
}

/** nautilus is smooth and round, its last turn hiding the others, with rusty flames over the back half. */
export function nautilus(): BufferGeometry {
  const [cream, rust] = [new Color('#fff6e6'), new Color('#c8481a')]
  return mergeGeometries([
    coil(2.4, 3, 0.56, 0, 0.86, (turn, u) => {
      const outer = MathUtils.smoothstep(Math.cos(u * 6.283), -0.5, 0.5)
      const flame = MathUtils.smoothstep(Math.sin(turn * 44 + Math.cos(u * 6.283) * 2.4), 0, 0.5)
      // The newest part of the shell, round the mouth, stays plain.
      return mix.lerpColors(cream, rust, flame * outer * MathUtils.smoothstep(2.28 - turn, 0, 0.22))
    }),
    ball(0.13, 0, 0, 0, '#fff6e6'),
    // A leathery hood closes the door when it hides.
    ball(0.27, 0, -SPIRAL + 0.1, 0.02, '#b5532a'), ...eyes(0.085, 0.24, -SPIRAL + 0.04, 0.1, '#fff0d8'),
    ...arms(16, -SPIRAL - 0.03, 0.16, 0.13, 0.5, 0.028, '#f0a884', '#fff0dc'),
  ])
}

/** orthocone is the ammonite's older cousin, with a shell as straight as a spear. */
export function orthocone(): BufferGeometry {
  const [light, dark] = [new Color('#fff1c9'), new Color('#1c8f9c')]
  return mergeGeometries([
    surface(14, 44, (u, v, out) => {
      const [turn, width] = [u * Math.PI * 2, 0.3 * v ** 0.85 * (1 + 0.035 * Math.cos(v * 130))]
      out.set(Math.cos(turn) * width, Math.sin(turn) * width, -2.7 + v * 2.75)
    }, (u, v) => {
      // Zigzag bands, darkest along the back.
      const zigzag = Math.abs((u * 5) % 1 - 0.5) * 0.06
      const back = 0.5 + Math.sin(u * Math.PI * 2) * 0.5
      return mix.lerpColors(light, dark, MathUtils.smoothstep(Math.sin((v + zigzag) * 58), -0.1, 0.3) * (0.3 + back * 0.7))
    }),
    ball(0.27, 0, 0, 0.1, '#ff8a5c'), ...eyes(0.09, 0.23, 0.05, 0.2, '#fff3c4'),
    ...arms(10, 0, 0.26, 0.14, 1.05, 0.05, '#ff7d55', '#ffe0b0'),
  ])
}

/** cuttlefish is a flat oval with a frill all the way round, and a short bunch of arms. */
export function cuttlefish(): BufferGeometry {
  const [back, belly, frill] = ['#d97a3a', '#fff1dc', '#9fe8ff'].map((hex) => new Color(hex))
  const outline = (v: number) => Math.sin(Math.PI * Math.min(1, 0.02 + v * 0.86)) ** 0.62
  const fins = [-1, 1].map((side) => surface(3, 24, (u, v, out) => {
    out.set(side * (0.32 * outline(v) + u * 0.2 * Math.sin(Math.PI * v) ** 0.5), 0, -0.95 + v * 1.1)
  }, (u) => mix.lerpColors(back, frill, u), (u, _, out) => {
    out.fill(0)
    out[3] = -u
  }))
  return mergeGeometries([
    surface(16, 16, (u, v, out) => {
      const [turn, wide] = [u * Math.PI * 2, v === 0 || v === 1 ? 0.01 : outline(v)]
      out.set(Math.cos(turn) * 0.36 * wide, Math.sin(turn) * 0.21 * wide, -0.98 + v * 1.18)
    }, (u) => mix.lerpColors(belly, back, MathUtils.smoothstep(Math.sin(u * Math.PI * 2), -0.5, 0.1))),
    ball(0.19, 0, 0.01, 0.27, '#d97a3a'), ...eyes(0.075, 0.17, 0.06, 0.3, '#ffe9a0'), ...fins,
    ...arms(8, -0.02, 0.38, 0.08, 0.5, 0.045, '#d97a3a', '#ffdcae'),
  ])
}

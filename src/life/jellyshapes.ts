import { BufferAttribute, Color, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sheet } from '@/coral'

const color = new Color()
const TAU = Math.PI * 2

/** Dye gives the colour of a point and how solid it is, from its place on the sheet. */
type Dye = (u: number, v: number) => readonly [hex: string | Color, solid: number]

/**
 * dyed colours a sheet, transparency included. "skin" is 0 for arms and such, and 1 for a bell. A bell with a
 * pattern is drawn twice: 2 shows only the far wall and goes first, 3 only the near wall and goes last. In a single
 * draw the walls would otherwise cover each other in stripes.
 */
function dyed(geometry: BufferGeometry, skin: number, dye: Dye): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  const colors = new Float32Array(uv.count * 4)
  for (let i = 0; i < uv.count; i++) {
    const [hex, solid] = dye(uv.getX(i), uv.getY(i))
    color.set(hex).toArray(colors, i * 4)
    colors[i * 4 + 3] = solid
    uv.setXY(i, skin, 0)
    // Where a sheet closes to a point, such as the crown, some points get no normal, and shade as black specks.
    if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.5) normal.setXYZ(i, 0, 1, 0)
  }
  return geometry.setAttribute('color', new BufferAttribute(colors, 4))
}

const blend = (from: string, to: string, amount: number) =>
  new Color(from).lerp(new Color(to), Math.min(1, Math.max(0, amount)))

/** ribbon is a hanging frill: "frilly" is how much its edges wave, and "out" is how far from the middle it hangs. */
function ribbon(
  angle: number, out: number, top: number, length: number, width: number, frilly: number, steps: number, dye: Dye,
  across = 1,
) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return dyed(sheet(across, steps, (u, v, at: Vector3) => {
    const side = (u - 0.5) * 2
    const wave = Math.sin(v * steps * 1.9 + side * 2 + angle * 3) * frilly * Math.abs(side) * (1 - v * 0.6)
    const half = width * (1 - v * 0.8)
    const away = out * (1 - v * 0.25) + wave
    at.set(cos * away - sin * side * half, top - v * length, sin * away + cos * side * half)
  }), 0, dye)
}

/** newMoonJelly is a clear saucer one unit in radius, with four pink-violet horseshoes, short arms and a fringe. */
export function newMoonJelly(): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let n = 0; n < 4; n++) {
    parts.push(ribbon(n / 4 * TAU + TAU / 8, 0.12, 0.16, 0.95, 0.13, 0.09, 6, (_, v) => ['#ffd3f4', 0.6 - v * 0.35], 2))
  }
  for (let n = 0; n < 4; n++) {
    const middle = n / 4 * TAU
    // Each horseshoe is a raised arc with its gap toward the crown, so the four look like a clover leaf.
    parts.push(dyed(sheet(9, 2, (u, v, at) => {
      const turn = middle + (u - 0.5) * 4.9
      const radius = 0.2 + (v - 0.5) * 0.12
      at.set(
        Math.cos(middle) * 0.33 + Math.cos(turn) * radius, 0.3 + Math.sin(v * Math.PI) * 0.05,
        Math.sin(middle) * 0.33 + Math.sin(turn) * radius,
      )
    }), 0, (_, v) => [v === 0.5 ? '#ff5fd0' : '#b455f5', v === 0.5 ? 1 : 0.8]))
  }
  parts.push(dyed(sheet(44, 1, (u, v, at) => {
    // A fine fringe: every other point of the lower edge hangs down.
    const [angle, down] = [u * TAU, v ? 0.05 + 0.17 * (Math.round(u * 44) % 2) : 0]
    at.set(Math.cos(angle) * (0.985 - down * 0.25), 0.015 - down, Math.sin(angle) * (0.985 - down * 0.25))
  }), 0, (_, v) => ['#f3e4ff', v ? 0.12 : 0.7]))
  parts.push(dyed(sheet(22, 5, (u, v, at) => {
    const [angle, lean] = [u * TAU, v * Math.PI * 0.53]
    at.set(Math.cos(angle) * Math.sin(lean), 0.5 * Math.cos(lean) + 0.03, Math.sin(angle) * Math.sin(lean))
  }), 1, (_, v) => [blend('#d9ccff', '#c6f3ff', v * 1.2), v > 0.95 ? 0.75 : 0.36 + 0.12 * v]))
  return mergeGeometries(parts)
}

/** newCompassJelly has sixteen brown V marks on a cream bell, 24 fine tentacles and four long frilly arms. */
export function newCompassJelly(): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let n = 0; n < 4; n++) {
    parts.push(ribbon((n + 0.5) / 4 * TAU, 0.14, 0.2, 3.1, 0.19, 0.15, 20, (u, v) =>
      [blend('#fff2dc', '#ffb59a', Math.abs(u - 0.5) * 2), 0.85 - v * 0.55], 4))
  }
  for (let n = 0; n < 24; n++) {
    const length = 2.5 + 0.9 * ((n * 7) % 5) / 4
    parts.push(ribbon((n + 0.5) / 24 * TAU, 0.95, 0.03, length, 0.03, 0, 9, (_, v) => ['#c65a2e', 0.9 - v * 0.65]))
  }
  const bell = (skin: number) => dyed(sheet(64, 9, (u, v, at) => {
    const [angle, lean] = [u * TAU, v * Math.PI * 0.55]
    // The edge is cut into 32 small lobes.
    const lobe = v === 1 ? 0.05 * Math.cos(u * 32 * TAU) : 0
    at.set(Math.cos(angle) * Math.sin(lean), 0.66 * Math.cos(lean) + 0.05 + lobe, Math.sin(angle) * Math.sin(lean))
  }), skin, (u, v) => {
    const off = Math.abs((u * 16) % 1 - 0.5) * 2
    // A V points at the crown: two lines that part toward the edge, over a ring round the middle.
    const line = v > 0.3 && Math.abs(off - 0.1 - (v - 0.3) * 0.75) < 0.26
    const brown = v > 0.95 || Math.abs(v - 0.2) < 0.06 || line
    return [brown ? '#b5491c' : blend('#fff3c9', '#ffe0a6', v), brown ? 0.92 : 0.62]
  })
  return mergeGeometries([bell(2), ...parts, bell(3)])
}

/** newLionsMane is a broad eight-lobed bell, dark red in the middle and gold at the edge, over a mane of hair. */
export function newLionsMane(): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let n = 0; n < 5; n++) {
    parts.push(ribbon(n / 5 * TAU, 0.16, 0.14, 1.7, 0.24, 0.17, 12, (u, v) =>
      [blend('#c92b1c', '#ff9a52', Math.abs(u - 0.5) * 2 + v * 0.3), 0.92 - v * 0.55], 4))
  }
  // The tentacles grow in eight bunches, one under each lobe.
  for (let n = 0; n < 64; n++) {
    const [bunch, k] = [n % 8, n >> 3]
    const angle = (bunch + 0.5) / 8 * TAU + (k / 7 - 0.5) * 0.5
    const length = 2 + 1.5 * ((n * 5) % 9) / 8
    parts.push(ribbon(angle, 0.55 + 0.11 * (k % 4), 0.1, length, 0.024, 0, 8, (_, v) =>
      [blend('#e2502a', '#ffd070', v), 0.85 - v * 0.6]))
  }
  const bell = (skin: number) => dyed(sheet(48, 8, (u, v, at) => {
    const [angle, lean] = [u * TAU, v * Math.PI * 0.54]
    const lobe = Math.abs(Math.cos(u * 4 * TAU)) ** 0.6
    const radius = Math.sin(lean) * (1 + (0.16 * lobe - 0.1) * v ** 3)
    at.set(Math.cos(angle) * radius, 0.46 * Math.cos(lean) + 0.05 - 0.05 * lobe * v ** 4, Math.sin(angle) * radius)
  }), skin, (u, v) => {
    const spoke = Math.abs(Math.cos(u * 8 * TAU)) < 0.3 && v > 0.35
    return [blend(spoke ? '#a81d12' : '#d8331c', '#ffbf4d', (v - 0.4) * 1.6 - (spoke ? 0.35 : 0)), 0.8 - v * 0.12]
  })
  return mergeGeometries([bell(2), ...parts, bell(3)])
}

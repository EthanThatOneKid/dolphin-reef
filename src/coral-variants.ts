import { BufferAttribute, Color, LatheGeometry, SphereGeometry, Vector2, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, capsule, fade, leaning, painted, rod, sheet, type Shape } from '@/coral-shapes'
import type { Solid } from '@/solids'

/** elkhorn grows a few broad, flat antlers from one stout foot, all reaching up and out like open hands. */
export function elkhorn(random: () => number): Shape {
  const parts: BufferGeometry[] = [
    painted(rod(new Vector3(0, -0.1, 0), new Vector3(0, 0.5, 0), 0.3, 0.2, 8), () => foot),
  ]
  const solids: Solid[] = [capsule(new Vector3(0, 0.1, 0), new Vector3(0, 0.55, 0), 0.24)]
  const finer: Solid[] = []
  const tone = fade('#e06a10', '#fff0a8')
  const blade = (from: Vector3, way: Vector3, side: Vector3, length: number, width: number, depth: number) => {
    // Each blade widens toward its end, as antlers do, and is thick enough to read from its edge.
    const end = from.clone().addScaledVector(way, length)
    const part = sheet(6, 3, (u, v, out) => {
      const around = u * Math.PI * 2
      const wide = width * (0.42 + v * 0.85) * (v > 0.99 ? 0.72 : 1)
      const lift = new Vector3().crossVectors(side, way)
      out.copy(from).addScaledVector(way, length * (v > 0.75 ? 0.75 + (v - 0.75) * 1.3 : v))
        .addScaledVector(side, Math.cos(around) * wide)
        .addScaledVector(lift, Math.sin(around) * 0.07 * (1.25 - v * 0.7))
    })
    const reach = 1 - depth * 0.3
    parts.push(painted(part, (point) => tone(point.distanceTo(from) / length * 0.75 * reach + 0.1 - depth * 0.05)))
    if (depth === 0) return
    for (const turn of depth === 2 ? [-0.72, 0.05, 0.76] : [-0.5, 0.52]) {
      const next = way.clone().addScaledVector(side, turn + (random() - 0.5) * 0.2)
      next.y += 0.22
      next.normalize()
      const across = side.clone().addScaledVector(next, -side.dot(next)).normalize()
      const root = from.clone().addScaledVector(way, length * 0.86).addScaledVector(side, turn * width * 1.1)
      blade(root, next, across, length * 0.74, width * 0.72, depth - 1)
    }
    const bar = capsule(from.clone(), end, width * 0.55)
    if (depth === 2) solids.push(bar)
    else finer.push(bar)
  }
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.571 + random() * 0.5
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const way = out.clone().setY(0.62 + random() * 0.25).normalize()
    blade(new Vector3(0, 0.36, 0), way, new Vector3(-out.z, 0, out.x), 0.72, 0.29, 2)
  }
  return { geometry: mergeGeometries(parts), solids, finer }
}
const foot = new Color('#c9661a')

/** shelves is plate coral: half discs that jut from a leaning spine, each overlapping the one below. */
export function shelves(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const solids: Solid[] = []
  const tone = fade('#127f8c', '#d8ffe9')
  for (let i = 0; i < 7; i++) {
    const [height, reach] = [0.18 + i * 0.24, 1.15 - i * 0.1 + random() * 0.12]
    const turn = (i % 2 ? 0.75 : -0.55) + (random() - 0.5) * 0.5
    const root = new Vector3(0, height, -0.32 + i * 0.03)
    const at = (angle: number, r: number, out: Vector3) => {
      // The rim is scalloped, and turns up like a saucer.
      const far = r * reach * (1 + Math.sin(angle * 9 + i) * 0.035)
      return out.set(Math.sin(angle + turn) * far, height + 0.02 + r * r * 0.17, root.z + Math.cos(angle + turn) * far)
    }
    const top = sheet(18, 3, (u, v, out) => at((u - 0.5) * 3.7, v, out))
    const under = sheet(18, 2, (u, v, out) => {
      at((u - 0.5) * 3.7, v, out)
      out.y -= 0.1 * (1 - v) + 0.045 * (v < 0.9 ? 1 : 0)
    })
    parts.push(painted(top, (point) => tone((point.distanceTo(root) / reach) ** 3 * 1.1)))
    parts.push(painted(under, (point) => tone(point.distanceTo(root) / reach * 0.3)))
    if (i % 2 === 0) {
      const middle = at(0, 0.42, new Vector3())
      const across = new Vector3(Math.cos(turn), 0, -Math.sin(turn)).multiplyScalar(reach * 0.4)
      solids.push(capsule(middle.clone().add(across), middle.clone().sub(across), 0.24))
    }
  }
  return { geometry: mergeGeometries(parts), solids }
}

/** organ is organ-pipe coral: a dome of tight red pipes, each with a pale green flower of tentacles on top. */
export function organ(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const pipe = fade('#b3102a', '#ff4a4a')
  const polyp = fade('#1fae86', '#e6ffe0')
  for (let i = 0; i < 34; i++) {
    const [angle, r] = [i * 2.39996, Math.sqrt((i + 0.5) / 34)]
    const [x, z] = [Math.cos(angle) * r * 0.82, Math.sin(angle) * r * 0.82]
    const top = 1.02 * Math.sqrt(1 - r * r * 0.72) + (random() - 0.5) * 0.14
    parts.push(painted(rod(new Vector3(x * 0.8, -0.1, z * 0.8), new Vector3(x, top, z), 0.075, 0.082, 5), ({ y }) => {
      return pipe(y / top)
    }))
    const flower = new LatheGeometry(
      [[0.03, -0.02], [0.13, 0.06], [0.02, 0.035]].map(([out, y]) => new Vector2(out, y)), 6,
    )
    parts.push(painted(flower, ({ x, z }) => polyp(Math.hypot(x, z) * 9)).translate(x, top, z))
  }
  return {
    geometry: mergeGeometries(parts),
    solids: [ball(0, 0.38, 0, 0.7), capsule(new Vector3(-0.3, 0.4, 0), new Vector3(0.3, 0.4, 0), 0.6)],
  }
}

/** lettuce is a rosette of upright leaves with ruffled, pale edges. */
export function lettuce(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const tone = fade('#2f8a0a', '#f4ff8a')
  for (const [count, radius, height, lean] of [[5, 0.62, 0.62, 0.5], [3, 0.36, 0.9, 0.3], [2, 0.14, 1.05, 0.1]]) {
    for (let i = 0; i < count; i++) {
      const [angle, high, curl] = [
        (i + random() * 0.3) / count * 6.283 + radius * 5, height * (0.9 + random() * 0.2), random() * 6,
      ]
      const span = 4 / count + 0.55
      const leaf = sheet(16, 4, (u, v, out) => {
        const side = (u - 0.5) * span
        // The frill grows quickly toward the edge.
        const frill = Math.sin(u * 25 + curl) * 0.15 * v * v
        const away = radius * (0.35 + v * 0.65) + lean * v * v * 0.6 + frill
        const rise = high * v * (1 - (u * 2 - 1) ** 4 * 0.45) + Math.cos(u * 25 + curl) * 0.06 * v * v
        out.set(Math.cos(angle + side) * away, rise - 0.05, Math.sin(angle + side) * away)
      })
      // Rows come far edge first.
      let index = 0
      parts.push(painted(leaf, () => tone([1.1, 0.42, 0.2, 0.08, 0][Math.floor(index++ / 17)])))
    }
  }
  return { geometry: mergeGeometries(parts), solids: [ball(0, 0.3, 0, 0.62), ball(0, 0.62, 0, 0.34)] }
}

/** bubbles is bubble coral: a heap of taut, pearly grapes. */
export function bubbles(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 24; i++) {
    const t = (i + 0.5) / 24
    const [angle, r] = [i * 2.39996, Math.sqrt(t)]
    const size = 0.2 + random() * 0.09
    const middle = new Vector3(
      Math.cos(angle) * r * 0.78, 0.12 + 0.52 * Math.sqrt(1 - t * 0.9), Math.sin(angle) * r * 0.78,
    )
    // A pale spot on top of each looks like light caught inside.
    const tone = fade('#35a79c', '#ffffff')
    const grape = new SphereGeometry(size, 7, 5).scale(1, 1.12, 1)
    parts.push(painted(grape, ({ y }) => tone(0.2 + y / size * 0.8)).translate(middle.x, middle.y, middle.z))
  }
  return {
    geometry: mergeGeometries(parts), solids: [ball(0, 0.3, 0, 0.62), capsule(X.clone(), X.clone().negate(), 0.5)],
  }
}
const X = new Vector3(0.4, 0.22, 0)

/** whips are sea whips: long, thin, unbranched rods that arch away from one another and nod in the current. */
export function whips(random: () => number): Shape {
  const parts: BufferGeometry[] = []
  const tone = fade('#e0261c', '#ffc640')
  for (let i = 0; i < 9; i++) {
    const [angle, tall, bow] = [i * 2.4 + random() * 0.6, 1.7 + random() * 1.3, 0.35 + random() * 0.95]
    const [outX, outZ] = [Math.cos(angle), Math.sin(angle)]
    const whip = sheet(5, 9, (u, v, out) => {
      const [around, thick] = [u * Math.PI * 2, v > 0.99 ? 0.012 : 0.042 - v * 0.008]
      // Polyps along the rod make it look furry, so it is a little knobbly.
      const r = thick * (1 + Math.sin(v * 80) * 0.2)
      const away = 0.06 + bow * v * v + Math.sin(v * 5 + i) * 0.12 * v
      out.set(outX * away + Math.cos(around) * r, tall * v - 0.05, outZ * away + Math.sin(around) * r)
    })
    parts.push(painted(whip, ({ y }) => tone(y / tall * 1.25 - 0.15)))
  }
  return { geometry: mergeGeometries(parts), solids: [] }
}

/** barrel is a giant barrel sponge: a great ribbed urn, often with a small one at its foot. */
export function barrel(random: () => number): Shape {
  const tone = fade('#8a2a6b', '#ffc9d8')
  const urn = (size: number) => {
    const outline = [
      [0.42, -0.05], [0.56, 0.25], [0.66, 0.65], [0.64, 1.05], [0.52, 1.36], [0.46, 1.42], [0.38, 1.34], [0.42, 0.95],
      [0, 0.6],
    ]
    const lathe = new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), 36)
    const points = lathe.getAttribute('position') as BufferAttribute
    let index = 0
    painted(lathe, ({ y }) => {
      const [ring, turn] = [index % outline.length, Math.floor(index++ / outline.length)]
      return ring > 6 ? inside : tone((turn % 2 ? 0 : 0.55) + y * 0.22)
    })
    for (let i = 0; i < points.count; i++) {
      const [ring, turn] = [i % outline.length, Math.floor(i / outline.length)]
      // Every other line stands out as a rib. The last line closes the seam, so it matches the first.
      const rib = ring < 6 ? 1 + (turn % 2 ? -0.045 : 0.06) : 1
      const lift = ring > 3 ? Math.sin(turn / 36 * 6.283 * 3) * 0.05 : 0
      points.setXYZ(i, points.getX(i) * rib, points.getY(i) + lift, points.getZ(i) * rib)
    }
    lathe.computeVertexNormals()
    return lathe.scale(size, size, size)
  }
  const [small, angle] = [0.42 + random() * 0.12, random() * 6.283]
  const place = leaning(Math.cos(angle) * 0.82, Math.sin(angle) * 0.82, Math.sin(angle) * 0.2, -Math.cos(angle) * 0.2)
  return {
    geometry: mergeGeometries([urn(1), urn(small).applyMatrix4(place)]),
    solids: [
      capsule(new Vector3(0, 0.4, 0), new Vector3(0, 0.86, 0), 0.6),
      capsule(new Vector3(0, 0.15, 0).applyMatrix4(place), new Vector3(0, 0.4, 0).applyMatrix4(place), small * 0.62),
    ],
  }
}
const inside = new Color('#4a1240')

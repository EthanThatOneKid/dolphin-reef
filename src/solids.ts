/** Point is anything with a position that can be moved. A three.js Vector3 is one. */
export type Point = { x: number; y: number; z: number }

/**
 * Solid is something that can't be swum through: every point within "radius" of
 * the line from a to b. When a and b are the same it is a ball.
 */
export type Solid = { a: Point; b: Point; radius: number }

/** Hit is the direction out of whatever was touched, one unit long. */
export type Hit = Point

const CELL = 12
/** push only looks in one cell, so solids are filed this much wider than they are. */
const MARGIN = 1.5

/** keyOf gives every cell its own number. Text would have to be made anew for each question. */
const keyOf = (x: number, z: number) => (x + 4096) * 8192 + z + 4096

/** Solids answers "what is this touching?" quickly, however many things there are. */
export class Solids {
  #cells = new Map<number, Solid[]>()

  /** add files a solid. It may bob up and down afterwards, but must not move sideways. */
  add(solid: Solid): Solid {
    const { a, b, radius } = solid
    const reach = radius + MARGIN
    const [x0, x1] = [Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach].map((value) => Math.floor(value / CELL))
    const [z0, z1] = [Math.min(a.z, b.z) - reach, Math.max(a.z, b.z) + reach].map((value) => Math.floor(value / CELL))
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const key = keyOf(x, z)
        const cell = this.#cells.get(key)
        if (cell) cell.push(solid)
        else this.#cells.set(key, [solid])
      }
    }
    return solid
  }

  /** ball adds a sphere. */
  ball(x: number, y: number, z: number, radius: number): Solid {
    const middle = { x, y, z }
    return this.add({ a: middle, b: middle, radius })
  }

  /** push moves a ball of up to 1.5 out of everything it overlaps, and says which way it was pushed. */
  push(point: Point, radius: number): Hit | undefined {
    const cell = this.#cells.get(keyOf(Math.floor(point.x / CELL), Math.floor(point.z / CELL)))
    if (!cell) return undefined
    const out = { x: 0, y: 0, z: 0 }
    for (const { a, b, radius: size } of cell) {
      const [lx, ly, lz] = [b.x - a.x, b.y - a.y, b.z - a.z]
      const length = lx * lx + ly * ly + lz * lz
      const along = length && Math.min(1, Math.max(0, ((point.x - a.x) * lx + (point.y - a.y) * ly + (point.z - a.z) * lz) / length))
      const [dx, dy, dz] = [point.x - a.x - lx * along, point.y - a.y - ly * along, point.z - a.z - lz * along]
      const distance = Math.hypot(dx, dy, dz)
      const depth = size + radius - distance
      if (depth <= 0) continue
      // Dead centre has no way out, so go up.
      const [nx, ny, nz] = distance > 1e-6 ? [dx / distance, dy / distance, dz / distance] : [0, 1, 0]
      point.x += nx * depth
      point.y += ny * depth
      point.z += nz * depth
      out.x += nx * depth
      out.y += ny * depth
      out.z += nz * depth
    }
    const size = Math.hypot(out.x, out.y, out.z)
    return size > 1e-9 ? { x: out.x / size, y: out.y / size, z: out.z / size } : undefined
  }
}

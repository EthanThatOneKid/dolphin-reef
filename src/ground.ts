import {
  BufferAttribute, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MeshStandardMaterial,
  PlaneGeometry, RedFormat, Vector3,
} from 'three'
import { shaded } from '@/shadows'

/** seeded gives the same "random" numbers for the same seed, so a seed is always the same reef. */
export function seeded(seed: number): () => number {
  return () => {
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

function hash(x: number, z: number) {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** noise is smooth randomness from 0 to 1. */
export function noise(x: number, z: number) {
  const [ix, iz] = [Math.floor(x), Math.floor(z)]
  const [fx, fz] = [x - ix, z - iz]
  const [u, v] = [fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)]
  const near = hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u
  const far = hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u
  return near * (1 - v) + far * v
}

/** Island is a hill that breaks the surface. The height is measured from the sea bed. */
export type Island = readonly [x: number, z: number, height: number, width: number]
/** CITY is the middle of the domed city. */
export const CITY = new Vector3(48, 0, 62)

/** Land is what makes one sea bed differ from another: which part of the endless noise it is cut from, and what stands on it. */
export type Land = { east: number; south: number; islands: readonly Island[]; city: readonly [x: number, z: number] }

/** CLASSIC_LAND is the first reef's. */
export const CLASSIC_LAND: Land = {
  east: 0, south: 0, islands: [[-95, 95, 42, 30], [120, 60, 39, 25], [70, -125, 44, 32], [-125, -70, 38, 24]], city: [48, 62],
}
export let { islands: ISLANDS } = CLASSIC_LAND
let { east, south } = CLASSIC_LAND

/** shapeLand sets the sea bed that floorAt describes. */
export function shapeLand(land: Land): void {
  chart = undefined
  ;({ east, south, islands: ISLANDS } = land)
  CITY.set(land.city[0], 0, land.city[1])
}

/** The chart covers this far from the middle each way, with a height for every metre. */
const CHARTED = 256
const ACROSS = CHARTED * 2 + 1
/** Heights that were looked up before. Places nobody has been yet are NaN. */
let chart: Float32Array | undefined

/**
 * chartFloor makes floorAt remember heights and blend between them, which is much quicker and off by a few centimetres
 * at most. Call it once the world is laid out: where things grow has to come from the exact heights, or worlds would
 * change.
 */
export function chartFloor(): void {
  chart = new Float32Array(ACROSS * ACROSS).fill(NaN)
}

function sounding(known: Float32Array, ix: number, iz: number): number {
  const i = iz * ACROSS + ix
  const height = known[i]
  // Only NaN differs from itself.
  return height === height ? height : known[i] = exactFloor(ix - CHARTED, iz - CHARTED)
}

/** floorAt is the height of the ground. The water's surface is 0. */
export function floorAt(x: number, z: number): number {
  if (!chart || !(Math.abs(x) < CHARTED && Math.abs(z) < CHARTED)) return exactFloor(x, z)
  const [ix, iz] = [Math.floor(x), Math.floor(z)]
  const [u, v, cx, cz] = [x - ix, z - iz, ix + CHARTED, iz + CHARTED]
  const near = sounding(chart, cx, cz) * (1 - u) + sounding(chart, cx + 1, cz) * u
  const far = sounding(chart, cx, cz + 1) * (1 - u) + sounding(chart, cx + 1, cz + 1) * u
  return near * (1 - v) + far * v
}

function exactFloor(x: number, z: number): number {
  let y = noise(x * 0.017 + 9 + east, z * 0.017 + south) * 13 - 32
  y += noise(x * 0.06 + east, z * 0.06 + 4 + south) * 3.4 + noise(x * 0.21, z * 0.21) * 0.8
  // A shallow garden to start in.
  y += 7 * Math.exp(-(x * x + (z - 6) ** 2) / 1400)
  for (const [ix, iz, height, width] of ISLANDS) y += height * Math.exp(-((x - ix) ** 2 + (z - iz) ** 2) / (width * width))
  // Level ground under the city.
  const city = Math.exp(-((x - CITY.x) ** 2 + (z - CITY.z) ** 2) / 700)
  y += (-24 - y) * Math.min(1, city * 1.5)
  return y - Math.max(0, Math.hypot(x, z) - 215) * 0.35
}

/** How wide the ground is, and how many tiles that is each way. */
export const [LAND, TILES] = [640, 180]

/** landMap is a picture of how high the ground is, one point for each corner of its tiles. */
export function landMap(terrain: Mesh): DataTexture {
  const points = terrain.geometry.getAttribute('position')
  const heights = Uint16Array.from({ length: points.count }, (_, i) => DataUtils.toHalfFloat(points.getY(i)))
  const map = new DataTexture(heights, TILES + 1, TILES + 1, RedFormat, HalfFloatType)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

/** newTerrain is the sea bed and the islands. */
export function newTerrain() {
  const geometry = new PlaneGeometry(LAND, LAND, TILES, TILES).rotateX(-Math.PI / 2)
  const points = geometry.getAttribute('position') as BufferAttribute
  const colors = new Float32Array(points.count * 3)
  const [sand, pale, rock, grass, lime] = ['#f3e6b8', '#fffbe6', '#6fae9f', '#3fae12', '#a4e02c'].map((hex) => new Color(hex))
  const color = new Color()
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i), points.getZ(i)]
    const y = floorAt(x, z)
    points.setY(i, y)
    const patch = noise(x * 0.08 + 40, z * 0.08)
    color.copy(sand).lerp(pale, patch)
    if (y < -3) color.lerp(rock, Math.min(1, Math.max(0, noise(x * 0.05, z * 0.05 + 70) * 3 - 1.45)) * 0.75)
    if (y > 1.1) color.copy(grass).lerp(lime, patch)
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 })
  return new Mesh(geometry, shaded(material))
}

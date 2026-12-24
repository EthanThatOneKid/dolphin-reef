import { BufferAttribute, BufferGeometry } from 'three'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'

// Without WebAssembly everything simply keeps its full shape.
const ready = MeshoptSimplifier.supported && await MeshoptSimplifier.ready.then(() => true, () => false)

/**
 * simpler is the same shape with about "share" of its triangles, for when it is far away. It uses the points of the
 * original, so it costs next to no memory. "error" is how far the surface may move, as a share of the whole size.
 */
export function simpler(geometry: BufferGeometry, share: number, error = 0.05): BufferGeometry {
  const { index } = geometry
  const points = geometry.getAttribute('position')
  if (!ready || !index) return geometry
  const [indices] = MeshoptSimplifier.simplify(
    new Uint32Array(index.array), new Float32Array(points.array), 3, Math.floor(index.count * share / 3) * 3, error,
  )
  const far = new BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) far.setAttribute(name, attribute)
  return far.setIndex(new BufferAttribute(points.count > 65535 ? indices : new Uint16Array(indices), 1))
}

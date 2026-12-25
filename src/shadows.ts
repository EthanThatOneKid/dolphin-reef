import { Vector3, Vector4, type MeshStandardMaterial, type Quaternion } from 'three'

/** The sand has room for this many shadows at once: those nearest to the camera. */
const MOST = 16
/** Shadows fade out between these distances from the camera. */
const [FADES, GONE] = [45, 65]
const LISTED = 64

type Cast = { at: Vector3; sin: number; cos: number; long: number; wide: number; away: number }
const casts = Array.from({ length: LISTED }, (): Cast => (
  { at: new Vector3(), sin: 0, cos: 1, long: 0, wide: 0, away: 0 }
))
let count = 0

/** Where each shadow falls from and its half length, then the way it points, its half width and its strength. */
const places = Array.from({ length: MOST }, () => new Vector4())
const ways = Array.from({ length: MOST }, () => new Vector4())
const uniforms = { uShades: { value: 0 }, uShadeAt: { value: places }, uShadeWay: { value: ways } }

const nose = new Vector3()

/** castShadow asks for a soft shadow below something, for this frame. "long" and "wide" are half its size. */
export function castShadow(at: Vector3, turn: Quaternion, long: number, wide: number): void {
  if (count === LISTED) return
  const cast = casts[count++]
  nose.set(0, 0, 1).applyQuaternion(turn)
  const level = Math.hypot(nose.x, nose.z)
  cast.at.copy(at)
  // Something pointing straight up or down has a round shadow.
  cast.sin = level > 0.01 ? nose.x / level : 0
  cast.cos = level > 0.01 ? nose.z / level : 1
  cast.long = Math.max(wide, long * level)
  cast.wide = wide
}

/** settleShadows hands the shadows of this frame to the sand. Call it once everything has moved. */
export function settleShadows(viewer: Vector3): number {
  const seen = casts.slice(0, count)
  count = 0
  for (const cast of seen) cast.away = Math.hypot(cast.at.x - viewer.x, cast.at.z - viewer.z)
  const near = seen.filter(({ away }) => away < GONE).sort((a, b) => a.away - b.away).slice(0, MOST)
  near.forEach(({ at, sin, cos, long, wide, away }, i) => {
    places[i].set(at.x, at.y, at.z, long)
    ways[i].set(sin, cos, wide, Math.min(1, (GONE - away) / (GONE - FADES)))
  })
  return uniforms.uShades.value = near.length
}

/** shaded makes a ground material show the shadows. They lie straight below, which tells best how high something is. */
export function shaded(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = `
      uniform int uShades; uniform vec4 uShadeAt[${MOST}]; uniform vec4 uShadeWay[${MOST}];
      ${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
      #ifdef USE_FOG
        vec3 ground = cameraPosition + vFogRay;
        float light = 1.0;
        for (int i = 0; i < ${MOST}; i++) {
          if (i >= uShades) break;
          vec4 from = uShadeAt[i], way = uShadeWay[i];
          float high = from.y - ground.y;
          if (high < 0.0) continue;
          vec2 off = ground.xz - from.xz;
          // Higher up, the shadow is wider, softer and fainter.
          vec2 p = vec2(dot(off, vec2(way.y, -way.x)), dot(off, way.xy)) / (vec2(way.z, from.w) + 0.15 + high * 0.09);
          light *= 1.0 - (1.0 - smoothstep(0.0, 1.0, length(p))) * way.w * 0.85 / (1.0 + high * 0.06);
        }
        outgoingLight *= mix(vec3(0.12, 0.3, 0.42), vec3(1.0), light);
      #endif
      #include <opaque_fragment>`)
  }
  return material
}

import {
  AdditiveBlending, BackSide, BufferAttribute, DoubleSide, DynamicDrawUsage, Fog, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderChunk, ShaderMaterial, SphereGeometry, Vector3, Vector4,
  type Camera, type Texture,
} from 'three'
import { LAND, TILES } from '@/ground'

/** SUN points at the sun. The shaders repeat it as a constant. */
export const SUN = new Vector3(0.25, 0.44, 0.86).normalize()

/** sea holds what every water shader reads: seconds passed, and 1 when the camera is underwater. */
export const sea = { time: { value: 0 }, under: { value: 1 } }

/**
 * ring is the light of a sonar call: where it started, and how far it has come. 0 is no call. Things light up
 * as it passes, and creatures go on glowing for a while.
 */
export const ring = { from: new Vector3(), reach: 0 }

/** Rings spreading over the surface: x, z, when they began, and how big the splash was. The oldest makes way. */
const rings = Array.from({ length: 10 }, () => new Vector4(0, 0, -100, 0))
let nextRing = 0

/** spread starts a ring on the surface. Size 1 is a dolphin landing. */
export function spread(x: number, z: number, size: number): void {
  rings[nextRing++ % rings.length].set(x, z, sea.time.value, size)
}

/** All colours here are written as they appear on screen. */
const GLSL = `
const vec3 SUN = vec3(0.2506, 0.4411, 0.8621);
float hash(vec2 p) {
  // No sin(): graphics cards round it differently, which tears the clouds.
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float caustic(vec2 p, float t) {
  // Two warped, turned webs of light. Where they cross is brightest.
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.37 + 4.0;
  for (int i = 0; i < 3; i++) {
    p += sin(p.yx * 1.25 + vec2(t * 0.8, -t * 0.6) + float(i) * 1.9) * 0.62;
    q += sin(q.yx * 1.15 + vec2(-t * 0.7, t * 0.9) + float(i) * 2.3) * 0.7;
  }
  float a = 1.0 - abs(sin(p.x) + sin(p.y)) * 0.5, b = 1.0 - abs(sin(q.x) + sin(q.y)) * 0.5;
  return pow(a, 5.0) * pow(b, 2.0) * 0.9 + pow(b, 9.0) * 0.3;
}
vec3 waterColor(vec3 d) {
  // Turquoise on the sun's side turns to ultramarine behind it, and to navy below.
  float toward = dot(d, SUN), s = max(toward, 0.0);
  vec3 c = mix(vec3(0.02, 0.25, 0.7), vec3(0.02, 0.56, 0.83), smoothstep(-0.75, 0.7, toward));
  c = mix(vec3(0.01, 0.1, 0.43), c, smoothstep(-0.75, 0.06, d.y));
  c = mix(c, vec3(0.34, 0.86, 0.96), smoothstep(0.05, 0.9, d.y));
  // A blush of violet round the sun. Blending, not adding, keeps it from washing out to white.
  c = mix(c, vec3(0.88, 0.6, 0.98), 0.5 * pow(s, 5.0));
  return c + vec3(0.34, 0.2, 0.2) * pow(s, 40.0);
}
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(vec3(0.74, 0.95, 1.0), vec3(0.16, 0.6, 0.95), smoothstep(0.0, 0.32, h));
  c = mix(c, vec3(0.02, 0.29, 0.76), smoothstep(0.25, 0.95, h));
  float s = max(dot(d, SUN), 0.0);
  return c + vec3(1.0, 0.95, 0.75) * (pow(s, 1400.0) * 1.5 + pow(s, 90.0) * 0.3 + pow(s, 7.0) * 0.1);
}
float haze(float dist, float under) { return 1.0 - exp(-dist * mix(0.0016, 0.0115, under)); }
vec3 distant(vec3 d, float under) { return mix(vec3(0.74, 0.95, 1.0), waterColor(d), under); }
`

/**
 * installWater swaps three's fog for the sea, so every stock material picks up
 * the water's colour and the light rippling over it. The two numbers a linear
 * fog carries become the time, and whether the camera is underwater plus how far the
 * sonar ring has come. The fog's colour is where that ring started. A material
 * that defines OWN_CAUSTIC draws its own rippling light, so it gets none here.
 */
export function installWater() {
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogRay;\n#endif'
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogRay = mvPosition.xyz * mat3(viewMatrix);\n#endif'
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vFogRay;
    ${GLSL}
  #endif`
  ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float seaDistance = length(vFogRay), seaUnder = min(fogFar, 1.0);
    vec3 seaPoint = cameraPosition + vFogRay;
    #ifndef OWN_CAUSTIC
    if (seaPoint.y < 0.0 && seaDistance < 110.0) {
      vec3 seaNormal = normalize(cross(dFdx(vFogRay), dFdy(vFogRay)));
      float lit = smoothstep(-0.1, 0.8, seaNormal.y) * exp(seaPoint.y * 0.022);
      float web = caustic((seaPoint.xz - SUN.xz * seaPoint.y) * 0.62, fogNear);
      gl_FragColor.rgb *= 1.0 + web * lit * 0.95;
    }
    #endif
    // The era's look is oversaturated.
    gl_FragColor.rgb = max(mix(vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11))), gl_FragColor.rgb, 1.3), 0.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, distant(vFogRay / seaDistance, seaUnder), haze(seaDistance, seaUnder));
    if (fogFar > 1.0) {
      float gone = distance(seaPoint, fogColor), behind = fogFar - 1.0 - gone;
      float front = exp(-behind * behind * 0.5) + step(0.0, behind) * exp(-behind * 0.22) * 0.3;
      float glow = front * 0.75;
      #ifdef CREATURE
      glow = max(glow, smoothstep(0.0, 2.0, behind) * (1.0 - smoothstep(60.0, 190.0, behind)) * 0.5);
      #endif
      gl_FragColor.rgb += vec3(0.25, 1.0, 0.9) * glow * (1.0 - smoothstep(45.0, 75.0, gone)) * exp(-seaDistance * 0.012);
    }
  #endif`
  const fog = new Fog(0xffffff, 0, 1)
  // These are places, not colours, so three must not adjust them for the screen.
  fog.color.getRGB = (target) => Object.assign(target, { r: ring.from.x, g: ring.from.y, b: ring.from.z })
  return fog
}

/** newBackdrop is the far distance: open water below the surface, sky, clouds and aurora above. */
export function newBackdrop() {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, uniforms: { uTime: sea.time, uUnder: sea.under },
    vertexShader: `varying vec3 vRay;
      void main() { vRay = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }`,
    fragmentShader: `uniform float uTime, uUnder; varying vec3 vRay; ${GLSL}
      float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1) * 0.27 + noise(p * 4.3) * 0.14 + noise(p * 8.9) * 0.09; }
      void main() {
        vec3 d = normalize(vRay);
        if (uUnder > 0.5) { gl_FragColor = vec4(waterColor(d), 1.0); return; }
        vec3 c = skyColor(d);
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.16);
          for (int i = 0; i < 2; i++) {
            float k = float(i);
            float bank = d.y - 0.42 - k * 0.17 - 0.1 * sin(atan(d.x, d.z) * (2.0 + k) + uTime * 0.06 + k * 2.0);
            float curtain = smoothstep(-0.02, 0.02, bank) * exp(-max(bank, 0.0) * 6.5);
            curtain *= 0.55 + 0.45 * noise(vec2(atan(d.x, d.z) * 22.0 + uTime * 0.25, k));
            c += mix(vec3(0.3, 1.0, 0.45), vec3(0.2, 0.85, 1.0), k) * curtain * 0.42;
          }
          float cloud = smoothstep(0.5, 0.78, fbm(p * 1.15 + uTime * 0.006)) * smoothstep(0.0, 0.14, d.y);
          float shade = fbm(p * 1.15 + SUN.xz * 0.16 + uTime * 0.006);
          c = mix(c, mix(vec3(1.0), vec3(0.72, 0.87, 0.98), smoothstep(0.45, 0.85, shade)), cloud * 0.93);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const dome = new Mesh(new SphereGeometry(1, 48, 24), material)
  dome.renderOrder = -10
  dome.frustumCulled = false
  return dome
}

/** newSurface is the top of the water, seen from both sides. "land" is how high the ground is, for the foam. */
export function newSurface(land: Texture) {
  const geometry = new PlaneGeometry(1400, 1400, 130, 130).rotateX(-Math.PI / 2)
  // Pull the points toward the middle, where the waves can be seen.
  const points = geometry.getAttribute('position') as BufferAttribute
  for (let i = 0; i < points.count; i++) {
    points.setX(i, Math.sign(points.getX(i)) * Math.abs(points.getX(i) / 700) ** 2.2 * 700)
    points.setZ(i, Math.sign(points.getZ(i)) * Math.abs(points.getZ(i) / 700) ** 2.2 * 700)
  }
  const material = new ShaderMaterial({
    side: DoubleSide, transparent: true,
    uniforms: { uTime: sea.time, uUnder: sea.under, uRings: { value: rings }, uLand: { value: land } },
    vertexShader: `uniform float uTime; varying vec3 vPoint;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        float near = exp(-length(position.xz) * 0.02);
        p.y += near * (0.2 * sin(p.x * 0.33 + uTime * 1.1) + 0.15 * sin(p.z * 0.46 - uTime * 0.9) + 0.07 * sin((p.x + p.z) * 0.9 + uTime * 1.7));
        vPoint = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `uniform float uTime, uUnder; uniform vec4 uRings[${rings.length}]; uniform sampler2D uLand;
      varying vec3 vPoint; ${GLSL}
      // Rings bend the light in xy, and leave a little foam in z.
      vec3 ringsAt(vec2 p) {
        vec3 sum = vec3(0.0);
        for (int i = 0; i < ${rings.length}; i++) {
          float age = uTime - uRings[i].z, size = uRings[i].w;
          if (age > 5.0) continue;
          vec2 off = p - uRings[i].xy;
          float gone = length(off), wide = 0.35 + age * 0.22;
          float band = (gone - 0.5 - age * 2.6) / wide;
          float fade = size * exp(-age * 0.75) * (1.0 - smoothstep(4.0, 5.0, age));
          // A crest with smaller ones behind it.
          float second = band + 3.0, third = band + 6.0;
          float crests = exp(-band * band * 0.5) + 0.5 * exp(-second * second * 0.5) + 0.25 * exp(-third * third * 0.5);
          sum.xy += off / max(gone, 0.1) * cos(band * 2.0) * crests * fade * 7.0;
          sum.z += crests * fade * 0.8 + exp(-gone * gone / (0.6 + age * 4.0)) * fade * 0.5;
        }
        return sum;
      }
      // Foam runs up the shore and back, in broken lines.
      float shoreFoam(vec2 p) {
        float depth = -texture2D(uLand, ((p + ${LAND / 2}.0) / ${LAND}.0 * ${TILES}.0 + 0.5) / ${TILES + 1}.0).r;
        if (depth > 3.5) return 0.0;
        float torn = noise(p * 0.9 + uTime * 0.12) * 0.6 + noise(p * 2.7 - uTime * 0.2) * 0.4;
        float lap = sin(uTime * 0.8 + noise(p * 0.07) * 9.0);
        float edge = 1.0 - smoothstep(0.1, 1.5 + 0.7 * lap, depth);
        float line = exp(-pow((depth - 2.7 + 0.6 * lap) * 2.6, 2.0));
        return clamp(edge * (0.55 + torn * 0.8) + line * smoothstep(0.35, 0.65, torn) * 0.8, 0.0, 1.0);
      }
      vec2 ripple(vec2 p) {
        vec2 g = vec2(0.0);
        float size = 1.0;
        for (int i = 0; i < 5; i++) {
          float a = float(i) * 2.1 + 0.4;
          vec2 way = vec2(cos(a), sin(a));
          float k = 0.32 * pow(1.75, float(i));
          g += way * cos(dot(p, way) * k + uTime * sqrt(k) * 2.0 + sin(dot(p, way.yx) * k * 0.6)) * size;
          size *= 0.82;
        }
        return g;
      }
      void main() {
        vec3 ray = vPoint - cameraPosition;
        float dist = length(ray);
        vec3 d = ray / dist;
        vec3 rings = ringsAt(vPoint.xz);
        vec2 g = ripple(vPoint.xz) / (1.0 + dist * 0.022) + rings.xy;
        float foam = clamp(shoreFoam(vPoint.xz) + rings.z, 0.0, 1.0);
        if (uUnder > 0.5) {
          // Looking up: the sky shows through a bright round window, the rest mirrors the deep.
          vec3 n = normalize(vec3(g.x * 0.07, 1.0, g.y * 0.07));
          float window = smoothstep(0.42, 0.72, dot(d, n));
          vec3 mirrored = waterColor(vec3(d.x, -d.y, d.z));
          vec3 c = mix(mix(mirrored, vec3(0.06, 0.62, 0.9), 0.55), vec3(0.72, 0.98, 1.0), window);
          c += vec3(0.75, 0.9, 0.8) * caustic(vPoint.xz * 0.3 + g * 0.12, uTime) * (0.3 + 0.55 * window);
          vec3 bent = normalize(d + vec3(g.x, 0.0, g.y) * 0.06);
          float glare = max(dot(bent, SUN), 0.0);
          c += vec3(1.0, 0.95, 0.85) * pow(glare, 150.0);
          c = mix(c, vec3(0.95, 0.72, 1.0), pow(glare, 8.0) * 0.4);
          c = mix(c, vec3(0.86, 0.98, 1.0), foam * 0.45);
          gl_FragColor = vec4(mix(c, waterColor(d), haze(dist, 1.0)), 0.93);
          return;
        }
        vec3 n = normalize(vec3(-g.x * 0.09, 1.0, -g.y * 0.09));
        float edge = 0.04 + 0.96 * pow(1.0 - max(dot(-d, n), 0.0), 5.0);
        vec3 bounce = reflect(d, n);
        bounce.y = abs(bounce.y);
        vec3 body = mix(vec3(0.0, 0.42, 0.72), vec3(0.08, 0.8, 0.84), smoothstep(-1.6, 1.8, g.x + g.y));
        // Bluer out past the islands, where the bottom drops away.
        body = mix(body, vec3(0.0, 0.27, 0.64), smoothstep(130.0, 380.0, length(vPoint.xz)) * 0.7);
        body += vec3(0.5, 0.75, 0.6) * caustic(vPoint.xz * 0.22, uTime * 0.8) * 0.28;
        vec3 c = mix(body, skyColor(bounce), clamp(edge, 0.0, 0.85));
        c += vec3(1.0, 0.98, 0.85) * pow(max(dot(bounce, SUN), 0.0), 900.0) * 1.1;
        c = mix(c, vec3(0.97, 1.0, 1.0), foam * 0.85);
        gl_FragColor = vec4(mix(c, vec3(0.74, 0.95, 1.0), haze(dist, 0.0)), 0.9);
      }`,
  })
  const surface = new Mesh(geometry, material)
  surface.frustumCulled = false
  surface.renderOrder = 1
  // From below, the glow of the hoops is drawn over it. From above, it still has to hide what is under water.
  surface.onBeforeRender = () => { material.depthWrite = sea.under.value < 0.5 }
  return surface
}

/** Shafts are the slanted beams of sunlight that hang in the water around the camera. */
export class Shafts {
  mesh: Mesh
  static readonly COUNT = 26

  constructor() {
    const plane = new PlaneGeometry(1, 1, 1, 12).translate(0, -0.5, 0)
    const geometry = new InstancedBufferGeometry()
    geometry.index = plane.index
    geometry.setAttribute('position', plane.getAttribute('position'))
    const seeds = new Float32Array(Shafts.COUNT * 4).map(() => Math.random())
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4))
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { uTime: sea.time },
      vertexShader: `uniform float uTime; attribute vec4 aSeed;
        varying vec2 vAt; varying float vGlow; varying vec3 vTint;
        void main() {
          // Each beam stays put in the world and wraps to the far side once left behind.
          vec2 cell = vec2(110.0);
          vec2 home = aSeed.xy * cell + vec2(uTime * 0.25, 0.0);
          vec2 base = cameraPosition.xz + mod(home - cameraPosition.xz + cell * 0.5, cell) - cell * 0.5;
          float reach = 24.0 + aSeed.z * 16.0;
          vec3 p = vec3(base.x, position.y * reach, base.y);
          p.xz -= vec2(0.2506, 0.8621) / 0.4411 * -position.y * reach * 0.45;
          vec2 side = normalize(vec2(base.y - cameraPosition.z, cameraPosition.x - base.x) + 0.001);
          p.xz += side * position.x * (2.0 + aSeed.w * 5.0) * (1.0 - position.y * 0.9);
          vAt = vec2(position.x * 2.0, -position.y);
          // Beams near the sun blush like the water behind them.
          float toward = dot(normalize(p - cameraPosition), vec3(0.2506, 0.4411, 0.8621));
          vTint = mix(vec3(0.5, 0.92, 1.0), vec3(1.0, 0.84, 0.98), smoothstep(0.35, 1.0, toward));
          float away = distance(base, cameraPosition.xz);
          vGlow = smoothstep(6.0, 18.0, away) * (1.0 - smoothstep(38.0, 55.0, away));
          vGlow *= 0.55 + 0.45 * sin(uTime * (0.3 + aSeed.w * 0.5) + aSeed.z * 20.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 vAt; varying float vGlow; varying vec3 vTint;
        void main() {
          float across = pow(max(1.0 - abs(vAt.x), 0.0), 1.6);
          gl_FragColor = vec4(vTint, across * pow(1.0 - vAt.y, 1.3) * vGlow * 0.3);
        }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
  }
}

type Bubble = { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number; drop: boolean }

/** Pearl is one thing to collect. */
export type Pearl = { x: number; y: number; z: number; taken: boolean }

/** Bubbles draws every glossy round thing: drifting bubbles, splash drops and pearls. */
export class Bubbles {
  mesh: Mesh
  #loose: Bubble[] = []
  #next = 0
  #place: InstancedBufferAttribute
  #look: InstancedBufferAttribute
  #pearls: readonly Pearl[]
  static readonly AMBIENT = 150
  static readonly LOOSE = 260

  constructor(pearls: readonly Pearl[]) {
    this.#pearls = pearls
    const total = Bubbles.LOOSE + pearls.length
    const plane = new PlaneGeometry(2, 2)
    const geometry = new InstancedBufferGeometry()
    geometry.index = plane.index
    geometry.setAttribute('position', plane.getAttribute('position'))
    this.#place = new InstancedBufferAttribute(new Float32Array(total * 4), 4).setUsage(DynamicDrawUsage)
    // 0 bubble, 1 pearl, 2 water drop.
    this.#look = new InstancedBufferAttribute(new Float32Array(total), 1).setUsage(DynamicDrawUsage)
    geometry.setAttribute('aPlace', this.#place)
    geometry.setAttribute('aLook', this.#look)
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: sea.time, uUnder: sea.under },
      vertexShader: `attribute vec4 aPlace; attribute float aLook; varying vec2 vAt; varying float vLook, vFar; varying vec3 vSeed;
        void main() {
          vec4 p = viewMatrix * vec4(aPlace.xyz, 1.0);
          vAt = position.xy; vLook = aLook; vFar = length(p.xyz); vSeed = aPlace.xyz;
          p.xy += position.xy * aPlace.w;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `uniform float uTime, uUnder; varying vec2 vAt; varying float vLook, vFar; varying vec3 vSeed;
        float spot(vec2 p, vec2 at, vec2 size) { return 1.0 - smoothstep(0.55, 1.0, length((p - at) / size)); }
        void main() {
          float r = length(vAt);
          if (r > 1.0) discard;
          vec4 c;
          if (vLook > 1.5) {
            c = vec4(vec3(0.85, 0.98, 1.0), (1.0 - smoothstep(0.3, 1.0, r)) * 0.8);
          } else if (vLook > 0.5) {
            // A gel orb: dark at the top, lit from below, with a hard white shine and a halo.
            vec2 p = vAt / 0.52;
            float inside = 1.0 - smoothstep(0.95, 1.0, length(p));
            vec3 gel = mix(vec3(0.93, 0.45, 0.0), vec3(1.0, 0.95, 0.45), smoothstep(0.5, -0.95, p.y));
            gel = mix(gel, vec3(0.8, 0.36, 0.0), smoothstep(0.78, 1.0, length(p)) * 0.6);
            gel = mix(gel, vec3(1.0), spot(p, vec2(0.0, 0.48), vec2(0.68, 0.42)) * (0.45 + 0.5 * smoothstep(0.1, 0.9, p.y)));
            float halo = pow(max(1.0 - r, 0.0), 1.8) * (0.75 + 0.2 * sin(uTime * 3.0 + vSeed.x));
            c = vec4(mix(vec3(1.0, 0.93, 0.55), gel, inside), max(inside, halo));
          } else {
            float rim = pow(r, 5.0) * (1.0 - smoothstep(0.95, 1.0, r));
            vec3 film = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + r * 4.0 + vAt.y * 2.5 + vSeed.z);
            vec3 tint = mix(vec3(0.75, 0.98, 1.0), film, 0.32);
            float shine = spot(vAt, vec2(-0.36, 0.42), vec2(0.3, 0.2));
            float crescent = smoothstep(0.62, 0.8, r) * (1.0 - smoothstep(0.84, 0.95, r)) * smoothstep(0.35, 0.95, dot(vAt, vec2(0.6, -0.8)));
            c = vec4(mix(tint, vec3(1.0), max(shine, crescent)), max(rim * 0.85 + 0.07, max(shine * 0.95, crescent * 0.75)));
          }
          c.a *= exp(-vFar * mix(0.003, 0.016, uUnder)) * smoothstep(0.6, 2.2, vFar);
          gl_FragColor = c;
        }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    for (let i = 0; i < Bubbles.LOOSE; i++) {
      this.#loose.push({ x: 0, y: 99, z: 0, vx: 0, vy: 0, vz: 0, size: 0, life: 0, drop: false })
    }
  }

  /** burst throws out bubbles, or drops of water when above the surface. */
  burst(x: number, y: number, z: number, count: number, force: number, drop = false) {
    for (let i = 0; i < count; i++) {
      const bubble = this.#loose[Bubbles.AMBIENT + this.#next]
      this.#next = (this.#next + 1) % (Bubbles.LOOSE - Bubbles.AMBIENT)
      const [angle, out] = [Math.random() * 6.283, Math.random() * force]
      Object.assign(bubble, {
        x: x + Math.cos(angle) * 0.3, y, z: z + Math.sin(angle) * 0.3,
        vx: Math.cos(angle) * out, vz: Math.sin(angle) * out, vy: (0.4 + Math.random()) * force * (drop ? 1.3 : 0.25),
        size: (drop ? 0.05 : 0.04) + Math.random() ** 3 * (drop ? 0.16 : 0.22), life: 1.2 + Math.random() * 1.6, drop,
      })
    }
  }

  update(camera: Camera, dt: number) {
    const { x: cx, y: cy, z: cz } = camera.position
    const place = this.#place.array
    this.#loose.forEach((b, i) => {
      if (i < Bubbles.AMBIENT) {
        // These drift forever, reappearing near the camera when they reach the top or fall behind.
        if (b.y > -0.4 || Math.hypot(b.x - cx, b.z - cz) > 42) {
          const [angle, away] = [Math.random() * 6.283, 5 + Math.random() * 35]
          b.x = cx + Math.cos(angle) * away
          b.z = cz + Math.sin(angle) * away
          b.y = Math.min(-1, cy) - 14 + Math.random() * 24
          b.size = 0.05 + Math.random() ** 4 * 0.75
          if (b.y > -0.5) b.y = -2 - Math.random() * 20
        }
        b.y += (0.5 + b.size * 1.4) * dt
        b.x += Math.sin(sea.time.value * 1.5 + i) * 0.25 * dt
      } else if (b.life > 0) {
        b.life -= dt
        b.vy += (b.drop ? -13 : 1.6) * dt
        const drag = b.drop ? 1 : Math.exp(-2 * dt)
        b.x += (b.vx *= drag) * dt
        b.y += (b.vy *= drag) * dt
        b.z += (b.vz *= drag) * dt
        if (b.life <= 0 || (b.drop ? b.y < -0.3 : b.y > -0.1)) b.life = b.size = 0
      }
      place[i * 4] = b.x
      place[i * 4 + 1] = b.y
      place[i * 4 + 2] = b.z
      place[i * 4 + 3] = b.size
      this.#look.array[i] = b.drop ? 2 : 0
    })
    this.#pearls.forEach((pearl, n) => {
      const i = Bubbles.LOOSE + n
      place.set([pearl.x, pearl.y + Math.sin(sea.time.value * 1.6 + n) * 0.16, pearl.z, pearl.taken ? 0 : 1.15], i * 4)
      this.#look.array[i] = 1
    })
    this.#place.needsUpdate = true
    this.#look.needsUpdate = true
  }
}

/** newGlass is the clear, faintly rainbow skin of the giant bubbles. */
export function newGlass() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uUnder: sea.under },
    vertexShader: `varying vec3 vPoint, vNormalW;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        vPoint = p.xyz; vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `uniform float uUnder; varying vec3 vPoint, vNormalW; ${GLSL}
      void main() {
        vec3 ray = vPoint - cameraPosition;
        float dist = length(ray);
        vec3 d = ray / dist, n = normalize(vNormalW);
        float face = abs(dot(d, n));
        float rim = pow(1.0 - face, 2.6);
        vec3 film = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + face * 9.0 + n.y * 3.0);
        vec3 c = mix(vec3(0.8, 0.98, 1.0), film, 0.3);
        // The wide, soft-edged shine that sat on every icon of the time.
        float shine = smoothstep(0.35, 0.75, n.y) * (1.0 - smoothstep(0.86, 0.93, n.y)) * 0.42;
        shine += pow(max(dot(reflect(d, n), SUN), 0.0), 90.0);
        float alpha = clamp(rim * 0.85 + shine + 0.05, 0.0, 1.0);
        gl_FragColor = vec4(mix(mix(c, vec3(1.0), shine), distant(d, uUnder), haze(dist, uUnder)), alpha);
      }`,
  })
}

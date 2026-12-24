import { Vector3, type BufferGeometry } from 'three'
import { ball, BENT_NORMAL, blade, dot, eyes, glsl, hull, join, paint, skinOf, steps, whip } from '@/life/anatomy'

/** In these shapes uv.x says which part of the body a point belongs to, and uv.y how far out along it (0 to 1). */
const [FLIPPER, HIND, HEAD] = [1, 2, 3]

/**
 * A turtle flies: its front flippers beat up and down and twist, the hind ones trail as rudders.
 * Mood: phase, effort, how far the flippers are swept back, how far the head is lowered.
 */
export const TURTLE_MOTION = `
  float side = position.x < 0.0 ? -1.0 : 1.0;
  float slope = 0.0;
  if (uv.x > 0.5 && uv.x < 1.5) {
    float out_ = uv.y;
    float swing = 0.95 * aMood.y * sin(aMood.x - out_ * 0.7);
    transformed.y += out_ * (swing - 0.12);
    transformed.y += (position.z - 0.5 + out_ * 0.55) * out_ * aMood.y * cos(aMood.x);
    transformed.z -= out_ * (0.5 * aMood.z + 0.3 * aMood.y * cos(aMood.x));
    transformed.x -= side * out_ * (0.3 * swing * swing + 0.35 * aMood.z);
    slope = side * swing * 0.7;
  } else if (uv.x > 1.5 && uv.x < 2.5) {
    transformed.y += uv.y * 0.14 * sin(aMood.x * 0.5 + side);
  } else if (uv.x > 2.5) {
    transformed.y -= aMood.w * 0.45 * uv.y;
  }
  float nx = objectNormal.x - slope * objectNormal.y;
  float ny = objectNormal.y;
  float nz = objectNormal.z;
  ${BENT_NORMAL}`

const SHELL = [
  [-1.08, 0.02, 0.02, 0.05], [-0.95, 0.12, 0.08, 0.28], [-0.5, 0.33, 0.15, 0.63], [0, 0.44, 0.18, 0.8],
  [0.45, 0.41, 0.17, 0.8],
  [0.75, 0.29, 0.14, 0.62], [0.92, 0.12, 0.1, 0.36], [0.97, 0.02, 0.02, 0.1],
] as const

/** turtleShape is a green sea turtle: brown plates with pale seams, olive flippers with pale rims, a small head. */
export function turtleShape(): BufferGeometry {
  const skin = skinOf(SHELL)
  const at = new Vector3()
  const top = (x: number, z: number) => {
    const wide = skin(0, z, at).x
    return skin(Math.acos(Math.max(-1, Math.min(1, x / wide))), z, at).y
  }
  const parts = [paint(hull(SHELL, 20, steps(-1.08, 0.97, 16)), ({ y }) => y < -0.02 ? '#f8e9b0' : '#e2c680')]
  // The plates: a row down the middle, and larger ones on each side.
  const plates = [
    ...[0.66, 0.34, 0, -0.34, -0.66].map((z, i) => [0, z, 0.2 - Math.abs(i - 1.5) * 0.012, 0.86]),
    ...[-1, 1].flatMap((side) => [
      [side * 0.4, 0.55, 0.17, 0.9], [side * 0.43, 0.19, 0.21, 0.86], [side * 0.42, -0.2, 0.2, 0.9],
      [side * 0.32, -0.55, 0.15, 1],
    ]),
  ]
  for (const [x, z, size, long] of plates) {
    parts.push(
      paint(dot(x, z, size, top, { long, lift: 0.014 }), '#7a4f1c'),
      paint(dot(x, z, size * 0.55, top, { long, lift: 0.028 }), '#a87430'),
    )
  }
  // Small plates round the rim.
  for (let i = 0; i < 22; i++) {
    const angle = i / 22 * 6.283
    const z = -0.05 + Math.cos(angle) * 0.85
    parts.push(paint(dot(Math.sin(angle) * 0.93 * skin(0, z, at).x, z, 0.075, top, { lift: 0.012 }), '#7a4f1c'))
  }
  const [olive, pale] = ['#5f7a3a', '#f2e6a8']
  const head = [
    [0.8, 0.13, 0.13, 0.15, 0.02], [1.05, 0.17, 0.15, 0.18, 0.05], [1.28, 0.17, 0.15, 0.17, 0.05],
    [1.45, 0.09, 0.1, 0.1, 0.01], [1.52, 0.01, 0.01, 0.02, -0.01],
  ]
  const nod = ({ z }: Vector3) => Math.max(0, z - 0.8)
  parts.push(paint(hull(head, 10, steps(0.8, 1.52, 8)), ({ y }) => y < -0.03 ? pale : olive, HEAD, nod))
  for (const eye of eyes(0.14, 0.08, 1.3, 0.058)) parts.push(paint(eye, '#0a0d16', HEAD, nod))
  for (const side of [-1, 1]) {
    const front = blade([
      [[side * 0.5, 0, 0.78], [side * 0.5, 0, 0.32], 0.07], [[side * 0.95, 0, 0.72], [side * 0.9, 0, 0.18], 0.055],
      [[side * 1.45, 0, 0.36], [side * 1.32, 0, -0.06], 0.035], [[side * 1.86, 0, -0.22], [side * 1.8, 0, -0.32], 0.01],
    ], [0, 1, 0], 10, 9)
    const out = ({ x }: Vector3) => Math.min(1, Math.max(0, (Math.abs(x) - 0.5) / 1.36))
    parts.push(paint(front, ({ y }) => Math.abs(y) < 0.012 ? pale : y < 0 ? '#e8dc9c' : olive, FLIPPER, out))
    const hind = blade([
      [[side * 0.3, -0.02, -0.72], [side * 0.22, -0.02, -0.95], 0.05],
      [[side * 0.6, -0.04, -0.98], [side * 0.36, -0.04, -1.22], 0.035],
      [[side * 0.7, -0.05, -1.32], [side * 0.56, -0.05, -1.4], 0.01],
    ], [0, 1, 0], 8, 4)
    parts.push(paint(
      hind, ({ y }) => y < -0.05 ? '#e8dc9c' : olive, HIND, ({ z }) => Math.min(1, Math.max(0, (-0.75 - z) / 0.65)),
    ))
  }
  return join(parts)
}

/** Length of an octopus's arm, and where it starts. */
const [ARM, ROOT] = [1.45, 0.2]

/**
 * At rest an octopus's arms lie spread out and wander a little, and its body leans back over them. Jetting, the
 * arms trail together behind the body, which goes first and squeezes with every push.
 * Mood: phase, effort of crawling, how far it is jetting, how steeply the ground falls away round it.
 */
export const OCTOPUS_MOTION = `
  float nx = objectNormal.x;
  float ny = objectNormal.y;
  float nz = objectNormal.z;
  if (uv.x > 3.5) {
    float along = uv.y;
    float limb = uv.x - 4.0;
    float angle = limb * 0.7854 + 0.3927;
    float thickSide = position.z * cos(angle) - position.x * sin(angle);
    float out_ = ${glsl(ROOT)} + ${glsl(ARM)} * along;
    float curl = 0.75 * along * along * sin(uTime * 0.6 + limb * 2.1);
    curl += 0.4 * aMood.y * along * sin(aMood.x + limb * 1.9);
    float sitX = cos(angle + curl) * out_ - sin(angle) * thickSide;
    float sitZ = sin(angle + curl) * out_ + cos(angle) * thickSide;
    float sitY = position.y - aMood.w * out_ * out_ + 0.3 * aMood.y * along * max(sin(aMood.x + limb * 1.9 + 1.5), 0.0);
    sitY += 0.22 * along * along * along * along;
    float gather = 0.14 + along * (0.05 + 0.16 * (0.5 + 0.5 * sin(aMood.x))) + position.y;
    float jetX = cos(angle) * gather - sin(angle) * thickSide;
    float jetY = sin(angle) * gather + cos(angle) * thickSide;
    float jetZ = -0.15 - 1.75 * along;
    transformed.x = mix(sitX, jetX, aMood.z);
    transformed.y = mix(sitY, jetY, aMood.z);
    transformed.z = mix(sitZ, jetZ, aMood.z);
  } else if (uv.x > 2.5) {
    float squeeze = 1.0 + uv.y * (0.06 * sin(uTime * 1.7) - 0.2 * aMood.z * max(sin(aMood.x), 0.0));
    float lean = 0.8 * (1.0 - aMood.z);
    float high = position.y * squeeze - 0.05;
    transformed.x = position.x * squeeze;
    transformed.y = 0.05 + high * cos(lean) + position.z * sin(lean) + 0.18 * (1.0 - aMood.z);
    transformed.z = position.z * cos(lean) - high * sin(lean);
    ny = objectNormal.y * cos(lean) + objectNormal.z * sin(lean);
    nz = objectNormal.z * cos(lean) - objectNormal.y * sin(lean);
  }
  ${BENT_NORMAL}`

/** octopusShape is pale, since its colour is multiplied in and changes all the time. */
export function octopusShape(random: () => number): BufferGeometry {
  const rows = [
    [-0.3, 0.05, 0.05, 0.05], [-0.22, 0.24, 0.24, 0.26], [0, 0.3, 0.28, 0.33], [0.24, 0.24, 0.24, 0.28],
    [0.55, 0.4, 0.38, 0.43],
    [0.9, 0.42, 0.4, 0.44], [1.2, 0.27, 0.27, 0.28], [1.34, 0.02, 0.02, 0.03],
  ]
  const swell = ({ z }: Vector3) => Math.max(0, Math.min(1, (z - 0.1) / 0.5))
  const parts = [paint(hull(rows, 16, steps(-0.3, 1.34, 16)), ({ y, z }) => {
    const blotch = Math.sin(z * 9 + y * 5) * Math.sin(y * 11 - z * 4)
    return y < -0.12 ? '#fff2e2' : blotch > 0.3 ? '#c9b09c' : '#f0dccb'
  }, HEAD, swell)]
  const surface = skinOf(rows)
  const at = new Vector3()
  // Warty skin.
  for (let i = 0; i < 18; i++) {
    surface(0.4 + random() * 2.34, 0.3 + random() * 0.85, at)
    parts.push(paint(ball(at.x, at.y, at.z, 0.03 + random() * 0.025, 5), '#ffffff', HEAD, () => 1))
  }
  for (const side of [-1, 1]) {
    parts.push(
      paint(ball(side * 0.24, 0.24, -0.02, 0.13, 8), '#e6cdb8', HEAD),
      paint(ball(side * 0.3, 0.3, -0.06, 0.075, 7), '#ffd98a', HEAD),
    )
    // The pupil is a level bar.
    parts.push(paint(ball(0, 0, 0, 0.045, 6).scale(0.8, 0.5, 1.4).translate(side * 0.36, 0.32, -0.07), '#0a0a10', HEAD))
  }
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4 + Math.PI / 8
    const place = (away: number) => [Math.cos(angle) * away, 0, Math.sin(angle) * away] as const
    const arm = whip([place(ROOT), place(ROOT + ARM / 2), place(ROOT + ARM)], 0.15, 0.022, 7, 10)
    const banded = ({ x, y, z }: Vector3) =>
      y < -0.035 ? '#fff4e6' : Math.floor(Math.hypot(x, z) * 6) % 2 ? '#d9c0ac' : '#f0dccb'
    parts.push(paint(arm, banded, 4 + i, ({ x, z }) => Math.max(0, (Math.hypot(x, z) - ROOT) / ARM)))
  }
  parts.push(paint(ball(0, 0.04, 0, 0.36, 12).scale(1, 0.8, 1), '#ead5c3'))
  return join(parts)
}

/** A cloud of ink spreads, and thins as its lumps shrink. Mood: unused, how much each lump has shrunk. */
export const INK_MOTION = `
  transformed -= objectNormal * aMood.y;`

export const INK_LUMP = 0.36

export function inkShape(random: () => number): BufferGeometry {
  return join(Array.from({ length: 9 }, () => paint(
    ball((random() - 0.5) * 1.3, (random() - 0.5) * 0.9, (random() - 0.5) * 1.3, INK_LUMP, 9), '#1a0f2e',
  )))
}

/**
 * A whale's flukes beat up and down, slowly, and the wave runs through the whole back. The long flippers drift.
 * Mood: phase, effort, the bend of its path, how far its back is arched.
 */
export const WHALE_MOTION = `
  float back = clamp((4.0 - position.z) / 11.5, 0.0, 1.0);
  float reach = aMood.y * (0.06 + 1.15 * back * back);
  float wave = aMood.x + position.z * 0.36;
  transformed.y += reach * sin(wave) - 0.5 * aMood.w * position.z * position.z;
  transformed.x += 0.5 * aMood.z * position.z * position.z;
  if (uv.x > 0.5) transformed.y += 0.7 * uv.y * uv.y * sin(uTime * 0.55 + (position.x < 0.0 ? 0.0 : 0.6));
  float slope = reach * 0.36 * cos(wave) - aMood.w * position.z;
  float nx = objectNormal.x;
  float ny = objectNormal.y;
  float nz = objectNormal.z - slope * objectNormal.y - aMood.z * position.z * objectNormal.x;
  ${BENT_NORMAL}`

const WHALE = [
  [-6.9, 0.18, 0.18, 0.12, 0.1], [-6.2, 0.32, 0.34, 0.2, 0.08], [-4.8, 0.62, 0.66, 0.42, 0.04], [-3, 1.02, 1.1, 0.85],
  [-1, 1.36, 1.5, 1.32],
  [1, 1.48, 1.74, 1.56], [3, 1.34, 1.74, 1.55], [5, 0.95, 1.36, 1.27, -0.04], [6.4, 0.55, 0.88, 0.86, -0.12],
  [7.2, 0.26, 0.42, 0.48, -0.2],
  [7.5, 0.02, 0.03, 0.12, -0.26],
]

/** whaleShape is a humpback, fifteen units long: slate above, white pleats below, a knobbly head, long flippers. */
export function whaleShape(): BufferGeometry {
  const [slate, white] = ['#2b3b50', '#f2f7fb']
  const skin = skinOf(WHALE)
  const at = new Vector3()
  const around = 36
  const parts = [paint(hull(WHALE, around, steps(-6.9, 7.5, 30)), ({ x, y, z }) => {
    skin(0, z, at)
    const [wide, middle] = [at.x, at.y]
    const down = middle - skin(-Math.PI / 2, z, at).y
    const angle = Math.atan2((y - middle) / down, x / wide)
    if (y > middle || angle > -0.35 || angle < -2.79 || z < -1.5) return slate
    // Pleats run from the chin to the belly.
    return Math.round(angle / (Math.PI * 2) * around) % 2 ? '#8fa1b4' : white
  })]
  for (const side of [-1, 1]) {
    const out = ({ x }: Vector3) => Math.min(1, Math.max(0, (Math.abs(x) - 1.2) / 4))
    const pale = ({ x, y, z }: Vector3) =>
      y < -0.75 - Math.abs(x) * 0.25 || z > 3.6 - Math.abs(x) * 0.5 ? white : '#4a5d74'
    parts.push(paint(blade([
      [[side * 1.15, -0.8, 3.3], [side * 1.15, -0.85, 2], 0.24],
      [[side * 2.4, -1.25, 2.9], [side * 2.3, -1.3, 1.6], 0.17],
      [[side * 3.9, -1.7, 1.9], [side * 3.7, -1.72, 0.85], 0.11], [[side * 5.2, -2, 0.5], [side * 5.1, -2, 0.2], 0.03],
    ], [0, 1, 0], 10, 12), pale, 1, out))
    for (let i = 0; i < 7; i++) {
      const share = i / 7
      const knob = ball(
        side * (1.7 + share * 3), -1 - share * 0.93, 3.17 - share * share * 1.9 - share * 0.35, 0.13 - share * 0.04, 6,
      )
      parts.push(paint(knob, white, 1, out))
    }
    parts.push(paint(blade([
      [[0, 0.1, -6.2], [0, 0.1, -7.05], 0.14], [[side * 1, 0.12, -6.65], [side * 0.7, 0.12, -7.5], 0.1],
      [[side * 2, 0.14, -7.3], [side * 1.7, 0.14, -7.75], 0.06],
      [[side * 2.75, 0.16, -8.05], [side * 2.65, 0.16, -8.1], 0.01],
    ], [0, 1, 0], 10, 9), ({ y }) => y < 0.1 ? '#dfe8f0' : slate))
    // Knobs in rows on the snout, each with a hair in it on the real animal.
    for (let i = 0; i < 9; i++) {
      const z = 4.2 + (i % 5) * 0.62
      skin(i < 5 ? 0.42 : 1.12, z, at)
      parts.push(paint(ball(side * at.x, at.y, z, 0.1, 6), '#45586f'))
    }
    // The mouth curves down to the eye.
    const lip = [[0.02, 7.45], [0.12, 6.7], [0.1, 5.7], [-0.18, 4.6], [-0.5, 3.9]].map(([angle, z]) => {
      skin(angle, z, at)
      return [side * (at.x + 0.01), at.y, z] as const
    })
    parts.push(paint(whip(lip, 0.045, 0.045, 4, 14), '#121c29'))
  }
  skin(-0.12, 3.9, at)
  parts.push(...eyes(at.x - 0.03, at.y + 0.12, 3.95, 0.13))
  parts.push(paint(blade([
    [[0, 1.05, -1], [0, 0.75, -2.9], 0.2], [[0, 1.5, -1.9], [0, 1.3, -2.5], 0.08],
    [[0, 1.75, -2.35], [0, 1.7, -2.5], 0.02],
  ],
    [1, 0, 0], 8, 4), slate))
  return join(parts)
}

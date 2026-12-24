import { PerspectiveCamera, Quaternion, Vector3, type Color } from 'three'
import { floorAt, seeded } from '@/ground'
import { Herd, type Around, type Life } from '@/life/kit'
import { Solids } from '@/solids'
import { sea } from '@/water'

/** Seen is one animal in one frame. "herd" tells species apart, in the order they first appear. */
export type Seen = {
  herd: number; key: unknown; at: Vector3; turn: Quaternion; mood: readonly (number | undefined)[]; tint?: Color
}
type Log = { splashes: { x: number; z: number; size: number }[]; puffs: number }

/**
 * trial runs animals for some seconds with a dolphin that swims as told, for tests. Every animal is seen each
 * frame, on screen or not, and gets the general checks: no nonsense, no jumps, not under the sand, not over the edge.
 * "luck" seeds the dice, so every run is the same.
 */
export function trial(
  life: Life, seconds: number, { solids = new Solids(), highest = 0, quickest = 0.45, sunk = 0.05, luck = 1 },
  steer: (around: Around, frame: number) => void, look: (seen: Seen[], around: Around, log: Log) => void,
) {
  const log: Log = { splashes: [], puffs: 0 }
  const around: Around = {
    dolphin: new Vector3(0, -5, -30), velocity: new Vector3(), camera: new PerspectiveCamera(), solids, time: 0,
    dt: 1 / 60,
    splash: (x, z, size) => log.splashes.push({ x, z, size }),
    puff: () => log.puffs++,
  }
  const herds: Herd[] = []
  let seen: Seen[] = []
  const { draw } = Herd.prototype
  const { random } = Math
  Math.random = seeded(luck)
  Herd.prototype.draw = function (at, turn, _scale, mood, tint) {
    if (!herds.includes(this)) herds.push(this)
    const herd = herds.indexOf(this)
    // Most animals keep one Vector3 for life. Schools share one, and always draw everybody in the same order.
    const nth = seen.reduce(
      (sum, other) => sum + Number(other.key === at || typeof other.key === 'string' && other.herd === herd), 0,
    )
    seen.push({ herd, key: nth ? `${herd} ${nth}` : at, at: at.clone(), turn: turn.clone(), mood, tint: tint?.clone() })
    return true
  }
  const before = new Map<unknown, Vector3>()
  const problems = new Set<string>()
  for (let frame = 0; frame < seconds * 60; frame++) {
    around.time = sea.time.value += around.dt
    steer(around, frame)
    around.dolphin.addScaledVector(around.velocity, around.dt)
    const back = -5.4 / Math.max(1, around.velocity.length())
    around.camera.position.copy(around.dolphin).addScaledVector(around.velocity, back).y += 1.5
    around.camera.lookAt(around.dolphin)
    around.camera.updateMatrixWorld()
    seen = []
    life.update(around)
    for (const { herd, key, at, turn, mood } of seen) {
      const was = before.get(key)
      const numbers = [at.x, at.y, at.z, turn.x, turn.w, ...mood]
      if (!numbers.every((value) => Number.isFinite(value ?? 0))) problems.add(`${herd} is nowhere`)
      const under = floorAt(at.x, at.z) - at.y
      if (at.y > highest) problems.add(`${herd} is ${at.y.toFixed(1)} high`)
      if (under > sunk) problems.add(`${herd} is under the sand by ${under.toFixed(1)}`)
      if (Math.hypot(at.x, at.z) > 192) problems.add(`${herd} left the reef`)
      if (was && was.distanceTo(at) > quickest) problems.add(`${herd} jumped ${was.distanceTo(at).toFixed(2)}`)
    }
    before.clear()
    for (const { key, at } of seen) before.set(key, at)
    look(seen, around, log)
  }
  Herd.prototype.draw = draw
  Math.random = random
  return { problems: [...problems], log }
}

/** tour steers the dolphin round the reef in wide curves, now calm and now fast. */
export function tour({ dolphin, velocity }: Around, frame: number) {
  const t = frame / 60
  const pace = t % 20 > 14 ? 18 : t % 20 > 9 ? 4 : 9.5
  const far = Math.hypot(dolphin.x, dolphin.z) > 110
  const yaw = far ? Math.atan2(-dolphin.x, -dolphin.z) : t * 0.22 + Math.sin(t * 0.31) * 1.8
  velocity.lerp(new Vector3(Math.sin(yaw) * pace, Math.sin(t * 0.4) * 3, Math.cos(yaw) * pace), 0.03)
  const low = floorAt(dolphin.x, dolphin.z) + 1
  if (dolphin.y < low) velocity.y = 6
  if (dolphin.y > -1.5) velocity.y = -3
}

/** newReef has a few round corals for the animals to go round. */
export function newReef(random: () => number) {
  const solids = new Solids()
  for (let i = 0; i < 120; i++) {
    const [x, z] = [(random() - 0.5) * 220, (random() - 0.5) * 220]
    solids.ball(x, floorAt(x, z) + 0.5, z, 0.8 + random() * 1.8)
  }
  solids.ball(-20, -8, 26, 6.5)
  solids.ball(30, -11, -30, 6)
  solids.ball(48, -24, 62, 17)
  return solids
}

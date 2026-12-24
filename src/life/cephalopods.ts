import { Color, MathUtils, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three'
import { floorAt } from '@/ground'
import { place } from '@/layout'
import { ammonite, cuttlefish, nautilus, orthocone } from '@/life/cephalopod-shapes'
import { facing, Herd, living, type Around, type Life } from '@/life/kit'
import type { Solids } from '@/solids'

/** aMood is the phase of the jet, how far the arms are pulled in, a slow phase of its own, and how brightly it flashes. */
const MOTION = `
  float along = max(aPart.w, 0.0);
  if (along > 0.0) {
    vec3 arm = position - aPart.xyz;
    // Each jet draws the arms together, and hiding pulls them right in.
    float jet = pow(max(sin(aMood.x), 0.0), 2.0);
    arm.xy *= 1.0 - 0.6 * jet * along;
    float ripple = aMood.z * 2.2 - along * 3.4 + aPart.x * 21.0 + aPart.y * 13.0;
    arm.xy += vec2(sin(ripple), cos(ripple * 0.83)) * 0.13 * along * along;
    transformed = aPart.xyz + arm * (1.0 - 0.93 * aMood.y);
  }
  float fin = max(-aPart.w, 0.0);
  transformed.y += sin(position.z * 9.0 + aMood.z * 5.0) * 0.13 * fin;
`
/** A cuttlefish can also run dark stripes down its body. */
const FLASHING = `${MOTION}
  float stripe = smoothstep(0.1, 0.5, sin(position.z * 17.0 + position.x * 5.0 + aMood.z * 6.0));
  vColor.rgb = mix(vColor.rgb, mix(vec3(1.0, 0.97, 0.9), vec3(0.2, 0.03, 0.12), stripe), aMood.w * (1.0 - along));
`

type Kind = {
  herd: Herd
  size: number
  /** Beats per second, times 2 pi, and the push of each. */
  rate: number; push: number
  /** How far it roams from home, and how high above the bottom it stays. */
  roam: number; above: number
}
type Shelled = {
  kind: Kind; size: number
  home: Vector3; offset: Vector3
  at: Vector3; velocity: Vector3
  /** Where the arms point. It travels the other way. */
  yaw: number
  phase: number; slow: number; hide: number; hiddenUntil: number
}
type Cuttle = {
  home: Vector3; at: Vector3; velocity: Vector3; yaw: number; size: number
  slow: number; jet: number; flash: number; fleeUntil: number; goal: Vector3; restUntil: number
}

const turnTo = (yaw: number, wanted: number, most: number) =>
  yaw + MathUtils.clamp(Math.atan2(Math.sin(wanted - yaw), Math.cos(wanted - yaw)), -most, most)

/**
 * Animals with arms round their mouths. The ones with shells swim as the living nautilus does: backward and
 * half blind, one puff of water at a time, rocking with every puff, since the shell floats and the body hangs
 * below it. Ammonites died out with the dinosaurs, so theirs is a guess from the nautilus and from finds of many
 * shells together: they drift in loose shoals. Nautiluses and orthocones keep to themselves, low down. All of
 * them pull in their arms and shut up shop when something big comes close.
 *
 * Cuttlefish hover on a rippling frill, facing whatever interests them. A dolphin near by makes them flash
 * stripes, and a fast one makes them shoot off backward behind a cloud.
 */
export class Cephalopods implements Life {
  #shelled: Shelled[] = []
  #cuttles: Cuttle[] = []
  #herds: Herd[]
  #cuttleHerd: Herd

  constructor(scene: Scene, random: () => number, _solids: Solids) {
    const own = 'attribute vec4 aPart;'
    const glossy = { roughness: 0.18, envMapIntensity: 1.4 }
    const herd = (shape: BufferGeometry, most: number) => new Herd(scene, shape, living(MOTION, glossy, own), most, 85)
    const [coiled, round, straight] = [
      herd(ammonite(), 18).as('ammonite'), herd(nautilus(), 4).as('nautilus'), herd(orthocone(), 3).as('orthocone'),
    ]
    this.#cuttleHerd = new Herd(scene, cuttlefish(), living(FLASHING, { roughness: 0.4 }, own), 6, 70).as('cuttlefish')
    this.#herds = [coiled, round, straight, this.#cuttleHerd]
    const ammonites: Kind = { herd: coiled, size: 1.15, rate: 3.6, push: 2.1, roam: 9, above: 5 }
    const nautiluses: Kind = { herd: round, size: 1.25, rate: 2.6, push: 1.5, roam: 7, above: 3 }
    const orthocones: Kind = { herd: straight, size: 1.5, rate: 2.2, push: 2.6, roam: 16, above: 3.5 }
    const settle = (kind: Kind, nearX: number, nearZ: number, count: number) => {
      const [x, z] = place(nearX, nearZ, kind.above + 4, 5)
      const home = new Vector3(x, 0, z)
      for (let i = 0; i < count; i++) {
        const away = count > 1 ? 2.2 + random() * 3.2 : 0
        const offset = new Vector3(Math.cos(i * 2.4) * away, (random() - 0.5) * 4, Math.sin(i * 2.4) * away)
        const at = home.clone().add(offset)
        at.y = Math.min(-2.5, floorAt(at.x, at.z) + Math.max(2, kind.above + offset.y))
        // Mostly middling, with a few giants and babies.
        this.#shelled.push({
          kind, home, offset, at, velocity: new Vector3(), yaw: random() * 6.283, size: kind.size * (0.6 + random() ** 1.5 * 1.1),
          phase: random() * 6.283, slow: random() * 40, hide: 0, hiddenUntil: 0,
        })
      }
    }
    settle(ammonites, 15, -4, 9)
    settle(ammonites, -66, 22, 8)
    for (const [x, z] of [[24, -46], [-24, 62], [88, -20]]) settle(nautiluses, x, z, 1)
    for (const [x, z] of [[36, 12], [-50, -78]]) settle(orthocones, x, z, 1)
    for (const [x, z] of [[-9, -12], [-11, -10], [14, 40], [-52, 70]].map(([x, z]) => place(x, z))) {
      const home = new Vector3(x, floorAt(x, z) + 1.9, z)
      this.#cuttles.push({
        home, at: home.clone(), velocity: new Vector3(), goal: home.clone(), yaw: random() * 6.283, size: 1.1 + random() * 0.4,
        slow: random() * 40, jet: 0, flash: 0, fleeUntil: 0, restUntil: 0,
      })
    }
  }

  /** places is where they all are, for tests. */
  get places(): readonly { at: Vector3; hide: number }[] {
    return [...this.#shelled, ...this.#cuttles.map(({ at }) => ({ at, hide: 0 }))]
  }

  update(around: Around) {
    for (const herd of this.#herds) herd.begin(around.camera)
    for (const animal of this.#shelled) this.#drift(animal, around)
    for (const cuttle of this.#cuttles) this.#hover(cuttle, around)
    for (const herd of this.#herds) herd.end()
  }

  #drift(animal: Shelled, { dolphin, velocity: wake, solids, time, dt, puff }: Around) {
    const { kind, home, offset, at, velocity, size } = animal
    const { rate, push, roam, above } = kind
    const near = at.distanceTo(dolphin)
    if (near > 110) return
    animal.slow += dt
    if (near < 5.5) animal.hiddenUntil = time + 2.5
    const hiding = time < animal.hiddenUntil
    // In with a snap, out again slowly.
    animal.hide += (Number(hiding) - animal.hide) * (1 - Math.exp(-(hiding ? 9 : 1.1) * dt))

    // The whole shoal wanders round home, and each keeps its place in it.
    const wander = time * 0.045 + home.x
    goal.set(home.x + Math.cos(wander) * roam + offset.x, 0, home.z + Math.sin(wander * 1.31) * roam + offset.z)
    goal.y = Math.min(-2.5, floorAt(goal.x, goal.z) + above + offset.y + Math.sin(time * 0.07 + home.z) * 1.5)
    goal.sub(at)
    const wanted = Math.atan2(-goal.x, -goal.z)
    animal.yaw = turnTo(animal.yaw, wanted, 0.7 * dt)

    const before = Math.sin(animal.phase)
    // Close to where it means to be, it idles.
    const effort = (1 - animal.hide) * MathUtils.clamp(Math.hypot(goal.x, goal.z) * 0.3, 0.35, 1)
    animal.phase += rate * (0.55 + effort * 0.45) * dt
    const jet = Math.max(0, Math.sin(animal.phase)) ** 2 * effort
    velocity.x -= Math.sin(animal.yaw) * jet * push * 2 * dt
    velocity.z -= Math.cos(animal.yaw) * jet * push * 2 * dt
    // Gas in the shell carries it up and down. Shut in, it slowly sinks.
    velocity.y += (MathUtils.clamp(goal.y, -1, 1) * 0.5 - animal.hide * 0.9) * dt
    // A passing dolphin sets the shell rolling along with the water.
    if (near < 3.5) velocity.addScaledVector(wake, (1 - near / 3.5) * 0.9 * dt)
    velocity.multiplyScalar(Math.exp(-0.9 * dt))
    if (velocity.lengthSq() > 16) velocity.setLength(4)
    at.addScaledVector(velocity, dt)
    solids.push(at, Math.min(1.4, size * 0.8))
    at.y = MathUtils.clamp(at.y, floorAt(at.x, at.z) + size, -1.6)
    if (before < 0 && Math.sin(animal.phase) >= 0 && effort > 0.6 && Math.random() < 0.12) puff(at.x, at.y - size * 0.6, at.z, 1)

    const rock = Math.sin(animal.phase - 0.9) * 0.16 * (0.3 + effort)
    way.set(Math.sin(animal.yaw), rock, Math.cos(animal.yaw))
    kind.herd.draw(at, facing(way, Math.sin(animal.slow * 0.8) * 0.06, turn), size, [animal.phase, animal.hide, animal.slow])
  }

  #hover(cuttle: Cuttle, { dolphin, velocity: wake, solids, time, dt, puff }: Around) {
    const { home, at, velocity, goal: target } = cuttle
    const near = at.distanceTo(dolphin)
    if (near > 100) return
    cuttle.slow += dt
    const fast = wake.lengthSq() > 12 ** 2
    if (time > cuttle.fleeUntil && near < (fast ? 8 : 3.5)) {
      cuttle.fleeUntil = time + 1.3
      puff(at.x, at.y, at.z, 10)
      // Away from the dolphin, tail first.
      target.subVectors(at, dolphin).setY(0).normalize().multiplyScalar(9).add(at)
      velocity.subVectors(target, at).setLength(7.5)
      velocity.y = 1
      cuttle.restUntil = time + 7
    }
    const fleeing = time < cuttle.fleeUntil
    if (time > cuttle.restUntil) {
      const [angle, away] = [Math.random() * 6.283, Math.random() * 5]
      target.set(home.x + Math.cos(angle) * away, 0, home.z + Math.sin(angle) * away)
      cuttle.restUntil = time + 5 + Math.random() * 8
    }
    if (!fleeing) {
      way.set(target.x - at.x, 0, target.z - at.z)
      const distance = way.length()
      way.setLength(Math.min(1.2, distance * 0.5))
      way.y = (floorAt(at.x, at.z) + 1.9 + Math.sin(time * 0.5 + home.x) * 0.25 - at.y) * 0.8
      velocity.lerp(way, 1 - Math.exp(-1.6 * dt))
    }
    velocity.multiplyScalar(Math.exp(-(fleeing ? 1.1 : 0) * dt))
    at.addScaledVector(velocity, dt)
    solids.push(at, 0.7)
    at.y = MathUtils.clamp(at.y, floorAt(at.x, at.z) + 0.6, -1.2)
    // Curious: it watches the dolphin when one is about, and otherwise looks where it goes.
    const curious = fleeing || near < 14
    const [lookX, lookZ] = curious ? [dolphin.x - at.x, dolphin.z - at.z] : [velocity.x, velocity.z]
    if (curious || Math.hypot(lookX, lookZ) > 0.15) cuttle.yaw = turnTo(cuttle.yaw, Math.atan2(lookX, lookZ), (fleeing ? 7 : 1.8) * dt)
    cuttle.flash += (Number(curious) * (fleeing ? 0.15 : 0.85) - cuttle.flash) * (1 - Math.exp(-3 * dt))
    cuttle.jet += (Number(fleeing) * Math.PI / 2 - cuttle.jet) * (1 - Math.exp(-8 * dt))
    way.set(Math.sin(cuttle.yaw), Math.sin(time * 0.9 + home.z) * 0.05, Math.cos(cuttle.yaw))
    this.#cuttleHerd.draw(at, facing(way, 0, turn), cuttle.size, [cuttle.jet, 0, cuttle.slow, cuttle.flash], WHITE)
  }
}

const WHITE = new Color('#ffffff')
const [goal, way, turn] = [new Vector3(), new Vector3(), new Quaternion()]

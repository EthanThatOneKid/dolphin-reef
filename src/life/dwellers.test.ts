import { InstancedMesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { LEASH } from '@/life/anemones'
import { Dwellers } from '@/life/dwellers'
import { Kelp } from '@/life/kelp'
import { Solids } from '@/solids'

const DT = 1 / 60

function start() {
  const solids = new Solids()
  const life = new Dwellers(new Scene(), seeded(3), solids)
  const around = {
    dolphin: new Vector3(0, -8, 5), velocity: new Vector3(), camera: new PerspectiveCamera(), solids, time: 0, dt: DT,
    splash() {}, puff() {},
  }
  const run = (seconds: number, look: () => void = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      around.time += DT
      life.update(around)
      look()
    }
  }
  return { life, around, run }
}

describe('dwellers', () => {
  it('move smoothly, above the floor and under the surface, while a dolphin swims among them', () => {
    const { life, around, run } = start()
    const { anemones, crabs, lurkers } = life
    const clowns = anemones.anemones.flatMap(({ at, size, family }) => family.map((fish) => ({ fish, at, size })))
    const everyone = [...clowns.map(({ fish }) => fish.at), ...crabs.crabs.map(({ at }) => at),
      ...lurkers.trumpets.map(({ at }) => at), ...lurkers.puffers.map(({ at }) => at)]
    const last = everyone.map((at) => at.clone())
    run(100, () => {
      const angle = around.time * 0.3
      around.velocity.set(-Math.sin(angle) * 9, 0, Math.cos(angle) * 9)
      around.dolphin.set(Math.cos(angle) * 14 + Math.sin(around.time * 0.05) * 10, -17, Math.sin(angle) * 30)
      let [lowest, highest, fastest, furthest] = [Infinity, -Infinity, 0, 0]
      everyone.forEach((at, i) => {
        lowest = Math.min(lowest, at.y - floorAt(at.x, at.z))
        highest = Math.max(highest, at.y)
        fastest = Math.max(fastest, at.distanceTo(last[i]))
        last[i].copy(at)
      })
      for (const { fish, at, size } of clowns) furthest = Math.max(furthest, fish.at.distanceTo(at) - size * 0.5)
      expect(lowest).toBeGreaterThan(-0.01)
      expect(highest).toBeLessThan(-1.5)
      // The quickest is a trumpetfish that strikes. A push out of a rock adds a little.
      expect(fastest).toBeLessThan(0.25)
      expect(furthest).toBeLessThan(LEASH)
    })
  })

  it('has clownfish that charge at the dolphin and dive back', () => {
    const { life, around, run } = start()
    const { at, family } = life.anemones.anemones[0]
    around.dolphin.copy(at).add(new Vector3(4, 2, 0))
    let [charges, before] = [0, family[0].mode]
    run(30, () => {
      if (family[0].mode === 'charge' && before !== 'charge') charges++
      before = family[0].mode
      expect(family[2].mode).not.toBe('charge')
    })
    expect(charges).toBeGreaterThan(3)
  })

  it('has eels that sink in a wave and come up slowly', () => {
    const { life, around, run } = start()
    const { middle, eels } = life.eels.colonies[0]
    expect(eels.length).toBeGreaterThanOrEqual(25)
    around.dolphin.copy(middle).add(new Vector3(-5.5, 1, 0))
    run(2)
    const mean = (list: typeof eels) => list.reduce((sum, { out }) => sum + out, 0) / list.length
    const [close, far] = [
      eels.filter(({ hole }) => hole.x < middle.x - 1.5), eels.filter(({ hole }) => hole.x > middle.x + 1.5),
    ]
    expect(mean(close)).toBeLessThan(0.3)
    expect(mean(far)).toBeGreaterThan(mean(close) + 0.3)
    around.dolphin.copy(middle).setX(middle.x + 30)
    run(2)
    expect(mean(close)).toBeLessThan(0.65)
    run(12)
    expect(mean(eels)).toBeGreaterThan(0.99)
  })

  it('has crabs that walk sideways and raise their claws', () => {
    const { life, around, run } = start()
    const crab = life.crabs.crabs[0]
    const [last, step] = [crab.at.clone(), new Vector3()]
    run(40, () => {
      step.subVectors(crab.at, last)
      last.copy(crab.at)
      const ahead = Math.abs(Math.sin(crab.yaw) * step.x + Math.cos(crab.yaw) * step.z)
      expect(ahead).toBeLessThan(0.01)
    })
    around.dolphin.copy(crab.at).add(new Vector3(0, 3, 4))
    // One that was already running may get away and lower them again.
    let highest = 0
    run(1.5, () => { highest = Math.max(highest, crab.claws) })
    expect(highest).toBeGreaterThan(0.9)
  })

  it('has a pufferfish that swells when crowded, and trumpetfish that hang head-down', () => {
    const { life, around, run } = start()
    const { puffers: [puffer], trumpets: [trumpet] } = life.lurkers
    let [hung, modes] = [0, new Set<string>()]
    run(120, () => {
      if (trumpet.pitch < -1.1) hung++
      modes.add(trumpet.mode)
    })
    expect(hung).toBeGreaterThan(120 * 60 * 0.3)
    expect(modes.size).toBeGreaterThan(2)
    around.dolphin.copy(puffer.at).x += 2
    run(2)
    expect(puffer.full).toBe(1)
    around.dolphin.x += 40
    run(9)
    expect(puffer.full).toBe(0)
  })
})

describe('kelp', () => {
  it('leaves the first lane clear and stays light', () => {
    const scene = new Scene()
    const { feet } = new Kelp(scene, seeded(3), new Solids())
    for (const { x, y, z } of feet) {
      expect(Math.abs(x) > 15 || z > 60).toBe(true)
      expect(y).toBeLessThan(-8)
    }
    const meshes = scene.children.filter((child) => child instanceof InstancedMesh)
    const triangles = meshes.map(({ geometry, count }) => geometry.index!.count / 3 * count)
    // Three meshes make one forest, and only one forest is near at a time.
    for (let i = 0; i < triangles.length; i += 3) {
      expect(triangles[i] + triangles[i + 1] + triangles[i + 2]).toBeLessThan(25_500)
    }
  })
})

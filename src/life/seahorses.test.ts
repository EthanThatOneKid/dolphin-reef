import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Seahorses } from '@/life/seahorses'
import { Solids } from '@/solids'

const DT = 1 / 60

function start() {
  const life = new Seahorses(new Scene(), seeded(3), new Solids())
  const pair = life.pairs[0]
  const around = {
    dolphin: pair.middle.clone().add(new Vector3(0, 6, -14)), velocity: new Vector3(), camera: new PerspectiveCamera(),
    solids: new Solids(), time: 0, dt: DT, splash() {}, puff() {},
  }
  const run = (seconds: number, look: () => void = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      around.time += DT
      life.update(around)
      look()
    }
  }
  return { pair, around, run }
}

describe('seahorses', () => {
  it('stay together, swim slowly, and dance now and then', () => {
    const { pair, run } = start()
    let [dances, dancing] = [0, false]
    let last = pair.horses.map(({ at }) => at.clone())
    run(150, () => {
      if (pair.danced >= 0 && !dancing) dances++
      dancing = pair.danced >= 0
      const [one, other] = pair.horses
      expect(one.at.distanceTo(other.at)).toBeLessThan(4.5)
      pair.horses.forEach(({ at }, i) => {
        expect(at.y).toBeGreaterThan(floorAt(at.x, at.z) + 0.2)
        expect(at.distanceTo(last[i])).toBeLessThan(0.05)
      })
      last = pair.horses.map(({ at }) => at.clone())
    })
    expect(dances).toBeGreaterThan(2)
  })

  it('hold on and turn their backs when a dolphin comes close', () => {
    const { pair, around, run } = start()
    run(60)
    around.dolphin.copy(pair.middle).add(new Vector3(2.5, 2, 0))
    run(9)
    for (const { at, grip, yaw } of pair.horses) {
      expect(grip).toBeGreaterThan(0.9)
      const away = new Vector3().subVectors(at, around.dolphin).setY(0).normalize()
      expect(Math.sin(yaw) * away.x + Math.cos(yaw) * away.z).toBeGreaterThan(0.9)
    }
  })
})

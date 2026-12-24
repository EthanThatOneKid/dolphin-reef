import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import type { Around } from '@/life/kit'
import { Starfish } from '@/life/starfish'
import { Solids } from '@/solids'

it('starfish creep along the bottom, and only feather stars take off when a dolphin rushes by', () => {
  const life = new Starfish(new Scene(), seeded(1), new Solids())
  const dolphin = new Vector3(0, -6, 0)
  const around: Around = {
    dolphin, velocity: new Vector3(0, 0, 12), camera: new PerspectiveCamera(), solids: new Solids(), time: 0, dt: 1 / 60, splash() {}, puff() {},
  }
  const swimmer = life.places.find(({ swims }) => swims)!
  let [fastest, lowest, highest, creepers] = [0, Infinity, 0, 0]
  const last = life.places.map(({ at }) => at.clone())
  for (let frame = 0; frame < 40 * 60; frame++) {
    around.time += around.dt
    if (frame === 600) dolphin.copy(swimmer.at).add(new Vector3(1, 2, 0))
    if (frame === 700) dolphin.set(0, -6, 0)
    life.update(around)
    life.places.forEach(({ at, swims }, i) => {
      fastest = Math.max(fastest, at.distanceTo(last[i]))
      const above = at.y - floorAt(at.x, at.z)
      lowest = Math.min(lowest, above)
      if (!swims) creepers = Math.max(creepers, above)
      last[i].copy(at)
    })
    highest = Math.max(highest, swimmer.at.y - floorAt(swimmer.at.x, swimmer.at.z))
  }
  expect(fastest).toBeLessThan(0.05)
  expect(lowest).toBeGreaterThanOrEqual(0)
  expect(creepers).toBeLessThan(0.1)
  expect(highest).toBeGreaterThan(1.5)
  expect(swimmer.at.y).toBeCloseTo(floorAt(swimmer.at.x, swimmer.at.z), 1)
})

import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Cephalopods } from '@/life/cephalopods'
import type { Around } from '@/life/kit'
import { Solids } from '@/solids'

it('ammonites and their cousins drift smoothly, hide from the dolphin and come out again', () => {
  const solids = new Solids()
  const life = new Cephalopods(new Scene(), seeded(1), solids)
  const [dolphin, start] = [new Vector3(0, -6, -30), life.places.map(({ at }) => at.clone())]
  const around: Around = {
    dolphin, velocity: new Vector3(0, 0, 9), camera: new PerspectiveCamera(), solids, time: 0, dt: 1 / 60, splash() {}, puff() {},
  }
  const last = start.map((at) => at.clone())
  let [fastest, lowest, highest, shy] = [0, Infinity, -Infinity, 0]
  for (let frame = 0; frame < 60 * 60; frame++) {
    around.time += around.dt
    // Visit the shoal for a while, then leave it in peace.
    if (frame === 1200) dolphin.copy(life.places[0].at)
    if (frame === 1500) dolphin.set(0, -6, -40)
    life.update(around)
    life.places.forEach(({ at }, i) => {
      fastest = Math.max(fastest, at.distanceTo(last[i]))
      lowest = Math.min(lowest, at.y - floorAt(at.x, at.z))
      highest = Math.max(highest, at.y)
      last[i].copy(at)
    })
    if (frame === 1290) shy = life.places[0].hide
  }
  expect(fastest).toBeLessThan(0.3)
  expect(lowest).toBeGreaterThan(0.4)
  expect(highest).toBeLessThan(-1)
  expect(shy).toBeGreaterThan(0.9)
  expect(life.places[0].hide).toBeLessThan(0.1)
  expect(last.some((at, i) => at.distanceTo(start[i]) > 3)).toBe(true)
})

import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import type { Around } from '@/life/kit'
import { Shellfish } from '@/life/shellfish'
import { Solids } from '@/solids'

function visit(seconds: number, dolphin: Vector3, look: (life: Shellfish, frame: number) => void) {
  const solids = new Solids()
  const life = new Shellfish(new Scene(), seeded(1), solids)
  const around: Around = {
    dolphin, velocity: new Vector3(0, 0, 9), camera: new PerspectiveCamera(), solids, time: 0, dt: 1 / 60, splash() {}, puff() {},
  }
  for (let frame = 0; frame < seconds * 60; frame++) {
    around.time += around.dt
    look(life, frame)
    life.update(around)
  }
  return life
}

it('walkers wander on the sea floor without jumping, burrowing or straying', () => {
  let [fastest, lowest] = [0, Infinity]
  let last: Vector3[] = []
  const life = visit(60, new Vector3(0, -6, 0), ({ places }) => {
    places.forEach(({ at }, i) => {
      if (last[i]) fastest = Math.max(fastest, at.distanceTo(last[i]))
      lowest = Math.min(lowest, at.y - floorAt(at.x, at.z))
    })
    last = places.map(({ at }) => at.clone())
  })
  expect(fastest).toBeLessThan(0.2)
  expect(lowest).toBeGreaterThan(-1e-6)
  for (const { at, species } of life.places) {
    const nearest = Math.min(...species.homes.map(([x, z]) => Math.hypot(at.x - x, at.z - z)))
    expect(nearest).toBeLessThan(species.roam + 12)
  }
})

it('hermit crabs hide, lobsters flee and oysters shut when a dolphin comes', () => {
  const dolphin = new Vector3(0, -6, 0)
  let [hidden, lobsterFrom] = [0, new Vector3()]
  const lobster = (life: Shellfish) => life.places.find(({ species }) => species.fright === 'flip')!
  const life = visit(14, dolphin, (life, frame) => {
    if (frame === 120) dolphin.copy(life.places[0].at).y += 2
    if (frame === 200) {
      hidden = life.places[0].curl
      dolphin.set(8, floorAt(8, 3) + 2, 3)
    }
    if (frame === 280) {
      expect(Math.max(...life.gapes.slice(0, 7))).toBeLessThan(0.02)
      lobsterFrom = lobster(life).at.clone()
      dolphin.copy(lobsterFrom).add(new Vector3(1, 2, 0))
    }
    if (frame === 330) dolphin.set(0, -3, -14)
  })
  expect(hidden).toBeGreaterThan(0.9)
  expect(lobster(life).at.distanceTo(lobsterFrom)).toBeGreaterThan(0.5)
  expect(Math.min(...life.gapes.slice(0, 7))).toBeGreaterThan(0.3)
  expect(life.places[0].curl).toBeLessThan(0.1)
})

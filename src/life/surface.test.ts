import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { floorAt, seeded } from '@/ground'
import { Gulls } from '@/life/gulls'
import type { Around, Life } from '@/life/kit'
import { Surfers } from '@/life/surfers'

const DT = 1 / 60

function watch(life: Life, seconds: number, look: (around: Around) => void, dolphin = new Vector3(0, -8, 0)) {
  const camera = new PerspectiveCamera()
  // Too far off for the waves to be drawn, which would take most of the time.
  camera.position.set(0, 4, -1000)
  camera.updateMatrixWorld()
  const around: Around = {
    dolphin, velocity: new Vector3(), camera, solids: { push: () => undefined }, time: 0, dt: DT, splash() {}, puff() {},
  }
  for (let i = 0; i < seconds * 60; i++) {
    around.time += DT
    life.update(around)
    look(around)
  }
}

describe('Gulls', () => {
  it('soar, dip and rest without jumping or going under', () => {
    const gulls = new Gulls(new Scene(), seeded(1))
    const last = gulls.places.map(({ at }) => at.clone())
    const seen = new Set<string>()
    let [fastest, lowest] = [0, Infinity]
    watch(gulls, 90, () => gulls.places.forEach(({ at, doing }, i) => {
      seen.add(doing)
      fastest = Math.max(fastest, at.distanceTo(last[i]))
      lowest = Math.min(lowest, at.y - Math.max(-0.1, floorAt(at.x, at.z)))
      last[i].copy(at)
    }))
    expect(fastest).toBeLessThan(0.35)
    expect(lowest).toBeGreaterThan(0)
    expect([...seen].sort()).toEqual(['dip', 'land', 'rest', 'soar'])
  })

  it('take off when a dolphin bursts out beside them', () => {
    const gulls = new Gulls(new Scene(), seeded(1))
    const dolphin = new Vector3(0, -8, 0)
    let scared = false
    watch(gulls, 90, (around) => {
      const resting = gulls.places.find(({ doing }) => doing === 'rest')
      if (!resting || scared) return
      scared = true
      dolphin.copy(resting.at)
      around.velocity.set(0, 12, 0)
      gulls.update(around)
      expect(resting.doing).toBe('soar')
    }, dolphin)
    expect(scared).toBe(true)
  })
})

describe('Surfers', () => {
  it('take turns, one to a wave, and stay ahead of the breaking part', () => {
    const surfers = new Surfers(new Scene(), seeded(1))
    const last = new Map(surfers.places.map((surfer) => [surfer, { ...surfer }]))
    const rode = new Set<object>()
    let [ahead, frames, fastest] = [0, 0, 0]
    watch(surfers, 150, () => {
      for (const [n, spot] of surfers.breaks.entries()) {
        const riding = surfers.places.filter((surfer) => surfer.spot === n && surfer.doing === 'ride')
        expect(riding.length).toBeLessThanOrEqual(1)
        for (const rider of riding) {
          rode.add(rider)
          if (spot.crest < 18) continue
          frames++
          if (rider.side > spot.peel) ahead++
          expect(Math.abs(rider.run - spot.crest)).toBeLessThan(3)
        }
      }
      for (const surfer of surfers.places) {
        const before = last.get(surfer)!
        fastest = Math.max(fastest, Math.hypot(surfer.run - before.run, surfer.side - before.side))
        last.set(surfer, { ...surfer })
      }
    })
    expect(fastest).toBeLessThan(0.35)
    expect(rode.size).toBe(8)
    expect(ahead / frames).toBeGreaterThan(0.95)
  })
})

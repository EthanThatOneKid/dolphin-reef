import { PerspectiveCamera, Vector3 } from 'three'
import type { Around, Life } from '@/life/kit'

const DT = 1 / 60

/**
 * watch runs an animal for some seconds, for tests. "swim" says how the dolphin moves, and the camera follows it.
 * Without it the dolphin stays put, far below everything.
 */
export function watch(life: Life, seconds: number, look: (around: Around) => void, swim?: (around: Around) => void) {
  const camera = new PerspectiveCamera(62, 1.7, 0.1, 900)
  const around: Around = {
    dolphin: new Vector3(0, swim ? -6 : -45, 0), velocity: new Vector3(), camera, solids: { push: () => undefined },
    time: 0, dt: DT, splash() {}, puff() {},
  }
  for (let frame = 0; frame < seconds * 60; frame++) {
    around.time += DT
    swim?.(around)
    around.dolphin.addScaledVector(around.velocity, DT)
    camera.position.copy(around.dolphin).add(new Vector3(0, 2.5, -5))
    camera.lookAt(around.dolphin)
    camera.updateMatrixWorld()
    life.update(around)
    look(around)
  }
}

/** Limits keeps the fastest step and the places reached, so that a test can check them once at the end. */
export class Limits {
  fastest = 0
  highest = -Infinity
  furthest = 0
  #last: Vector3[] = []

  see(places: readonly Vector3[]) {
    places.forEach((at, i) => {
      if (!this.#last[i]) return void (this.#last[i] = at.clone())
      // NaN would slip through a comparison, but not through Math.max.
      this.fastest = Math.max(this.fastest, at.distanceTo(this.#last[i]) / DT)
      this.highest = Math.max(this.highest, at.y)
      this.furthest = Math.max(this.furthest, Math.hypot(at.x, at.z))
      this.#last[i].copy(at)
    })
  }
}

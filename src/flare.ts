import { AdditiveBlending, CanvasTexture, Group, Sprite, SpriteMaterial, Vector3, type PerspectiveCamera } from 'three'
import { SUN } from '@/water'

function disc(paint: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  paint(canvas.getContext('2d')!)
  return new CanvasTexture(canvas)
}

function radial(stops: readonly (readonly [number, string])[]) {
  return disc((pen) => {
    const fill = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [at, color] of stops) fill.addColorStop(at, color)
    pen.fillStyle = fill
    pen.fillRect(0, 0, 128, 128)
  })
}

/** Flare is the lens flare: soft discs strung from the sun through the middle of the picture. */
export class Flare {
  group = new Group()
  #parts: { sprite: Sprite; along: number; glow: number }[] = []
  #sun = new Vector3()

  constructor() {
    const glow = radial([[0, 'rgb(255 255 255 / 1)'], [0.12, 'rgb(255 250 220 / .7)'], [0.4, 'rgb(170 235 255 / .18)'], [1, 'rgb(0 0 0 / 0)']])
    const ghost = radial([[0, 'rgb(120 255 200 / .16)'], [0.8, 'rgb(120 230 255 / .3)'], [0.92, 'rgb(190 255 150 / .5)'], [1, 'rgb(0 0 0 / 0)']])
    for (const [map, along, size, strength] of [
      [glow, 1, 1.1, 0.75], [ghost, 0.55, 0.13, 0.5], [ghost, 0.3, 0.07, 0.6], [ghost, -0.25, 0.2, 0.4], [ghost, -0.5, 0.1, 0.5], [ghost, -0.95, 0.42, 0.3],
    ] as const) {
      const sprite = new Sprite(new SpriteMaterial({ map, blending: AdditiveBlending, depthTest: false, depthWrite: false, fog: false, transparent: true }))
      sprite.scale.setScalar(size)
      sprite.renderOrder = 10
      sprite.frustumCulled = false
      this.group.add(sprite)
      this.#parts.push({ sprite, along, glow: strength })
    }
  }

  update(camera: PerspectiveCamera, under: boolean) {
    this.#sun.copy(camera.position).addScaledVector(SUN, 100).project(camera)
    const seen = this.#sun.z < 1 && Math.max(Math.abs(this.#sun.x), Math.abs(this.#sun.y)) < 1.25
    this.group.visible = seen
    if (!seen) return
    const off = Math.max(Math.abs(this.#sun.x), Math.abs(this.#sun.y))
    const strength = Math.min(1, (1.25 - off) * 4) * (under ? 0.4 : 1)
    const half = Math.tan(camera.fov * Math.PI / 360)
    for (const { sprite, along, glow } of this.#parts) {
      sprite.position.set(this.#sun.x * along * half * camera.aspect, this.#sun.y * along * half, -1).applyMatrix4(camera.matrixWorld)
      sprite.material.opacity = glow * strength
    }
  }
}

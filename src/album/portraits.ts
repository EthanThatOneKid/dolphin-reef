import {
  BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, PerspectiveCamera,
  Scene, Vector3, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three'
import type { Creature } from '@/album/creatures'

const SIZE = 192
/** Render targets hold linear light, and a canvas wants display values. */
const DISPLAY = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
  const light = i / 255
  return 255 * (light < 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055)
})

/** Portraits takes pictures of the game's own models for the album. */
export class Portraits {
  #renderer: WebGLRenderer
  #studio = new Scene()
  #camera = new PerspectiveCamera(24, 1, 0.05, 200)
  #film = new WebGLRenderTarget(SIZE, SIZE, { samples: 4 })
  #pictures = new Map<string, HTMLCanvasElement>()

  constructor(renderer: WebGLRenderer, environment: Texture | null) {
    this.#renderer = renderer
    this.#studio.environment = environment
    this.#studio.environmentIntensity = 0.6
    const key = new DirectionalLight('#fff6dc', 2.4)
    key.position.set(0.6, 1, 0.9)
    this.#studio.add(key, new HemisphereLight('#ffffff', '#8fd0ea', 1.8))
  }

  /** take returns a picture on a clear background. Each is only taken once. */
  take({ id, above, pose = [0, 0, 0, 0] }: Creature, model: InstancedMesh): HTMLCanvasElement {
    const ready = this.#pictures.get(id)
    if (ready) return ready
    // The same shape, but alone and holding still.
    const shape = new BufferGeometry()
    shape.index = model.geometry.index
    for (const [name, attribute] of Object.entries(model.geometry.attributes)) {
      if (name !== 'aMood') shape.setAttribute(name, attribute)
    }
    shape.setAttribute('aMood', new InstancedBufferAttribute(new Float32Array(pose), 4))
    shape.computeBoundingSphere()
    const { center, radius } = shape.boundingSphere!
    const sitter = new InstancedMesh(shape, model.material, 1)
    sitter.setMatrixAt(0, new Matrix4())
    if (model.instanceColor) sitter.setColorAt(0, model.getColorAt(0, new Color()) ?? new Color('#ffffff'))
    sitter.frustumCulled = false
    this.#studio.add(sitter)
    // An open shell reaches further than the closed one that was measured.
    const room = pose[1] > 0 ? 1.3 : 0.9
    this.#camera.position.copy(above ? HIGH : LOW).setLength(radius / Math.sin(0.209) * room).add(center)
    this.#camera.lookAt(center)

    const renderer = this.#renderer
    const [clear, alpha] = [renderer.getClearColor(new Color()), renderer.getClearAlpha()]
    renderer.setClearColor('#000000', 0)
    renderer.setRenderTarget(this.#film)
    renderer.clear()
    renderer.render(this.#studio, this.#camera)
    const pixels = new Uint8Array(SIZE * SIZE * 4)
    renderer.readRenderTargetPixels(this.#film, 0, 0, SIZE, SIZE, pixels)
    renderer.setRenderTarget(null)
    renderer.setClearColor(clear, alpha)
    this.#studio.remove(sitter)
    sitter.dispose()

    const picture = document.createElement('canvas')
    picture.width = picture.height = SIZE
    const pen = picture.getContext('2d')!
    const image = pen.createImageData(SIZE, SIZE)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        // Graphics cards count rows from the bottom.
        const [from, to] = [(y * SIZE + x) * 4, ((SIZE - 1 - y) * SIZE + x) * 4]
        for (let i = 0; i < 3; i++) image.data[to + i] = DISPLAY[pixels[from + i]]
        image.data[to + 3] = pixels[from + 3]
      }
    }
    pen.putImageData(image, 0, 0)
    this.#pictures.set(id, picture)
    return picture
  }
}

const [LOW, HIGH] = [new Vector3(0.8, 0.38, 0.75), new Vector3(0.25, 1, 0.55)]

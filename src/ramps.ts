import {
  Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, ShaderMaterial, TorusGeometry,
  type Camera, type Scene,
} from 'three'
import type { HoopSpot } from '@/hoops'
import type { Point, Solids } from '@/solids'
import { sea } from '@/water'

/** As steep as the dolphin climbs. */
const SLOPE = 1.1
const LENGTH = 13
/** Nothing shows beyond this, or far hoops would clutter the view. */
const FAR = 100

/** launchFrom is how far in front of a hoop to leave the water, to pass through it when climbing flat out. */
export const launchFrom = ({ y }: HoopSpot): number => y > 4.5 ? 7.2 : 2.1

/** rampPoint is a point on the way up to a leap through a hoop, "back" from the surface. side is 1 or -1. */
export function rampPoint(spot: HoopSpot, side: number, back: number): Point {
  const away = side * (launchFrom(spot) + back * Math.cos(SLOPE))
  return { x: spot.x - Math.sin(spot.yaw) * away, y: -back * Math.sin(SLOPE), z: spot.z - Math.cos(spot.yaw) * away }
}

/**
 * Ramps help find and aim for the hoops in the air from under water, where the surface hides them. Each
 * hoop glows through the surface, and a beam of light on either side leads up to where to leap from.
 */
export class Ramps {
  #guides: { group: Group; glow: MeshBasicMaterial; beam: ShaderMaterial }[] = []

  constructor(scene: Scene, spots: readonly HoopSpot[], solids: Solids, radius: number) {
    // A little fatter than the hoop itself, to read well from the deep.
    const halo = new TorusGeometry(radius, 0.3, 10, 48)
    const tube = new CylinderGeometry(1.5, 0.8, LENGTH, 24, 1, true).translate(0, -LENGTH / 2, 0)
    for (const spot of spots) {
      if (spot.y < 0) continue
      const color = new Color(spot.y > 4.5 ? '#ffb300' : '#6dff1a')
      const glow = new MeshBasicMaterial({ color, transparent: true, depthWrite: false, fog: false })
      const beam = newBeam(color)
      const group = new Group()
      const ring = new Mesh(halo, glow)
      ring.position.set(spot.x, spot.y, spot.z)
      ring.rotation.y = spot.yaw
      group.add(ring)
      for (const side of [1, -1]) {
        // No beam where something is in the way.
        if ([0, 3, 6, 9].some((back) => solids.push(rampPoint(spot, side, back), 1))) continue
        const mesh = new Mesh(tube, beam)
        const top = rampPoint(spot, side, 0)
        mesh.position.set(top.x, top.y, top.z)
        mesh.rotation.set(side * (Math.PI / 2 - SLOPE), spot.yaw, 0, 'YXZ')
        group.add(mesh)
      }
      // After the surface, which would paint over them.
      for (const child of group.children) child.renderOrder = 2
      scene.add(group)
      this.#guides.push({ group, glow, beam })
    }
  }

  update({ position }: Camera) {
    for (const { group, glow, beam } of this.#guides) {
      const { x, z } = group.children[0].position
      const share = 1 - Math.hypot(x - position.x, z - position.z) / FAR
      group.visible = position.y < 0 && share > 0
      if (!group.visible) continue
      glow.opacity = Math.min(1, share * 1.6) * (0.78 + 0.12 * Math.sin(sea.time.value * 2.4))
      beam.uniforms.uFade.value = Math.min(1, share * 1.6)
    }
  }
}

function newBeam(color: Color) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uTime: sea.time, uColor: { value: color }, uFade: { value: 1 } },
    vertexShader: `varying float vBack; varying float vFace;
      void main() {
        vBack = -position.y / ${LENGTH.toFixed(1)};
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz)));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform float uTime, uFade; uniform vec3 uColor; varying float vBack; varying float vFace;
      void main() {
        // Bands of light run up the beam, to show which way to go.
        float band = pow(0.5 + 0.5 * sin(vBack * 26.0 + uTime * 5.0), 3.0);
        gl_FragColor = vec4(uColor, pow(1.0 - vBack, 0.8) * vFace * (0.24 + 0.45 * band) * uFade);
      }`,
  })
}

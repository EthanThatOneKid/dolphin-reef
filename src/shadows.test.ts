import { Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { castShadow, settleShadows } from '@/shadows'

it('keeps the nearest shadows, and starts afresh every frame', () => {
  const cast = (x: number) => castShadow(new Vector3(x, -5, 0), new Quaternion(), 2, 1)
  for (let i = 0; i < 100; i++) cast(i)
  expect(settleShadows(new Vector3())).toBe(16)
  cast(3)
  cast(200)
  expect(settleShadows(new Vector3())).toBe(1)
  expect(settleShadows(new Vector3())).toBe(0)
})

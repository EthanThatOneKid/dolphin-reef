import { afterEach, expect, it, vi } from 'vitest'
import { apply, changes } from '@/dev'
import { tuning } from '@/tuning'

vi.mock('three/examples/jsm/libs/lil-gui.module.min.js', () => ({ default: class {} }))
afterEach(() => apply({ air: { gravity: 14 } }))

it('keeps only the numbers that differ, and ignores what it does not know', () => {
  expect(changes()).toEqual({})
  apply({ air: { gravity: 9, nonsense: 3, bend: 'much' }, dragons: { fire: 1 }, camera: null, __proto__: { x: 1 } })
  expect(tuning.air.gravity).toBe(9)
  expect(changes()).toEqual({ air: { gravity: 9 } })
  apply('nonsense')
  expect(changes()).toEqual({ air: { gravity: 9 } })
})

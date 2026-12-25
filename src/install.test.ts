import { afterEach, expect, it, vi } from 'vitest'

const worker = vi.hoisted(() => ({ update: vi.fn(), ready: () => {} }))
vi.mock('virtual:pwa-register', () => ({
  registerSW: ({ onNeedRefresh }: { onNeedRefresh: () => void }) => {
    worker.ready = onNeedRefresh
    return worker.update
  },
}))
const { offerInstall, saveOffline } = await import('@/install')

afterEach(() => vi.unstubAllGlobals())

it('starts a new version in the menu, but never during a swim', () => {
  let swimming = true
  saveOffline(() => !swimming)
  worker.ready()
  expect(worker.update).not.toHaveBeenCalled()
  swimming = false
  worker.ready()
  expect(worker.update).toHaveBeenCalledWith(true)
})

/** offered sets up the button and the hint as a browser would see them. */
function offered(browser: object) {
  const page = new EventTarget()
  vi.stubGlobal('navigator', browser)
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page))
  const button = Object.assign(new EventTarget(), { hidden: true })
  const hint = { hidden: true }
  offerInstall(button as unknown as HTMLElement, hint as HTMLElement)
  return { page, button, hint }
}

it('shows the button once the browser offers to install, and uses each offer once', () => {
  const { page, button, hint } = offered({ maxTouchPoints: 5 })
  expect([button.hidden, hint.hidden]).toEqual([true, true])
  const prompt = vi.fn()
  page.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }))
  expect(button.hidden).toBe(false)
  button.dispatchEvent(new Event('click'))
  button.dispatchEvent(new Event('click'))
  expect(prompt).toHaveBeenCalledOnce()
  expect(button.hidden).toBe(true)
})

it('tells iPhones how, unless the game is installed already', () => {
  expect(offered({ standalone: false, maxTouchPoints: 5 }).hint.hidden).toBe(false)
  expect(offered({ standalone: true, maxTouchPoints: 5 }).hint.hidden).toBe(true)
})

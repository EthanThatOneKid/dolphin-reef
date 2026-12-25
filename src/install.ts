import { registerSW } from 'virtual:pwa-register'

/** What Chrome and Edge send when the game can be installed. It is not in TypeScript's own list. */
type InstallEvent = Event & { prompt(): Promise<unknown> }

/** saveOffline keeps the game on the device, so it opens without internet. A new version starts only while "idle". */
export function saveOffline(idle: () => boolean): void {
  const update = registerSW({
    // Reloading would interrupt a swim. If this one is refused, the next visit asks again.
    onNeedRefresh: () => void (idle() && update(true)),
  })
}

/** onAnIphone tells iPhones and iPads in a browser, where only the Share menu can install a page. */
const onAnIphone = () => (navigator as { standalone?: boolean }).standalone === false && navigator.maxTouchPoints > 1

/** offerInstall shows the button where the browser can install the game, and says how where only the player can. */
export function offerInstall(button: HTMLElement, hint: HTMLElement): void {
  let offer: InstallEvent | undefined
  addEventListener('beforeinstallprompt', (event) => {
    // Without this, phones show a bar of their own over the game.
    event.preventDefault()
    offer = event as InstallEvent
    button.hidden = false
  })
  addEventListener('appinstalled', () => (button.hidden = true))
  button.addEventListener('click', () => {
    void offer?.prompt()
    // An offer works once. The browser sends another if the player says no.
    offer = undefined
    button.hidden = true
  })
  hint.hidden = !onAnIphone()
}

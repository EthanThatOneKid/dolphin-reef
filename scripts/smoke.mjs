// Plays the built game with made-up tilt readings and checks that the dolphin follows.
// Needs `npm run build` first, and Playwright (CI installs it).
// Pass "phone" or "laptop" to run only that half.
import assert from 'node:assert/strict'
import { access, mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { chromium } from 'playwright'

const only = process.argv[2]
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname
  try {
    const file = await readFile(join('dist', path === '/' ? 'index.html' : path))
    response.setHeader('content-type', TYPES[extname(path)] ?? 'text/html').end(file)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
await mkdir('screenshots', { recursive: true })

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []

/** Everything the page's head names has to be there: browsers do not say when an icon or a preview is missing. */
async function checkHead() {
  const page = await readFile('dist/index.html', 'utf8')
  const home = page.match(/rel="canonical" href="([^"]+)"/)[1]
  const links = [...page.matchAll(/rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g)].map((match) => match[1])
  assert.equal(links.length, 4)
  const { icons } = JSON.parse(await readFile('dist/site.webmanifest', 'utf8'))
  const preview = page.match(/og:image" content="([^"]+)"/)[1]
  assert.ok(preview.startsWith(home))
  for (const file of [...links, ...icons.map(({ src }) => src), preview.slice(home.length)]) {
    await access(join('dist', file))
  }
  const about = JSON.parse(page.match(/ld\+json">([^]+?)<\/script>/)[1])
  assert.equal(about.url, home)
  assert.equal(about.description, page.match(/name="description" content="([^"]+)"/)[1])
}

async function open(width, height, isMobile, address = '') {
  const page = await browser.newPage({ viewport: { width, height }, isMobile, hasTouch: isMobile })
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`http://127.0.0.1:${server.address().port}/${address}`)
  await page.waitForFunction(() => document.getElementById('sea').dataset.yaw)
  return page
}

const heading = (page) => page.evaluate(() => {
  const { yaw, pitch } = document.getElementById('sea').dataset
  return { yaw: Number(yaw), pitch: Number(pitch) }
})
const frames = (page, count) => page.evaluate((count) => new Promise((done) => {
  const next = () => count-- > 0 ? requestAnimationFrame(next) : done()
  next()
}), count)
// Keeps sending the reading, as a real sensor does: one sent before permission arrives is lost.
const tilt = (page, beta, gamma) => page.evaluate(([beta, gamma]) => {
  clearInterval(window.fakeSensor)
  window.fakeSensor = setInterval(() => {
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma }))
  }, 50)
}, [beta, gamma])

try {
  await checkHead()
  if (only !== 'laptop') {
    const phone = await open(390, 844, true, '?seed=2007')
    await phone.screenshot({ path: 'screenshots/phone-intro.png' })
    await phone.getByRole('button', { name: 'Dive in' }).click()
    await tilt(phone, 50, 0)
    // Software graphics can take a second per frame, so wait for the game to note what level is.
    await phone.waitForFunction(() => document.getElementById('sea').dataset.level === '40.0')
    const before = await heading(phone)
    // Turned clockwise and tipped toward the player: right (yaw falls) and up, at the same time.
    await tilt(phone, 62, 43)
    await phone.waitForFunction(({ yaw, pitch }) => {
      const { dataset } = document.getElementById('sea')
      return Number(dataset.yaw) < yaw - 0.25 && Number(dataset.pitch) > pitch + 0.2
    }, before)
    await phone.screenshot({ path: 'screenshots/phone-play.png' })
    // An arrow key makes the way it is held now level.
    const { level } = await phone.evaluate(() => ({ ...document.getElementById('sea').dataset }))
    await phone.keyboard.down('ArrowUp')
    await phone.waitForFunction((level) => document.getElementById('sea').dataset.level !== level, level)
    await phone.keyboard.up('ArrowUp')
    await phone.evaluate(() => clearInterval(window.fakeSensor))
    // Nothing is in the album yet, so sonar always has something to find.
    await phone.getByRole('button', { name: 'Sonar' }).click()
    await phone.waitForFunction(() => document.querySelector('.mark:not([hidden]) b')?.textContent.endsWith(' m'))
    await phone.screenshot({ path: 'screenshots/phone-sonar.png' })
    // A phone has no keys to show on the buttons.
    assert.ok(await phone.locator('#sonar kbd').isHidden())
    await phone.getByRole('button', { name: 'Settings', exact: true }).click()
    await phone.getByRole('switch', { name: 'Invert up and down' }).waitFor()
    await phone.screenshot({ path: 'screenshots/phone-settings.png' })
    await phone.getByRole('button', { name: 'Close' }).click()
    const fits = async () => {
      const extra = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.ok(extra <= 0, `page is ${extra}px too wide`)
    }
    await fits()
    // A save from before tricks had scores.
    await phone.addInitScript(() => {
      const saves = JSON.parse(localStorage.getItem('dolphin-reef worlds') ?? '{}')
      if (!saves['2007']) return
      saves['2007'].tricks = ['Backflip', 'Double backflip with a double barrel roll']
      localStorage.setItem('dolphin-reef worlds', JSON.stringify(saves))
    })
    await phone.reload()
    await phone.getByRole('button', { name: 'Resume world 2007' }).click()
    await phone.getByRole('button', { name: /^Album/ }).click()
    await phone.getByRole('button', { name: 'Tricks 2/12' }).click()
    await phone.waitForFunction(() => document.querySelectorAll('.pages .tricks canvas').length === 12)
    await phone.locator('.pages .tricks .card').nth(1).click()
    await phone.getByText('Hint: Sprint out').waitFor()
    await fits()
    await phone.screenshot({ path: 'screenshots/phone-tricks.png' })
    await phone.reload()
    await phone.getByRole('button', { name: 'Resume world 2007' }).waitFor()
    await fits()
    await phone.screenshot({ path: 'screenshots/phone-worlds.png' })
    await phone.getByRole('button', { name: 'Delete world 2007' }).click()
    await fits()
    await phone.screenshot({ path: 'screenshots/phone-delete.png' })
    await phone.close()
  }

  if (only !== 'phone') {
    const laptop = await open(1280, 720, false)
    await laptop.screenshot({ path: 'screenshots/laptop-intro.png' })
    await laptop.getByRole('button', { name: 'Dive in' }).click()
    // A first visit makes up a world and puts it in the address.
    const seed = new URL(laptop.url()).searchParams.get('seed')
    assert.match(seed, /^\d{6}$/)
    const start = await heading(laptop)
    await laptop.keyboard.down('ArrowLeft')
    await laptop.waitForFunction((yaw) => Number(document.getElementById('sea').dataset.yaw) > yaw + 0.25, start.yaw)
    await laptop.keyboard.up('ArrowLeft')
    await laptop.screenshot({ path: 'screenshots/laptop-play.png' })
    // The buttons show their keys. Inverted, the same key turns the other way.
    assert.equal(await laptop.locator('#center kbd').innerText(), 'R')
    const flip = async (on) => {
      await laptop.keyboard.press('o')
      const toggle = laptop.getByRole('switch', { name: 'Invert left and right' })
      await toggle.click()
      assert.equal(await toggle.getAttribute('aria-checked'), String(on))
      if (on) await laptop.screenshot({ path: 'screenshots/laptop-settings.png' })
      await laptop.keyboard.press('o')
      assert.ok(await laptop.locator('#options').isHidden())
    }
    await flip(true)
    const inverted = await heading(laptop)
    await laptop.keyboard.down('ArrowLeft')
    await laptop.waitForFunction((yaw) => Number(document.getElementById('sea').dataset.yaw) < yaw - 0.25, inverted.yaw)
    await laptop.keyboard.up('ArrowLeft')
    assert.match(await laptop.evaluate(() => localStorage.getItem('dolphin-reef settings')), /"invertTurn":true/)
    await flip(false)
    // The mouse rests far to the right. After a key is let go, it doesn't pull the dolphin back there.
    await laptop.mouse.move(640, 300)
    await laptop.mouse.move(1200, 300, { steps: 5 })
    const pulled = await heading(laptop)
    await laptop.waitForFunction((yaw) => Number(document.getElementById('sea').dataset.yaw) < yaw - 0.1, pulled.yaw)
    await laptop.keyboard.down('ArrowLeft')
    await frames(laptop, 15)
    await laptop.keyboard.up('ArrowLeft')
    await frames(laptop, 25)
    const released = await heading(laptop)
    await frames(laptop, 25)
    const drift = Math.abs((await heading(laptop)).yaw - released.yaw)
    assert.ok(drift < 0.1, `the mouse turned it by ${drift}`)
    await laptop.keyboard.press('e')
    await laptop.waitForFunction(() => document.querySelector('.mark:not([hidden])'))
    await laptop.screenshot({ path: 'screenshots/laptop-sonar.png' })
    await laptop.keyboard.press('v')
    await laptop.locator('#caption').waitFor()
    assert.ok(await laptop.locator('#hud').isHidden())
    await laptop.waitForFunction(() => getComputedStyle(document.getElementById('veil')).opacity === '0')
    await laptop.screenshot({ path: 'screenshots/laptop-watch.png' })
    await laptop.keyboard.press('v')
    await laptop.locator('#hud').waitFor()
    // A made-up gamepad: the stick steers, and Y opens the album and closes it again.
    const gamepad = (held, x = 0) => laptop.evaluate(([held, x]) => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i) }))
      const pad = { index: 0, connected: true, mapping: 'standard', axes: [x, 0], buttons }
      navigator.getGamepads = () => [pad]
    }, [held, x])
    await gamepad([])
    const straight = await heading(laptop)
    await gamepad([], -1)
    await laptop.waitForFunction((yaw) => Number(document.getElementById('sea').dataset.yaw) > yaw + 0.25, straight.yaw)
    for (const open of [true, false]) {
      await gamepad([])
      // Long enough for the game to see that the button was let go.
      await laptop.evaluate(() => new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      }))
      await gamepad([3])
      await laptop.waitForFunction((open) => document.getElementById('album').open === open, open)
    }
    await gamepad([])
    await laptop.keyboard.press('b')
    await laptop.getByRole('button', { name: 'Tricks 0/12' }).click()
    await laptop.waitForFunction(() => document.querySelectorAll('.pages .tricks canvas').length === 12)
    await laptop.screenshot({ path: 'screenshots/laptop-tricks.png' })
    // The same browser comes back to the same world, also without the address.
    await laptop.goto(laptop.url().split('?')[0])
    await laptop.getByRole('button', { name: `Resume world ${seed}` }).waitFor()
    assert.equal(new URL(laptop.url()).searchParams.get('seed'), seed)
    await laptop.screenshot({ path: 'screenshots/laptop-worlds.png' })
    // Saved on the first visit, so without internet the same world opens again.
    await laptop.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await laptop.context().setOffline(true)
    await laptop.reload()
    await laptop.getByRole('button', { name: `Resume world ${seed}` }).waitFor()
    await laptop.waitForFunction(() => document.getElementById('sea').dataset.yaw)
    await laptop.context().setOffline(false)
    // Deleting asks first. Without any world left, a new one is made up.
    await laptop.getByRole('button', { name: `Delete world ${seed}` }).click()
    await laptop.getByRole('button', { name: 'Keep' }).click()
    await laptop.getByRole('button', { name: `Delete world ${seed}` }).click()
    await laptop.getByRole('button', { name: 'Delete', exact: true }).click()
    await laptop.getByRole('button', { name: 'Dive in' }).waitFor()
    assert.notEqual(new URL(laptop.url()).searchParams.get('seed'), seed)
  }

  assert.deepEqual(errors, [])
  console.log('smoke test passed')
} catch (error) {
  console.error('page errors:', errors)
  for (const page of browser.contexts().flatMap((context) => context.pages())) console.error('heading:', await heading(page))
  throw error
} finally {
  await browser.close()
  server.close()
}

// Plays the built game with made-up tilt readings and checks that the dolphin follows.
// Needs `npm run build` first, and Playwright (CI installs it).
// Pass "phone" or "laptop" to run only that half.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { chromium } from 'playwright'

const only = process.argv[2]
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname
  try {
    const file = await readFile(join('dist', path === '/' ? 'index.html' : path))
    response.setHeader('content-type', TYPES[extname(path)] ?? 'text/html').end(file)
  } catch {
    response.writeHead(path === '/favicon.ico' ? 204 : 404).end()
  }
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
await mkdir('screenshots', { recursive: true })

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []

async function open(width, height, isMobile) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile, hasTouch: isMobile })
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => document.getElementById('sea').dataset.yaw)
  return page
}

const heading = (page) => page.evaluate(() => {
  const { yaw, pitch } = document.getElementById('sea').dataset
  return { yaw: Number(yaw), pitch: Number(pitch) }
})
// Keeps sending the reading, as a real sensor does: one sent before permission arrives is lost.
const tilt = (page, beta, gamma) => page.evaluate(([beta, gamma]) => {
  clearInterval(window.fakeSensor)
  window.fakeSensor = setInterval(() => {
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma }))
  }, 50)
}, [beta, gamma])

try {
  if (only !== 'laptop') {
    const phone = await open(390, 844, true)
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
    const extra = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(extra <= 0, `page is ${extra}px too wide`)
    await phone.close()
  }

  if (only !== 'phone') {
    const laptop = await open(1280, 720, false)
    await laptop.screenshot({ path: 'screenshots/laptop-intro.png' })
    await laptop.getByRole('button', { name: 'Dive in' }).click()
    const start = await heading(laptop)
    await laptop.keyboard.down('ArrowLeft')
    await laptop.waitForFunction((yaw) => Number(document.getElementById('sea').dataset.yaw) > yaw + 0.25, start.yaw)
    await laptop.keyboard.up('ArrowLeft')
    await laptop.screenshot({ path: 'screenshots/laptop-play.png' })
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

// Films the leap on the README's cover, draws the name and labels over it, and writes docs/cover.jpg.
// Needs Chrome, the Segoe UI font (Windows) and Playwright: `npm install --no-save playwright`.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const NAME = 'Iridelphin'
const LABELS = ['Tilt to swim', '54 creatures to find', 'Flips, rolls and hoops', 'Plays in your browser']

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.setDefaultTimeout(40_000)
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?seed=2007`)
  await page.waitForFunction(() => document.getElementById('sea').dataset.yaw)
  await page.getByRole('button', { name: 'Dive in' }).click()
  await page.waitForTimeout(1500)

  const picture = await page.evaluate(([name, labels]) => new Promise((done) => {
    const { swimmer, hoops, renderer } = window.reef
    const hoop = hoops.filter(({ y }) => y > 3 && y < 4)[1]
    const [ahead, side] = [Math.sin(hoop.yaw), Math.cos(hoop.yaw)]
    const [speed, pitch] = [15, 0.62]
    Object.assign(swimmer, {
      x: hoop.x - ahead * 7, y: -0.5, z: hoop.z - side * 7, yaw: hoop.yaw, pitch,
      vx: ahead * Math.cos(pitch) * speed, vy: Math.sin(pitch) * speed, vz: side * Math.cos(pitch) * speed,
      airborne: false, flip: 0, spin: 0, air: 1,
    })

    const draw = (g) => {
      const fill = (from, to, stops) => {
        const paint = g.createLinearGradient(0, from, 0, to)
        for (const [at, color] of stops) paint.addColorStop(at, color)
        return paint
      }
      g.font = '700 150px "Segoe UI"'
      g.lineJoin = 'round'
      Object.assign(g, { shadowColor: 'rgb(0 50 110 / .55)', shadowBlur: 26, shadowOffsetY: 6, strokeStyle: '#fff', lineWidth: 20 })
      g.strokeText(name, 64, 190)
      g.shadowColor = 'transparent'
      g.fillStyle = fill(75, 220, [[0, '#48c8f8'], [0.52, '#0878c4'], [0.53, '#02508f'], [1, '#12a8e4']])
      g.fillText(name, 64, 190)

      g.font = '600 27px "Segoe UI"'
      g.textBaseline = 'middle'
      let x = 64
      for (const label of labels) {
        const width = g.measureText(label).width + 54
        g.fillStyle = fill(810, 862, [
          [0, 'rgb(255 255 255 / .95)'], [0.49, 'rgb(214 243 255 / .85)'],
          [0.5, 'rgb(160 222 250 / .8)'], [1, 'rgb(225 250 255 / .9)'],
        ])
        Object.assign(g, { strokeStyle: 'rgb(0 70 120 / .6)', lineWidth: 2 })
        g.beginPath()
        g.roundRect(x, 810, width, 52, 26)
        g.fill()
        g.stroke()
        g.fillStyle = '#04395c'
        g.fillText(label, x + 27, 837)
        x += width + 16
      }
    }

    const render = renderer.render
    renderer.render = function (scene, camera) {
      if (renderer.getRenderTarget()) return render.call(this, scene, camera)
      camera.position.set(hoop.x + ahead * 8.5 + side * 5, 2.1, hoop.z + side * 8.5 - ahead * 5)
      camera.lookAt(hoop.x - side * 1.2, hoop.y + 0.5, hoop.z + ahead * 1.2)
      camera.fov = 52
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      render.call(this, scene, camera)
      const past = (swimmer.x - hoop.x) * ahead + (swimmer.z - hoop.z) * side
      if (!swimmer.airborne || past < -0.3) return
      renderer.render = render
      const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 900 })
      const g = canvas.getContext('2d')
      g.drawImage(renderer.domElement, 0, 0, 1600, 900)
      draw(g)
      done(canvas.toDataURL('image/jpeg', 0.86))
    }
  }), [NAME, LABELS])
  await writeFile('docs/cover.jpg', Buffer.from(picture.split(',')[1], 'base64'))
} finally {
  await browser.close()
  await server.close()
}

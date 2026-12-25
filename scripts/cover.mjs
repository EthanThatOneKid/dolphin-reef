// Films a leap and draws the name and labels over it, for the README's cover (docs/cover.jpg) and for the preview of
// shared links (public/og.jpg).
// Needs Chrome, the Segoe UI font (Windows) and Playwright: `npm install --no-save playwright`.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const NAME = 'Iridelphin'
const PICTURES = [
  {
    file: 'docs/cover.jpg', width: 1600, height: 900, title: 150, base: 190, label: 27, fov: 52, shift: [0, 0],
    labels: ['Tilt to swim', '50+ creatures to find', 'Flips, rolls and hoops', 'Plays in your browser'],
  },
  // Shown small, so there are fewer words, and everything is larger. The leap moves aside for them.
  {
    file: 'public/og.jpg', width: 1200, height: 630, title: 140, base: 180, label: 36, fov: 41,
    shift: [225, -34], stacked: true,
    labels: ['Tilt to swim', '50+ creatures to find', 'Free in your browser'],
  },
]
const only = process.argv[2]

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] })
try {
  for (const picture of PICTURES) if (!only || picture.file.includes(only)) await film(picture)
} finally {
  await browser.close()
  await server.close()
}

async function film({ file, ...look }) {
  const page = await browser.newPage({ viewport: { width: look.width, height: look.height } })
  page.setDefaultTimeout(40_000)
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?seed=2007`)
  await page.waitForFunction(() => document.getElementById('sea').dataset.yaw)
  await page.getByRole('button', { name: 'Dive in' }).click()
  await page.waitForTimeout(1500)

  const picture = await page.evaluate(([name, look]) => new Promise((done) => {
    const { width, height, title, base, label, labels, fov, shift, stacked } = look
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
      g.font = `700 ${title}px "Segoe UI"`
      g.lineJoin = 'round'
      Object.assign(g, { shadowColor: 'rgb(0 50 110 / .55)', shadowBlur: 26, shadowOffsetY: 6 })
      Object.assign(g, { strokeStyle: '#fff', lineWidth: title * 0.133 })
      g.strokeText(name, 64, base)
      g.shadowColor = 'transparent'
      g.fillStyle = fill(base - title * 0.77, base + title * 0.2, [
        [0, '#48c8f8'], [0.52, '#0878c4'], [0.53, '#02508f'], [1, '#12a8e4'],
      ])
      g.fillText(name, 64, base)

      g.font = `600 ${label}px "Segoe UI"`
      g.textBaseline = 'middle'
      const [tall, gap] = [label * 1.93, 16]
      let [x, top] = [64, height - 38 - tall - (stacked ? (labels.length - 1) * (tall + gap) + 26 : 0)]
      for (const text of labels) {
        const wide = g.measureText(text).width + label * 2
        g.fillStyle = fill(top, top + tall, [
          [0, 'rgb(255 255 255 / .95)'], [0.49, 'rgb(214 243 255 / .85)'],
          [0.5, 'rgb(160 222 250 / .8)'], [1, 'rgb(225 250 255 / .9)'],
        ])
        Object.assign(g, { strokeStyle: 'rgb(0 70 120 / .6)', lineWidth: 2 })
        g.beginPath()
        g.roundRect(x, top, wide, tall, tall / 2)
        g.fill()
        g.stroke()
        g.fillStyle = '#04395c'
        g.fillText(text, x + label, top + tall * 0.52)
        if (stacked) top += tall + gap
        else x += wide + gap
      }
    }

    const render = renderer.render
    renderer.render = function (scene, camera) {
      if (renderer.getRenderTarget()) return render.call(this, scene, camera)
      camera.position.set(hoop.x + ahead * 8.5 + side * 5, 2.1, hoop.z + side * 8.5 - ahead * 5)
      camera.lookAt(hoop.x - side * 1.2, hoop.y + 0.5, hoop.z + ahead * 1.2)
      camera.fov = fov
      camera.setViewOffset(width, height, -shift[0], -shift[1], width, height)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      render.call(this, scene, camera)
      const past = (swimmer.x - hoop.x) * ahead + (swimmer.z - hoop.z) * side
      if (!swimmer.airborne || past < -0.3) return
      renderer.render = render
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const g = canvas.getContext('2d')
      g.drawImage(renderer.domElement, 0, 0, width, height)
      draw(g)
      done(canvas.toDataURL('image/jpeg', 0.86))
    }
  }), [NAME, look])
  await writeFile(file, Buffer.from(picture.split(',')[1], 'base64'))
  await page.close()
}

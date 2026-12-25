// Draws the icon and writes every size of it into public/. Needs Chrome and Playwright:
// `npm install --no-save playwright`.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const DOLPHIN = `M57.5 36.6C54.6 35.6 52.2 33.6 50.8 30.6C49 24 44 18.6 37.6 16.6C37 12 33.4 8.4 27.6 7.2C29.8 10.8
  29.9 14 28.4 16.6C19 19.6 13 28 11.4 39.4C7.6 41.6 5 45.6 4.6 50.6C8 48.2 11 47.6 13.6 48.2C15.2
  51.6 18.2 54 22.6 54.6C22 49.6 19.6 45 16.4 41.6C18.4 35 23.2 31.8 29.8 31.8C29.8 37 31.6 41.8 36
  45.4C37 40.8 38.4 37 40.4 34.4C44.2 36.4 48 38.4 51.6 39.2C54.4 39.8 57 39 57.5 36.6Z`

/** icon is the dolphin leaping over a glossy tile. "corner" rounds the tile, and "size" scales the dolphin. */
const icon = (corner, size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="sea" x2="0" y2="1">
      <stop stop-color="#5fd4ff"/><stop offset=".5" stop-color="#0b8fe0"/><stop offset=".51" stop-color="#0468b8"/>
      <stop offset="1" stop-color="#14c4e8"/>
    </linearGradient>
    <linearGradient id="skin" x2="0" y2="1">
      <stop offset=".3" stop-color="#fff"/><stop offset="1" stop-color="#c4efff"/>
    </linearGradient>
    <clipPath id="tile"><rect width="64" height="64" rx="${corner}"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <path fill="url(#sea)" d="M0 0h64v64H0z"/>
    <ellipse cx="32" cy="2" rx="46" ry="24" fill="#fff" opacity=".22"/>
  </g>
  <g transform="translate(32 32) scale(${size}) translate(-31 -31)">
    <path fill="#023e78" opacity=".45" transform="translate(0 1.8)" d="${DOLPHIN}"/>
    <path fill="url(#skin)" d="${DOLPHIN}"/>
    <circle cx="45.6" cy="29.2" r="1.7" fill="#04395c"/>
  </g>
</svg>
`
const rounded = icon(14, 1)
// Phones cut these to a shape of their own, so the tile fills the square and the dolphin keeps away from the edge.
const full = icon(0, 0.86)
const maskable = icon(0, 0.74)

/** ico packs PNG pictures into one .ico file. */
function ico(pictures) {
  const head = Buffer.alloc(6 + pictures.length * 16)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let at = head.length
  pictures.forEach(({ size, png }, i) => {
    const entry = 6 + i * 16
    head.writeUInt8(size, entry)
    head.writeUInt8(size, entry + 1)
    head.writeUInt16LE(1, entry + 4)
    head.writeUInt16LE(32, entry + 6)
    head.writeUInt32LE(png.length, entry + 8)
    head.writeUInt32LE(at, entry + 12)
    at += png.length
  })
  return Buffer.concat([head, ...pictures.map(({ png }) => png)])
}

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const paint = async (svg, size) => {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${svg}`)
    return page.screenshot({ omitBackground: true })
  }
  const small = []
  for (const size of [16, 32, 48]) small.push({ size, png: await paint(rounded, size) })
  await writeFile('public/favicon.svg', rounded)
  await writeFile('public/favicon.ico', ico(small))
  await writeFile('public/apple-touch-icon.png', await paint(full, 180))
  await writeFile('public/icon-192.png', await paint(rounded, 192))
  await writeFile('public/icon-512.png', await paint(rounded, 512))
  await writeFile('public/icon-maskable-512.png', await paint(maskable, 512))
} finally {
  await browser.close()
}

import '@/game.css'
import {
  Color, DirectionalLight, HemisphereLight, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer,
} from 'three'
import { Album } from '@/album/album'
import { Book } from '@/album/book'
import { Ambient } from '@/ambient'
import { commandForButton, commandForKey, type CommandId } from '@/controls'
import type { DevPanel } from '@/dev'
import { CREATURES, WORTH } from '@/album/creatures'
import { Portraits } from '@/album/portraits'
import { Dolphin } from '@/dolphin'
import { Fish } from '@/fish'
import { Flare } from '@/flare'
import { chartFloor, floorAt, seeded } from '@/ground'
import { moveFocus, Pad } from '@/gamepad'
import { buzz } from '@/haptics'
import { Hoops } from '@/hoops'
import { offerInstall, saveOffline } from '@/install'
import { layOut } from '@/layout'
import { census, type Around } from '@/life/kit'
import { newLife } from '@/life/all'
import { screenAngle, Sensors } from '@/sensors'
import { invert, loadSettings, saveSettings, type Settings } from '@/settings'
import { labelButtons, SettingsPanel } from '@/settings-panel'
import { castShadow, settleShadows } from '@/shadows'
import { Solids } from '@/solids'
import { Sharpness } from '@/sharpness'
import { Sonar } from '@/sonar'
import { Sound } from '@/sound'
import { boost, leanOnScreen, newSwimmer, steerFromTilt, swim, type Steering, type SwimEvent } from '@/swim'
import { tuning } from '@/tuning'
import { Bubbles, installWater, newBackdrop, newSurface, ring, sea, Shafts, spread, SUN } from '@/water'
import { World } from '@/world'
import { seedNumber, tidySeed, Worlds, type Save } from '@/worlds'

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

// --- Which world -------------------------------------------------------------

const worlds = new Worlds(shelf())
worlds.receive(location.hash)
/** The address says which world to show. Without it, carry on with the last one, or make a new one. */
const seed = tidySeed(new URLSearchParams(location.search).get('seed')) ?? worlds.list[0]?.[0] ?? worlds.unused()
const saved = worlds.load(seed)
history.replaceState(null, '', addressOf(seed))
layOut(seedNumber(seed))

/** addressOf is this page with another world, or without one. */
function addressOf(seed?: string) {
  const address = new URL(location.href)
  address.hash = ''
  if (seed === undefined) address.searchParams.delete('seed')
  else address.searchParams.set('seed', seed)
  return address
}

const canvas = find<HTMLCanvasElement>('sea')
const fog = installWater()
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
const scene = new Scene()
const camera = new PerspectiveCamera(62, 1, 0.1, 900)
scene.fog = fog

const backdrop = newBackdrop()
{
  // Reflections come from the sky, whichever side of the surface things are on.
  const sky = new Scene()
  sea.under.value = 0
  sky.add(backdrop)
  const generator = new PMREMGenerator(renderer)
  scene.environment = generator.fromScene(sky).texture
  scene.environmentIntensity = 0.5
  generator.dispose()
  sea.under.value = 1
}
const sun = new DirectionalLight('#fff6dc', 2.6)
sun.position.copy(SUN)
scene.add(backdrop, sun, new HemisphereLight(new Color('#fbffff'), new Color('#4fa3c4'), 1.9))

const random = seeded(seedNumber(seed))
const solids = new Solids()
const world = new World(scene, random, solids)
const hoops = new Hoops(scene, world.hoops, solids)
const fish = new Fish(scene, random, floorAt)
const life = newLife(scene, random, solids, () => sound.gull())
// Everything has its place now.
chartFloor()
const bubbles = new Bubbles(world.pearls)
const player = new Dolphin()
const pod = [{ dolphin: new Dolphin(), delay: 0.16, side: 2.5 }, { dolphin: new Dolphin(), delay: 0.32, side: -2.7 }]
pod.forEach(({ dolphin }, i) => dolphin.mesh.scale.setScalar(i ? 0.72 : 0.88))
const flare = new Flare()
scene.add(newSurface(world.land), new Shafts().mesh, bubbles.mesh, player.mesh, flare.group)
scene.add(...pod.map(({ dolphin }) => dolphin.mesh))

const album = new Album(scene, saved?.found)
/** The best score of each trick landed in this world. */
const best = new Map(Object.entries(saved?.tricks ?? {}))
const portraits = new Portraits(renderer, scene.environment)
const book = new Book(album, portraits, best)
const sensors = new Sensors()
const pad = new Pad()
const sound = new Sound()
const settings = loadSettings(shelf())
const panel = new SettingsPanel(settings, change)
labelButtons()
if (!settings.sound) sound.toggle()
find('sound').ariaPressed = String(sound.on)
const sonar = new Sonar(album, find('marks'))
const ambient = new Ambient(album, solids)
const swimmer = { ...newSwimmer(), ...saved?.at }

/** shelf is where the worlds are saved. Just asking for it can fail when storage is blocked. */
function shelf() {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

// --- Input -----------------------------------------------------------------

const keys = new Set<string>()
/** "travel" is how far the mouse has moved. The click that starts the game shouldn't also steer. */
let pressed: { x: number; y: number; at: number } | undefined
const pointer = { x: 0, y: 0, down: false, travel: 0 }
/** Which of tilt, pointer, gamepad and keys steers: whichever moved last. */
let steeredBy: 'tilt' | 'pointer' | 'pad' | 'keys' | undefined
let levelLean: number | undefined
let tiltMark = { turn: 0, climb: 0 }
const steering = { turn: 0, climb: 0 }
let started = false

function readSteering(): Steering {
  const right = Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'))
  const up = Number(keys.has('ArrowUp') || keys.has('KeyW')) - Number(keys.has('ArrowDown') || keys.has('KeyS'))
  if (right || up) {
    steeredBy = 'keys'
    // However the device is held now is level, so that it doesn't pull the other way once the key is let go.
    if (sensors.tilt) {
      levelLean = leanOnScreen(sensors.tilt, screenAngle())
      tiltMark = { ...steerFromTilt(sensors.tilt, screenAngle(), levelLean) }
    }
    return { turn: right, climb: up }
  }
  if (pad.steers) {
    steeredBy = 'pad'
    if (sensors.tilt && levelLean !== undefined) tiltMark = { ...steerFromTilt(sensors.tilt, screenAngle(), levelLean) }
    return pad.steering
  }
  if (sensors.tilt) {
    levelLean ??= leanOnScreen(sensors.tilt, screenAngle())
    const tilt = steerFromTilt(sensors.tilt, screenAngle(), levelLean)
    if (Math.hypot(tilt.turn - tiltMark.turn, tilt.climb - tiltMark.climb) > 0.12) {
      steeredBy = 'tilt'
      tiltMark = tilt
    }
    if (steeredBy === 'tilt') return tilt
  }
  return steeredBy === 'pointer' ? { turn: pointer.x, climb: pointer.y } : { turn: 0, climb: 0 }
}

function movePointer(event: PointerEvent) {
  const reach = Math.min(innerWidth, innerHeight) * 0.42
  const soften = (value: number) => Math.max(-1, Math.min(1, value))
  pointer.x = soften((event.clientX - innerWidth / 2) / reach)
  pointer.y = soften((innerHeight / 2 - event.clientY) / reach)
}

canvas.addEventListener('pointermove', (event) => {
  // A resting trackpad jitters, and a finger holding the screen to sprint wobbles while tilting.
  const steady = steeredBy === 'tilt' || steeredBy === 'pad' || steeredBy === 'keys'
  if (steady && (event.pointerType !== 'mouse' || Math.hypot(event.movementX, event.movementY) < 6)) return
  pointer.travel += Math.hypot(event.movementX, event.movementY)
  if (!started || event.pointerType === 'mouse' && pointer.travel < 60) return
  steeredBy = 'pointer'
  if (sensors.tilt && levelLean !== undefined) tiltMark = steerFromTilt(sensors.tilt, screenAngle(), levelLean) as typeof tiltMark
  movePointer(event)
})
canvas.addEventListener('pointerdown', (event) => {
  if (watching) return stopWatching()
  pointer.down = true
  pressed = { x: event.clientX, y: event.clientY, at: event.timeStamp }
  canvas.setPointerCapture(event.pointerId)
  // Someone steering with the keys clicks to sprint or for sonar, not to go where the mouse happens to be.
  if (steeredBy !== 'tilt' && !(steeredBy === 'keys' && event.pointerType === 'mouse')) {
    steeredBy = 'pointer'
    movePointer(event)
  }
})
for (const type of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(type, (event) => {
    pointer.down = false
    // Holding is for sprinting, and a quick tap is for sonar.
    const tapped = type === 'pointerup' && pressed && event.timeStamp - pressed.at < 200
      && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 12
    pressed = undefined
    if (tapped && started) ping()
    // A lifted finger points nowhere, so go straight.
    if (event.pointerType !== 'mouse') pointer.x = pointer.y = 0
  })
}
canvas.addEventListener('contextmenu', (event) => event.preventDefault())

const actions: Record<CommandId, () => unknown> = {
  sonar: ping, watch, book: openBook, center: recenter, sound: () => change('sound'), full: toggleFullScreen, settings: openSettings,
}
/** opened is the album or the settings, whichever is on screen. The game waits meanwhile. */
const opened = () => [book, panel].find(({ open }) => open)
addEventListener('keydown', (event) => {
  // Typing in the developer panel.
  if (event.target instanceof HTMLInputElement) return
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const command = commandForKey(event.code)
  const dialog = opened()
  if (dialog) {
    // The key that opened it closes it again.
    if (!event.repeat && command === (dialog === book ? 'book' : 'settings')) dialog.close()
    return
  }
  if (watching) {
    event.preventDefault()
    if (!event.repeat) stopWatching()
    return
  }
  if (!event.repeat && started) {
    if (command) actions[command]()
    else if (event.code === 'Backquote') void toggleDev()
  }
  keys.add(event.code)
  if (event.code.startsWith('Arrow') || event.code === 'Space' && started) event.preventDefault()
})
addEventListener('keyup', (event) => keys.delete(event.code))
addEventListener('blur', () => {
  keys.clear()
  pointer.down = false
})

for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.wake())
addEventListener('gamepadconnected', ({ gamepad }) => {
  if (gamepad.mapping === 'standard') say('Gamepad ready: stick to steer, A to sprint, X for sonar', 6)
})

/** usePad does what the buttons of a gamepad ask for. Steering and sprinting are read along with the rest. */
function usePad(now: number) {
  pad.read(now / 1000)
  const { hit, step } = pad
  const dialog = opened()
  if (dialog || !started) {
    const menu = find(book.open ? 'album' : panel.open ? 'options' : 'intro')
    if (dialog && (hit.has('B') || hit.has(book.open ? 'Y' : 'Start'))) return dialog.close()
    if (book.open && (hit.has('LB') || hit.has('RB'))) return book.turn()
    if (step) moveFocus(menu, step)
    if (!hit.has('A') && !hit.has('Start')) return
    const chosen = document.activeElement
    if (chosen instanceof HTMLButtonElement && menu.contains(chosen)) chosen.click()
    else if (!dialog) find('dive').click()
    return
  }
  if (watching) {
    if (hit.size) stopWatching()
    return
  }
  for (const button of hit) {
    const command = commandForButton(button)
    if (command) return void actions[command]()
  }
}

/** Seconds left of nearly standing still. */
let still = 0
/** impact makes a moment felt: the game holds still for a blink, and the phone or gamepad shakes. */
function impact(pause: number, strength: number) {
  still = Math.max(still, pause)
  buzz(strength, 0.06 + strength * 0.12, pad.source)
}

function recenter() {
  levelLean = sensors.tilt && leanOnScreen(sensors.tilt, screenAngle())
  if (sensors.tilt) steeredBy = 'tilt'
  say(sensors.tilt ? 'This is level now' : 'No tilt sensor is sending readings')
}

let dev: DevPanel | undefined
/** toggleDev opens the developer panel, which is only fetched when asked for. */
async function toggleDev() {
  if (dev) return dev.toggle()
  const { DevPanel } = await import('@/dev')
  dev ??= new DevPanel({
    swimmer,
    goldHoop() {
      const { x, z, yaw } = world.hoops.find(({ y }) => y > 4.5)!
      Object.assign(swimmer, {
        x: x - Math.sin(yaw) * 26, y: -12, z: z - Math.cos(yaw) * 26, yaw, pitch: 0, flip: 0, spin: 0, loop: 0,
        vx: 0, vy: 0, vz: 0, airborne: false, beached: false,
      })
    },
  })
}
if (new URLSearchParams(location.search).has('dev')) void toggleDev()

function openBook() {
  keys.clear()
  pointer.down = false
  book.show()
}

function openSettings() {
  keys.clear()
  pointer.down = false
  panel.show()
}

/** change turns one of the settings on or off, and remembers it. */
function change(key: keyof Settings) {
  settings[key] = !settings[key]
  saveSettings(settings, shelf())
  if (key !== 'sound') return
  sound.toggle()
  find('sound').ariaPressed = String(sound.on)
}

// --- Sonar and watching ------------------------------------------------------

function ping() {
  if (watching || cut) return
  if (at.y > -0.5) return say('Sonar only works under water', 2)
  if (sonar.ping(at)) sound.sonar()
}
sonar.onEcho = (side, front, distance) => sound.echo(side, front, distance)
sonar.onSilence = () => {
  if (album.found.size < CREATURES.size) say('Nothing new near here. Try somewhere else.', 3)
}

/** Whether the camera is filming the reef by itself, while the dolphin rests. */
let watching = false
/** What happens once the screen has gone blue. */
let cut: { at: number; action: () => void } | undefined
let awake: Promise<WakeLockSentinel | undefined> | undefined

function cutTo(action: () => void) {
  find('veil').classList.add('on')
  cut = { at: performance.now() + 500, action }
}

function watch() {
  if (watching || cut) return
  if (swimmer.airborne || swimmer.beached || swimmer.loop) return say('Settle down in the water first', 2)
  sonar.stop()
  cutTo(() => {
    watching = true
    find('hud').hidden = true
    // Nobody touches the screen for a while, and a phone would turn it off.
    awake = navigator.wakeLock?.request('screen').catch(() => undefined)
    say('Tap, or press any key, to swim on', 5)
    nextShot()
  })
}

function nextShot() {
  const creature = ambient.next(camera)
  if (!creature) return swimOn()
  const known = album.found.has(creature.id)
  const [name, text] = find('caption').children
  name.textContent = known ? creature.name : '???'
  text.textContent = known ? creature.fact : creature.hint
  find('caption').hidden = false
}

function stopWatching() {
  if (cut?.action === swimOn) return
  cutTo(swimOn)
}

function swimOn() {
  watching = false
  void awake?.then((lock) => lock?.release())
  find('caption').hidden = true
  find('hud').hidden = false
  pointer.x = pointer.y = 0
  // The device may be held differently by now.
  levelLean = undefined
  chase.yaw = swimmer.yaw
  chase.pitch = 0
  eye.set(at.x - Math.sin(swimmer.yaw) * view.distance, at.y + view.height, at.z - Math.cos(swimmer.yaw) * view.distance)
  camera.fov = camera.aspect < 1 ? view.viewTall : view.view
  film(0.001)
}

/** rest keeps the dolphin where it is. */
function rest(dt: number) {
  const slow = Math.exp(-3 * dt)
  swimmer.vx = swimmer.vy = swimmer.vz = 0
  swimmer.pitch *= slow
  swimmer.roll *= slow
  steering.turn = steering.climb = 0
  effort *= slow
  player.mesh.position.copy(at).y += Math.sin(sea.time.value * 0.8) * 0.2
  player.pose(swimmer.yaw, swimmer.pitch, swimmer.roll, 0.1, 0, dt)
  followers(dt)
}

/** switchWorld goes back to the list of worlds. */
function switchWorld() {
  keep()
  location.reload()
}

async function toggleFullScreen() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen()
    await document.documentElement.requestFullscreen()
    // Keep the picture from flipping mid-turn, where the browser allows it.
    await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.(screen.orientation.type)
  } catch {
    // iPhones have no full screen, and most computers can't lock the picture.
  }
}

for (const [id, action] of Object.entries({ ...actions, switch: switchWorld })) {
  find(id).addEventListener('click', () => {
    void action()
    // Give Space back to sprinting.
    find(id).blur()
  })
}

find('setup').addEventListener('click', openSettings)
offerInstall(find('install'), find('keep'))
saveOffline(() => !started)

find('dive').addEventListener('click', () => {
  started = true
  // It swims about by itself behind the menu.
  Object.assign(swimmer, saved?.at)
  keep()
  pointer.travel = 0
  sound.start()
  sound.call()
  void sensors.start()
  // Level is however the device is held once the player is ready.
  levelLean = undefined
  find('intro').hidden = true
  find('hud').hidden = false
  say(saved ? `Welcome back to world ${seed}` : 'Follow the pearls')
})

/** describe sums up a save in a few words. */
function describe({ found, pearls, points }: Save) {
  const pearl = pearls.length === 1 ? 'pearl' : 'pearls'
  return `${found.length}/${CREATURES.size} creatures · ${pearls.length} ${pearl} · ${points.toLocaleString('en')} points`
}

if (saved) find('dive').textContent = `Resume world ${seed}`
find('worlds').hidden = worlds.list.length === 0
find('worlds').querySelector('.list')!.append(...worlds.list.map(([name, save]) => newRow(name, save)))

function newButton(text: string, action: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = text
  button.addEventListener('click', action)
  return button
}

/** newRow is a world in the list, with a button to delete it that asks first. */
function newRow(name: string, save: Save) {
  const [row, title, sum, question] = ['div', 'b', 'span', 'p'].map((tag) => document.createElement(tag))
  title.textContent = `World ${name}`
  sum.textContent = describe(save)
  const go = newButton('', () => name === seed ? find('dive').click() : location.assign(addressOf(name)))
  go.append(title, sum)
  if (name === seed) go.ariaCurrent = 'true'

  const remove = newButton('✕', () => {
    row.replaceChildren(question, yes, no)
    // The safe choice, for whoever presses Enter without reading.
    no.focus()
  })
  remove.className = 'small'
  remove.title = remove.ariaLabel = `Delete world ${name}`
  question.textContent = `Delete world ${name} and its progress for good?`
  const yes = newButton('Delete', () => {
    worlds.remove(name)
    // The world on show is gone too, so go to the last one played, or a new one.
    if (name === seed) location.replace(addressOf())
    row.remove()
    find('worlds').hidden = worlds.list.length === 0
  })
  yes.className = 'small danger'
  const no = newButton('Keep', () => {
    row.replaceChildren(go, remove)
    remove.focus()
  })
  no.className = 'small'
  row.append(go, remove)
  return row
}
find('fresh').addEventListener('click', () => location.assign(addressOf(worlds.unused())))

// --- Display ---------------------------------------------------------------

let quietAt = 0
let next: { text: string; at: number } | undefined
/** later says something once the message before it has had its time. */
const later = (text: string, wait: number) => { next = { text, at: sea.time.value + wait } }
function say(text: string, seconds = 3) {
  find('notice').textContent = text
  find('notice').hidden = false
  quietAt = sea.time.value + seconds
}

const show = (id: string, text: string) => {
  if (find(id).textContent !== text) find(id).textContent = text
}

/** fill sets how full one of the glass tubes is. */
function fill(id: string, share: number) {
  const tube = find(id)
  const percent = String(Math.round(share * 100))
  if (tube.ariaValueNow === percent) return
  tube.ariaValueNow = percent
  ;(tube.firstElementChild as HTMLElement).style.width = `${percent}%`
}

const sharpness = new Sharpness(Math.min(devicePixelRatio, 1.75))
function resize() {
  renderer.setPixelRatio(sharpness.value)
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
}
addEventListener('resize', resize)
resize()

// --- The game --------------------------------------------------------------

/** For filling a page of the album. */
const PAGE_BONUS = 2000

type Mark = { t: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; way: number }
const wake: Mark[] = []
let [points, found, streak, streakUntil, effort, threaded, lift] = [0, 0, 0, 0, 0, 0, 0]
let lowAir = false
let justBackflips = 0
if (saved) {
  points = saved.points
  for (const i of saved.pearls) if (world.pearls[i]) world.pearls[i].taken = true
  found = world.pearls.filter(({ taken }) => taken).length
}

/** The last good place to come back to. */
let resting = saved?.at

/** keep saves this world. It does nothing until the player has started, so just looking leaves no trace. */
function keep() {
  if (!started) return
  const { x, y, z, yaw } = swimmer
  // Always come back in open water, not halfway through a leap.
  if (!swimmer.airborne && !swimmer.loop && y < -1.5) resting = { x, y, z, yaw }
  worlds.save(seed, {
    found: [...album.found], tricks: Object.fromEntries(best), points, at: resting, played: Date.now(),
    pearls: world.pearls.flatMap(({ taken }, i) => taken ? [i] : []),
  })
}
setInterval(keep, 4000)
addEventListener('pagehide', keep)
document.addEventListener('visibilitychange', () => document.hidden && keep())

let cardUntil = 0
const at = new Vector3(swimmer.x, swimmer.y, swimmer.z)
const was = at.clone()
const eye = new Vector3(at.x - Math.sin(swimmer.yaw) * 8, at.y + 1.8, at.z - Math.cos(swimmer.yaw) * 8)
const look = new Vector3()
const ahead = new Vector3()
const wanted = new Vector3()
const hidden = new Vector3()
/** Which way the camera looks. It swings after the dolphin, so that looping round never flips the picture. */
const chase = { yaw: swimmer.yaw, pitch: 0 }
const wrap = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians))

function splash(x: number, z: number, size: number) {
  bubbles.burst(x, 0.1, z, Math.round(40 * size), 6 * size, true)
  bubbles.burst(x, -0.8, z, Math.round(26 * size), 3.5)
  spread(x, z, size)
  sound.splash(size)
}

const around: Around = {
  dolphin: at, velocity: new Vector3(), camera, solids, time: 0, dt: 0,
  splash(x, z, size) {
    const away = Math.hypot(x - eye.x, z - eye.z)
    if (away > 90) return
    bubbles.burst(x, 0.1, z, Math.ceil(24 * size), 5 * Math.sqrt(size), true)
    if (size > 0.12) spread(x, z, size)
    if (size > 0.2 && away < 45) sound.splash(size * (1 - away / 45))
  },
  puff(x, y, z, count) {
    if (Math.hypot(x - eye.x, y - eye.y, z - eye.z) < 50) bubbles.burst(x, y, z, Math.min(count, 14), 1.4)
  },
}

function play(dt: number) {
  const asked = started ? invert(readSteering(), settings) : { turn: Math.sin(sea.time.value * 0.3) * 0.25, climb: Math.sin(sea.time.value * 0.5) * 0.12 }
  const quick = 1 - Math.exp(-tuning.steering.quickness * dt)
  steering.turn += (asked.turn - steering.turn) * quick
  steering.climb += (asked.climb - steering.climb) * quick
  const sprint = started && (pointer.down || keys.has('Space') || keys.has('ShiftLeft') || pad.sprint)
  if (!started) swimmer.air = 1

  const event = swim(swimmer, steering, sprint, dt, floorAt, solids)
  was.copy(at)
  at.set(swimmer.x, swimmer.y, swimmer.z)
  if (event?.kind === 'leap') {
    const help = started && hoops.help(at, { x: swimmer.vx, y: swimmer.vy, z: swimmer.vz })
    if (help) {
      swimmer.vx += help.x
      swimmer.vy += help.y
      swimmer.vz += help.z
    }
  }
  if (event) react(event)
  const hoop = started && hoops.pass(was, at)
  if (hoop) {
    threaded++
    const worth = hoop.y > 4.5 ? 500 : hoop.y > 0 ? 200 : 100
    points += worth
    boost(swimmer, 0.25)
    bubbles.burst(at.x, at.y, at.z, 24, 5, swimmer.airborne)
    sound.harp()
    impact(tuning.feel.hoopPause, 0.45)
    say(`Through the hoop +${worth}`, 1.6)
  }

  for (const pearl of world.pearls) {
    if (pearl.taken || Math.hypot(pearl.x - at.x, pearl.y - at.y, pearl.z - at.z) > 2.1) continue
    pearl.taken = true
    streak = sea.time.value < streakUntil ? streak + 1 : 0
    streakUntil = sea.time.value + 2.5
    sound.pearl(streak)
    bubbles.burst(pearl.x, pearl.y, pearl.z, 9, 2)
    if (++found === world.pearls.length) {
      say('Every pearl found. The reef is yours.', 8)
      sound.call()
    }
  }

  if (swimmer.gasping) say('Going up for air', 0.3)
  else if (swimmer.air < 0.3 && !lowAir) say('Low on air. Swim to the surface.', 4)
  lowAir = swimmer.air < 0.3

  effort += ((sprint ? 1 : 0.25 + Math.abs(steering.climb) * 0.3) - effort) * (1 - Math.exp(-4 * dt))
  player.mesh.position.copy(at)
  player.pose(swimmer.yaw, swimmer.pitch + swimmer.flip, swimmer.roll + swimmer.spin, swimmer.airborne ? 0.1 : effort, steering.turn * 0.24, dt)
  if (sprint && !swimmer.airborne && Math.random() < dt * 30) bubbles.burst(at.x, at.y, at.z, 1, 0.8)
  followers(dt)
}

album.onFind = (creature, finished) => {
  const worth = WORTH[creature.rarity]
  points += worth
  book.announce(creature, worth)
  cardUntil = sea.time.value + 4
  sound.cheer(creature.rarity === 'common' ? 2 : creature.rarity === 'uncommon' ? 3 : 5)
  if (album.found.size === CREATURES.size) say('Every creature found. The album is full!', 8)
  else if (finished) {
    points += PAGE_BONUS
    say(`${finished.title}: page complete +${PAGE_BONUS.toLocaleString('en')}`, 5)
  }
}

function react(event: SwimEvent) {
  if (event.kind === 'bump') {
    sound.bump(event.force)
    if (started) buzz(Math.min(0.5, event.force * 0.03), 0.08, pad.source)
    bubbles.burst(at.x, at.y, at.z, 5, 1.5)
    return
  }
  const size = Math.min(1, event.speed / 15)
  if (event.kind === 'leap') {
    threaded = 0
    return splash(at.x, at.z, size)
  }
  splash(at.x, at.z, event.clean ? size : 1)
  if (!started) return
  if (!event.clean) {
    say('Belly flop! Let go sooner to land nose first.', 2.2)
    impact(tuning.feel.flopPause, 1)
  } else if (event.trick) {
    // Hoops on the way multiply the trick.
    const { name, flips, rolls } = event.trick
    const fresh = !best.has(name)
    // The first of each kind pays double.
    const worth = event.trick.points * (1 + threaded) * (fresh ? 2 : 1)
    best.set(name, Math.max(worth, best.get(name) ?? 0))
    points += worth
    say(`${fresh ? 'New trick! ' : ''}${name}${threaded ? ` through ${threaded > 1 ? `${threaded} hoops` : 'the hoop'}` : ''} +${worth}`, 2.6)
    if (worth >= tuning.feel.goodLanding) {
      sound.applause()
      impact(tuning.feel.landingPause, 0.75)
    } else sound.cheer(2 + Math.abs(flips) + Math.abs(rolls))
    // Holding up to leap makes backflips come by themselves. The rest need telling.
    justBackflips = flips > 0 && !rolls ? justBackflips + 1 : 0
    if (justBackflips === 2) later(`In the air, steer ${settings.invertClimb ? 'up' : 'down'} for a frontflip, or left or right to roll`, 2.8)
  } else if (event.peak > 4) say(`${event.peak.toFixed(1)} metres up!`, 1.6)
}

/** The pod swims where the player was a moment ago, so it follows through leaps too. */
function followers(dt: number) {
  const now = sea.time.value
  wake.push({ t: now, x: at.x, y: at.y, z: at.z, yaw: swimmer.yaw, pitch: swimmer.pitch + swimmer.flip, roll: swimmer.roll + swimmer.spin, way: chase.yaw })
  while (wake.length > 2 && wake[1].t < now - 1.2) wake.shift()
  pod.forEach(({ dolphin, delay, side }, i) => {
    let n = wake.length - 1
    while (n > 0 && wake[n].t > now - delay) n--
    const [mark, next] = [wake[n], wake[Math.min(n + 1, wake.length - 1)]]
    const blend = next.t > mark.t ? Math.min(1, Math.max(0, (now - delay - mark.t) / (next.t - mark.t))) : 0
    const mix = (key: keyof Mark) => mark[key] + (next[key] - mark[key]) * blend
    // At the end of a loop the same pose gets other angles, and halfway between the two is nonsense.
    const renamed = Math.abs(wrap(next.yaw - mark.yaw)) > 1.5
    // Turns are the short way round: a finished flip drops a whole turn from one mark to the next.
    const turn = (key: 'yaw' | 'pitch' | 'roll') => {
      return renamed ? mark[key] : mark[key] + wrap(next[key] - mark[key]) * blend
    }
    const drift = side + Math.sin(now * 0.6 + i * 2) * 0.5
    const [x, z] = [mix('x') - Math.cos(mix('way')) * drift, mix('z') + Math.sin(mix('way')) * drift]
    const y = mix('y') + Math.sin(now * 0.8 + i * 3) * 0.35
    dolphin.mesh.position.set(x, Math.max(y, floorAt(x, z) + 0.8), z)
    solids.push(dolphin.mesh.position, 0.6)
    dolphin.pose(turn('yaw'), turn('pitch'), turn('roll'), effort, steering.turn * 0.2, dt)
  })
}

const view = tuning.camera
function film(dt: number) {
  // Past straight up or down, the dolphin is on its way back.
  const over = Math.abs(swimmer.pitch) > Math.PI / 2
  const swing = wrap(swimmer.yaw + (over ? Math.PI : 0) - chase.yaw)
  chase.yaw += Math.sign(swing) * Math.min(Math.abs(swing) * (1 - Math.exp(-view.swing * dt)), view.fastestSwing * dt)
  // Leave the steepest part of a loop to the dolphin.
  const level = Math.max(-view.steepest, Math.min(view.steepest, Math.asin(Math.sin(swimmer.pitch)) * view.climbShare))
  chase.pitch += (level - chase.pitch) * (1 - Math.exp(-view.swing * dt))
  ahead.set(Math.sin(chase.yaw) * Math.cos(chase.pitch), Math.sin(chase.pitch), Math.cos(chase.yaw) * Math.cos(chase.pitch))
  // A tall, narrow screen needs more distance to show the reef on either side.
  const back = camera.aspect < 1 ? view.distanceTall : view.distance
  // Stand back in the air, so the whole trick is in view.
  lift += (Number(swimmer.airborne) - lift) * (1 - Math.exp(-3 * dt))
  wanted.copy(at).addScaledVector(ahead, -back - lift * view.airDistance)
  wanted.y += view.height
  eye.lerp(wanted, 1 - Math.exp(-view.follow * dt))
  eye.y = Math.max(eye.y, floorAt(eye.x, eye.z) + 0.9)
  solids.push(eye, 0.5)
  camera.position.copy(eye)
  // Never sit right in the waterline.
  if (Math.abs(eye.y) < 0.45) camera.position.y = eye.y < 0 ? -0.45 : 0.45
  look.copy(at).addScaledVector(ahead, view.lookAhead)
  look.y += 0.3
  camera.lookAt(look)
  camera.rotateZ(steering.turn * view.lean)
  const wide = (camera.aspect < 1 ? view.viewTall : view.view) + effort * view.sprintView
  camera.fov += (wide - camera.fov) * (1 - Math.exp(-4 * dt))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// Prepare for drawing everything while the menu is open. Otherwise the game stops for a moment whenever something
// comes into view for the first time.
void renderer.compileAsync(scene, camera).then(() => portraits.prepare(album.missing))

let last = performance.now()
renderer.setAnimationLoop((now) => {
  const elapsed = (now - last) / 1000
  last = now
  usePad(now)
  // The reef holds its breath while the album or the settings are open.
  if (opened()) return
  if (sharpness.frame(elapsed)) resize()
  const dt = Math.min(Math.max(elapsed, 0), 0.05) * tuning.game.speed * (still > 0 ? 0.06 : 1)
  still -= elapsed
  sea.time.value += dt
  if (watching) {
    rest(dt)
    if (ambient.update(dt, camera) && !cut) cutTo(nextShot)
  } else {
    play(dt)
    film(dt)
  }
  const under = camera.position.y < 0
  sea.under.value = under ? 1 : 0
  fog.near = sea.time.value
  fog.far = sea.under.value && 1 + ring.reach
  world.update(camera.position, dt)
  hoops.update(dt, camera)
  // Nobody should shy away from a dolphin that is only watching, so they are told it is deep in the sand.
  if (watching) around.dolphin = hidden.set(camera.position.x, floorAt(camera.position.x, camera.position.z) - 20, camera.position.z)
  else around.dolphin = at
  if (cut) census.on = true
  fish.update(around.dolphin, camera, floorAt, solids, dt, watching)
  around.velocity.set(swimmer.vx, swimmer.vy, swimmer.vz)
  around.time = sea.time.value
  around.dt = dt
  for (const species of life) species.update(around)
  if (started && !watching) album.look(at, camera)
  sonar.update(dt, at, camera)
  if (cut && now > cut.at) {
    const { action } = cut
    cut = undefined
    census.on = false
    action()
    find('veil').classList.remove('on')
  }
  for (const { mesh } of [player, ...pod.map(({ dolphin }) => dolphin)]) {
    castShadow(mesh.position, mesh.quaternion, 1.5 * mesh.scale.x, 0.5 * mesh.scale.x)
  }
  settleShadows(camera.position)
  bubbles.update(camera, dt)
  flare.update(camera, under)
  sound.update(under, started && !watching ? swimmer.momentum : 0)
  renderer.render(scene, camera)
  dev?.update()

  if (sea.time.value > quietAt) find('notice').hidden = true
  if (next && sea.time.value > next.at) {
    say(next.text, 5)
    next = undefined
  }
  if (sea.time.value > cardUntil) find('find').hidden = true
  show('met', `${album.found.size}/${CREATURES.size}`)
  show('pearls', `${found}/${world.pearls.length}`)
  show('points', points.toLocaleString('en'))
  fill('air', swimmer.air)
  fill('momentum', swimmer.momentum)
  find('air').classList.toggle('low', swimmer.air < 0.3)
  // For the browser test.
  canvas.dataset.yaw = swimmer.yaw.toFixed(3)
  canvas.dataset.pitch = swimmer.pitch.toFixed(3)
  if (levelLean !== undefined) canvas.dataset.level = levelLean.toFixed(1)
})

if (import.meta.env.DEV) Object.assign(window, { reef: { swimmer, pearls: world.pearls, hoops: world.hoops, info: renderer.info, renderer, scene, camera, life, album, book, sonar, ambient } })

import type { Album } from '@/album/album'
import { CREATURES, PAGES, type Creature } from '@/album/creatures'
import type { Portraits } from '@/album/portraits'
import { landed, TRICKS, type Best, type TrickCard } from '@/album/tricks'

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

const PARTS = ['creatures', 'tricks'] as const
type Part = typeof PARTS[number]

function newCard(kind: string, action: () => void) {
  const card = make('button', `card ${kind}`)
  card.type = 'button'
  card.append(make('i', 'frame'), make('b'))
  card.addEventListener('click', action)
  return card
}

/** hang puts a copy of a picture in a frame, as the same one can be in two places. */
function hang(picture: HTMLCanvasElement | undefined, frame: Element) {
  if (!picture) return
  const copy = make('canvas')
  copy.width = copy.height = picture.width
  copy.getContext('2d')!.drawImage(picture, 0, 0)
  frame.replaceChildren(copy)
}

/** Book is the album on screen: the creatures by habitat, and the tricks. What is still to do is a silhouette. */
export class Book {
  #dialog = document.getElementById('album') as HTMLDialogElement
  #album: Album
  #portraits: Portraits
  #best: Best
  #cards = new Map<string, HTMLButtonElement>()
  #trickCards = new Map<TrickCard, HTMLButtonElement>()
  #tallies: HTMLElement[] = []
  #drawing = 0
  #open: Part = 'creatures'

  constructor(album: Album, portraits: Portraits, best: Best) {
    this.#album = album
    this.#best = best
    this.#portraits = portraits
    const pages = this.#part('creatures')
    for (const { title, creatures } of PAGES) {
      const page = make('section')
      const heading = make('h3', '', title)
      const tally = make('span')
      heading.append(' ', tally)
      this.#tallies.push(tally)
      const grid = make('div', 'cards')
      for (const creature of creatures) {
        const card = newCard(creature.rarity, () => this.#tell(creature))
        this.#cards.set(creature.id, card)
        grid.append(card)
      }
      page.append(heading, grid)
      pages.append(page)
    }
    const grid = make('div', 'cards')
    for (const trick of TRICKS) {
      const card = newCard('trick', () => this.#tellTrick(trick))
      card.append(make('small'))
      this.#trickCards.set(trick, card)
      grid.append(card)
    }
    this.#part('tricks').append(grid)
    for (const part of PARTS) this.#tab(part).addEventListener('click', () => this.#turnTo(part))
    this.#dialog.querySelector('.close')!.addEventListener('click', () => this.close())
    // A click beside the book closes it.
    this.#dialog.addEventListener('click', (event) => event.target === this.#dialog && this.close())
  }

  get open() {
    return this.#dialog.open
  }

  close() {
    this.#dialog.close()
  }

  show() {
    const { found } = this.#album
    for (const [id, card] of this.#cards) {
      const { name } = CREATURES.get(id)!
      card.classList.toggle('mystery', !found.has(id))
      card.querySelector('b')!.textContent = found.has(id) ? name : '???'
    }
    PAGES.forEach(({ creatures }, i) => {
      const count = creatures.filter(({ id }) => found.has(id)).length
      this.#tallies[i].textContent = `${count}/${creatures.length}`
      this.#tallies[i].classList.toggle('full', count === creatures.length)
    })
    const done = landed(this.#best)
    for (const [trick, card] of this.#trickCards) {
      const best = done.get(trick)
      card.classList.toggle('mystery', !best)
      card.querySelector('b')!.textContent = best ? trick.name : '???'
      card.querySelector('small')!.textContent = best?.points ? `Best ${best.points.toLocaleString('en')}` : best ? 'Landed' : ''
    }
    this.#tab('creatures').querySelector('b')!.textContent = `${found.size}/${CREATURES.size}`
    this.#tab('tricks').querySelector('b')!.textContent = `${done.size}/${TRICKS.length}`
    this.#dialog.showModal()
    this.#turnTo(this.#open)
  }

  /** turn goes to the other tab. */
  turn() {
    this.#turnTo(this.#open === 'tricks' ? 'creatures' : 'tricks')
  }

  /** turnTo shows the creatures or the tricks. */
  #turnTo(open: Part) {
    this.#open = open
    for (const part of PARTS) {
      this.#part(part).hidden = part !== open
      this.#tab(part).ariaPressed = String(part === open)
    }
    if (open === 'tricks') this.#tellTrick()
    else this.#tell()
    // One picture per frame, so that the book opens at once.
    const pictures: [HTMLElement, () => HTMLCanvasElement | undefined][] = open === 'tricks'
      ? [...this.#trickCards].map(([trick, card]) => [card, () => this.#portraits.trick(trick)])
      : [...this.#cards].map(([id, card]) => [card, () => this.#portrait(CREATURES.get(id)!)])
    const waiting = pictures.filter(([card]) => !card.querySelector('canvas'))
    cancelAnimationFrame(this.#drawing)
    const draw = () => {
      const next = waiting.shift()
      if (!next || !this.open) return
      const [card, take] = next
      hang(take(), card.querySelector('.frame')!)
      this.#drawing = requestAnimationFrame(draw)
    }
    draw()
  }

  /** announce shows a small card for something just found. */
  announce(creature: Creature, worth: number) {
    const card = document.getElementById('find')!
    card.className = `glass ${creature.rarity}`
    const frame = make('i', 'frame')
    hang(this.#portrait(creature), frame)
    const words = make('div')
    words.append(make('small', '', `New: ${creature.rarity}`), make('b', '', creature.name), make('span', '', `+${worth}`))
    card.replaceChildren(frame, words)
    card.hidden = false
  }

  #portrait(creature: Creature) {
    const model = this.#album.model(creature.id)
    return model && this.#portraits.take(creature, model)
  }

  #part(part: Part) {
    return this.#dialog.querySelector<HTMLElement>(`.pages .${part}`)!
  }

  #tab(part: Part) {
    return this.#dialog.querySelector<HTMLElement>(`.tabs .${part}`)!
  }

  #tellTrick(trick?: TrickCard) {
    const best = trick && landed(this.#best).get(trick)
    const points = best?.points ? `Your best: ${best.trick}, ${best.points.toLocaleString('en')} points.` : 'Landed. The next one sets your best score.'
    this.#dialog.querySelector('.story')!.replaceChildren(...!trick
      ? [make('span', '', 'Land a trick nose first to add it. Pick one to see your best, or a hint.')]
      : [make('b', '', best ? trick.name : '???'), make('span', '', best ? points : `Hint: ${trick.hint}`)])
    for (const [other, card] of this.#trickCards) card.setAttribute('aria-pressed', String(other === trick))
  }

  #tell(creature?: Creature) {
    const known = creature && this.#album.found.has(creature.id)
    const words = this.#dialog.querySelector<HTMLElement>('.story')!
    words.replaceChildren(...!creature
      ? [make('span', '', 'Swim up close to a creature to add it. Pick one to read about it.')]
      : [make('b', '', known ? creature.name : '???'), make('em', creature.rarity, creature.rarity),
        make('span', '', known ? creature.fact : `Hint: ${creature.hint}`)])
    for (const [id, card] of this.#cards) card.setAttribute('aria-pressed', String(id === creature?.id))
  }
}

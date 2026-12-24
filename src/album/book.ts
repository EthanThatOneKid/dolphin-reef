import type { Album } from '@/album/album'
import { CREATURES, PAGES, type Creature } from '@/album/creatures'
import type { Portraits } from '@/album/portraits'

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

/** Book is the album on screen: a page for each habitat, with silhouettes for what is still out there. */
export class Book {
  #dialog = document.getElementById('album') as HTMLDialogElement
  #album: Album
  #portraits: Portraits
  #cards = new Map<string, HTMLButtonElement>()
  #tallies: HTMLElement[] = []
  #drawing = 0

  constructor(album: Album, portraits: Portraits) {
    this.#album = album
    this.#portraits = portraits
    const pages = this.#dialog.querySelector('.pages')!
    for (const { title, creatures } of PAGES) {
      const page = make('section')
      const heading = make('h3', '', title)
      const tally = make('span')
      heading.append(' ', tally)
      this.#tallies.push(tally)
      const grid = make('div', 'cards')
      for (const creature of creatures) {
        const card = make('button', `card ${creature.rarity}`)
        card.type = 'button'
        card.append(make('i', 'frame'), make('b'))
        card.addEventListener('click', () => this.#tell(creature))
        this.#cards.set(creature.id, card)
        grid.append(card)
      }
      page.append(heading, grid)
      pages.append(page)
    }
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
    this.#dialog.querySelector('.total')!.textContent = `${found.size} of ${CREATURES.size} found`
    this.#dialog.showModal()
    this.#tell()
    // One picture per frame, so that the book opens at once.
    const waiting = [...this.#cards].filter(([, card]) => !card.querySelector('canvas'))
    cancelAnimationFrame(this.#drawing)
    const draw = () => {
      const next = waiting.shift()
      if (!next || !this.open) return
      this.#frame(CREATURES.get(next[0])!, next[1].querySelector('.frame')!)
      this.#drawing = requestAnimationFrame(draw)
    }
    draw()
  }

  /** announce shows a small card for something just found. */
  announce(creature: Creature, worth: number) {
    const card = document.getElementById('find')!
    card.className = `glass ${creature.rarity}`
    const frame = make('i', 'frame')
    this.#frame(creature, frame)
    const words = make('div')
    words.append(make('small', '', `New: ${creature.rarity}`), make('b', '', creature.name), make('span', '', `+${worth}`))
    card.replaceChildren(frame, words)
    card.hidden = false
  }

  #frame(creature: Creature, frame: Element) {
    const model = this.#album.model(creature.id)
    if (!model) return
    const picture = this.#portraits.take(creature, model)
    const copy = make('canvas')
    copy.width = copy.height = picture.width
    copy.getContext('2d')!.drawImage(picture, 0, 0)
    frame.replaceChildren(copy)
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

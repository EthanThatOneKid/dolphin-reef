const CHORDS = [[220, 277.18, 329.63, 415.3], [185, 220, 277.18, 329.63], [146.83, 220, 277.18, 369.99], [164.81, 246.94, 329.63, 415.3]]
const CHIMES = [659.26, 739.99, 880, 987.77, 1108.73, 1318.51]

/** The fast run upward for a hoop. */
const HARP = [440, 554, 659, 740, 880, 1109, 1319]
/** The seconds between two steps of the beat. */
const STEP = 0.25

/** between is how far a value is from one number to another, from 0 to 1. */
const between = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)))

/** Sound makes all the audio from scratch: a slow pad, glassy chimes, splashes and dolphin calls. */
export class Sound {
  #context: AudioContext | undefined
  #out!: GainNode
  #water!: BiquadFilterNode
  #echo!: GainNode
  #noise!: AudioBuffer
  #on = true
  #chord = 0
  #nextChord = 0
  #nextChime = 0
  /** How lively the music is, from 0 to 1, and which note of the run comes next. */
  #energy = 0
  #step = 0
  #nextStep = 0

  /** start must be called from a tap. */
  start() {
    if (this.#context) return
    const context = this.#context = new AudioContext()
    this.#out = context.createGain()
    this.#out.gain.value = this.#on ? 0.5 : 0
    this.#out.connect(context.destination)
    this.#water = context.createBiquadFilter()
    this.#water.type = 'lowpass'
    this.#water.frequency.value = 1500
    this.#water.connect(this.#out)
    this.#echo = context.createGain()
    const delay = context.createDelay(1)
    delay.delayTime.value = 0.38
    const repeat = context.createGain()
    repeat.gain.value = 0.46
    this.#echo.connect(delay).connect(repeat).connect(delay)
    delay.connect(this.#water)
    this.#noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const samples = this.#noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }

  get on() {
    return this.#on
  }

  toggle() {
    this.#on = !this.#on
    if (this.#context) this.#out.gain.setTargetAtTime(this.#on ? 0.5 : 0, this.#context.currentTime, 0.08)
  }

  /** wake lets sound through once the player has touched or typed something. A gamepad doesn't count for browsers. */
  wake() {
    if (this.#context?.state === 'suspended') void this.#context.resume()
  }

  /**
   * update keeps the music going. It is muffled underwater and opens up in the air. Momentum, from 0 to 1, adds a
   * gentle dance beat.
   */
  update(under: boolean, momentum = 0) {
    const context = this.#context
    if (!context) return
    const now = context.currentTime
    this.#water.frequency.setTargetAtTime(under ? 1500 : 9000, now, 0.12)
    if (now >= this.#nextChord) {
      for (const pitch of CHORDS[this.#chord]) {
        for (const detune of [-6, 5]) this.#tone('triangle', pitch, pitch, now, 3, 8.5, 0.028, detune)
      }
      this.#chord = (this.#chord + 1) % CHORDS.length
      this.#nextChord = now + 6
    }
    if (now >= this.#nextChime) {
      this.#chime(CHIMES[Math.floor(Math.random() * CHIMES.length)], 0.045)
      this.#nextChime = now + 0.7 + Math.random() * 2.6
    }
    this.#energy += (momentum - this.#energy) * 0.02
    // Notes are set a little ahead, so that a slow frame doesn't make the rhythm stumble.
    if (this.#nextStep < now) this.#nextStep = now
    for (; this.#nextStep < now + 0.12; this.#nextStep += STEP) this.#play(this.#nextStep)
  }

  /** play is one step of the beat: a kick and a bass first, then a shaker, then chords between the kicks. */
  #play(at: number) {
    const chord = CHORDS[(this.#chord + CHORDS.length - 1) % CHORDS.length]
    const step = this.#step++
    const kick = between(this.#energy, 0.2, 0.55)
    const shaker = between(this.#energy, 0.4, 0.7)
    const stabs = between(this.#energy, 0.55, 0.9)
    if (kick && step % 2 === 0) this.#tone('sine', 130, 45, at, 0.004, 0.2, 0.3 * kick)
    if (kick && step % 8 === 3) this.#tone('triangle', chord[0] / 2, chord[0] / 2, at, 0.01, 0.35, 0.15 * kick)
    if (shaker) this.#hiss('highpass', 6000, 7000, at + (step % 2 ? 0 : STEP / 2), 0.06, 0.035 * shaker, 0.003)
    if (!stabs || step % 2 === 0) return
    for (const pitch of chord) {
      this.#tone('triangle', pitch * 2, pitch * 2, at, 0.008, 0.2, 0.035 * stabs, 0, this.#echo)
    }
  }

  pearl(streak: number) {
    this.#chime(CHIMES[streak % CHIMES.length] * 1.5, 0.13)
  }

  splash(size: number) {
    const now = this.#context?.currentTime
    if (now !== undefined) this.#hiss('bandpass', 2400, 350, now, 0.85, 0.3 * size)
  }

  /** harp is a fast run upward, for a hoop. */
  harp() {
    const now = this.#context?.currentTime
    if (now === undefined) return
    HARP.forEach((pitch, i) => this.#tone('triangle', pitch, pitch, now + i * 0.035, 0.003, 0.7, 0.1, 0, this.#echo))
  }

  /** applause is the pod whistling for a great landing. It is heard clearly under water too. */
  applause() {
    const now = this.#context?.currentTime
    if (now === undefined) return
    const whistles = [[1500, 2900], [1750, 3400], [2000, 3100], [1400, 3800]]
    whistles.forEach(([from, to], i) => {
      this.#tone('sine', from, to, now + 0.2 + i * 0.12, 0.02, 0.14, 0.16, 0, this.#echo, this.#out)
    })
  }

  /** bump is a soft knock against something solid. */
  bump(force: number) {
    const now = this.#context?.currentTime
    if (now !== undefined) this.#tone('sine', 170, 62, now, 0.004, 0.22, Math.min(0.35, force * 0.03))
  }

  /** cheer is a run of chimes, longer for better tricks. */
  cheer(notes: number) {
    for (let i = 0; i < Math.min(notes, CHIMES.length); i++) this.#chime(CHIMES[i] * 1.5, 0.12, i * 0.07)
  }

  /** gull is a gull's cry: a few falling yelps. */
  gull() {
    const now = this.#context?.currentTime
    if (now === undefined) return
    for (let i = 0; i < 3; i++) this.#tone('triangle', 1500 - i * 60, 900 - i * 40, now + i * 0.24, 0.03, 0.2, 0.05)
  }

  /** call is a dolphin's whistle. */
  call() {
    const context = this.#context
    if (!context) return
    const now = context.currentTime
    for (let i = 0; i < 3; i++) {
      this.#tone('sine', 1500 + i * 250, 3000 + Math.random() * 900, now + i * 0.13, 0.02, 0.12, 0.05, 0, this.#echo)
    }
  }

  /** sonar is a round water drop that rings on. */
  sonar() {
    const now = this.#context?.currentTime
    if (now !== undefined) this.#tone('sine', 420, 1250, now, 0.004, 0.16, 0.24, 0, this.#echo)
  }

  /**
   * echo is something new answering the ping with a little run of drops. "side" is from left (-1) to right (1), and
   * "front" from behind (-1) to ahead (1). It is muffled from behind, and fainter from further off.
   */
  echo(side: number, front: number, distance: number) {
    const context = this.#context
    if (!context) return
    const from = context.createStereoPanner()
    from.pan.value = side * 0.95
    const muffle = context.createBiquadFilter()
    muffle.type = 'lowpass'
    muffle.frequency.value = 6000 * 0.06 ** Math.max(0, -front)
    from.connect(muffle).connect(this.#water)
    const volume = 0.26 / (1 + distance * 0.02)
    for (const [i, high] of [1, 1.25, 1.5].entries()) {
      const at = context.currentTime + i * 0.1
      this.#tone('sine', 520 * high, 1150 * high, at, 0.004, 0.13, volume, 0, undefined, from)
    }
  }

  #chime(pitch: number, volume: number, wait = 0) {
    if (!this.#context) return
    const now = this.#context.currentTime + wait
    this.#tone('sine', pitch, pitch, now, 0.005, 1.5, volume, 0, this.#echo)
    this.#tone('sine', pitch * 2.76, pitch * 2.76, now, 0.005, 0.4, volume * 0.3, 0, this.#echo)
  }

  /** hiss is filtered noise: water, or a shaker. It fades in over "attack" seconds, or starts at once. */
  #hiss(kind: BiquadFilterType, from: number, to: number, at: number, length: number, volume: number, attack = 0) {
    const context = this.#context!
    const source = context.createBufferSource()
    source.buffer = this.#noise
    const filter = context.createBiquadFilter()
    filter.type = kind
    filter.Q.value = 0.6
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + length)
    const gain = context.createGain()
    gain.gain.setValueAtTime(attack ? 0.0001 : volume, at)
    if (attack) gain.gain.linearRampToValueAtTime(volume, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    source.connect(filter).connect(gain).connect(this.#out)
    source.start(at)
    source.stop(at + length)
  }

  #tone(
    type: OscillatorType, from: number, to: number, at: number, attack: number, length: number, volume: number, detune = 0,
    echo?: AudioNode, out: AudioNode = this.#water,
  ) {
    const context = this.#context!
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.detune.value = detune
    oscillator.frequency.setValueAtTime(from, at)
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(volume, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    oscillator.connect(gain).connect(out)
    if (echo) gain.connect(echo)
    oscillator.start(at)
    oscillator.stop(at + length)
  }
}

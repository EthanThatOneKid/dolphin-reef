const CHORDS = [[220, 277.18, 329.63, 415.3], [185, 220, 277.18, 329.63], [146.83, 220, 277.18, 369.99], [164.81, 246.94, 329.63, 415.3]]
const CHIMES = [659.26, 739.99, 880, 987.77, 1108.73, 1318.51]

/** The order in which the notes of a chord are played, and the seconds between them. */
const RUN = [0, 2, 1, 3, 2, 1, 3, 2]
const STEP = 0.25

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
   * update keeps the music going. It is muffled underwater and opens up in the air. Momentum, from 0 to 1, adds a run
   * of notes, and then a bass.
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

  /** play is one step of the lively part of the music. */
  #play(at: number) {
    const chord = CHORDS[(this.#chord + CHORDS.length - 1) % CHORDS.length]
    const step = this.#step++
    const run = Math.min(1, Math.max(0, (this.#energy - 0.15) / 0.5))
    if (run) {
      const pitch = chord[RUN[step % RUN.length]] * (step % 16 < 8 ? 2 : 4)
      this.#tone('triangle', pitch, pitch, at, 0.006, 0.42, 0.05 * run, 0, this.#echo)
    }
    const bass = Math.min(1, Math.max(0, (this.#energy - 0.45) / 0.35))
    if (bass && step % 4 === 0) this.#tone('sine', chord[0] / 2, chord[0] / 2, at, 0.01, 0.5, 0.16 * bass)
  }

  pearl(streak: number) {
    this.#chime(CHIMES[streak % CHIMES.length] * 1.5, 0.13)
  }

  splash(size: number) {
    const context = this.#context
    if (!context) return
    const now = context.currentTime
    const source = context.createBufferSource()
    source.buffer = this.#noise
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.6
    filter.frequency.setValueAtTime(2400, now)
    filter.frequency.exponentialRampToValueAtTime(350, now + 0.7)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.3 * size, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85)
    source.connect(filter).connect(gain).connect(this.#out)
    source.start(now)
    source.stop(now + 0.9)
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

  /** sonar is one clear ping that rings on. */
  sonar() {
    const now = this.#context?.currentTime
    if (now === undefined) return
    this.#tone('sine', 1250, 1130, now, 0.004, 0.9, 0.16, 0, this.#echo)
    this.#tone('sine', 2500, 2260, now, 0.004, 0.3, 0.04, 0, this.#echo)
  }

  /** echo is something new answering the ping, from the left (-1) or the right (1), and fainter from further off. */
  echo(side: number, distance: number) {
    if (!this.#context) return
    const from = this.#context.createStereoPanner()
    from.pan.value = Math.max(-1, Math.min(1, side)) * 0.9
    from.connect(this.#water)
    const volume = 0.16 / (1 + distance * 0.02)
    this.#chime(1760, volume, 0, from)
    this.#chime(2217, volume * 0.85, 0.09, from)
  }

  #chime(pitch: number, volume: number, wait = 0, out: AudioNode = this.#water) {
    if (!this.#context) return
    const now = this.#context.currentTime + wait
    this.#tone('sine', pitch, pitch, now, 0.005, 1.5, volume, 0, this.#echo, out)
    this.#tone('sine', pitch * 2.76, pitch * 2.76, now, 0.005, 0.4, volume * 0.3, 0, this.#echo, out)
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

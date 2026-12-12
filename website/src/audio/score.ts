/**
 * The soundtrack: an original ambient score, synthesised while it plays.  It uses no recording, sample or
 * existing melody, has no loop point, and needs nothing from the network beyond this file.
 */
const BEAT = 0.75, BAR = 12 * BEAT // one chord lasts nine seconds
const LATEST = 2.5                 // a chord this close is left where it is when a chapter begins

/** Open voicings in one key, so that any chapter can follow any other.  MIDI note numbers, lowest first. */
const CHORDS = {
  D: [38, 45, 54, 61, 64], Bm: [35, 42, 50, 57, 64], G: [31, 43, 50, 59, 66], Em: [40, 47, 55, 62, 66],
  A: [33, 45, 52, 59, 62], Fs: [42, 49, 52, 57, 64],
} as const
type ChordName = keyof typeof CHORDS

export interface Mood {
  chords: ChordName[]
  /** low-pass corner of the pads, Hz */
  bright: number
  /** chance of a bell on each half beat */
  bells: number
  /** level of the wind-like noise */
  air: number
  /** level of the lowest voice */
  sub: number
}
export const MOODS: Record<string, Mood> = {
  hero: {chords: ['D', 'G', 'Bm', 'G'], bright: 1350, bells: 0.05, air: 0.5, sub: 0.8},
  inside: {chords: ['Bm', 'G', 'Em', 'Fs'], bright: 950, bells: 0.1, air: 0.8, sub: 1},
  execution: {chords: ['Em', 'G', 'D', 'A'], bright: 1950, bells: 0.36, air: 0.3, sub: 0.7},
  mathematics: {chords: ['G', 'D', 'Fs', 'Bm'], bright: 1500, bells: 0.18, air: 0.25, sub: 0.5},
  analyzer: {chords: ['Em', 'Bm', 'G', 'A'], bright: 1800, bells: 0.28, air: 0.3, sub: 0.6},
  adaptability: {chords: ['D', 'A', 'Em', 'G'], bright: 2250, bells: 0.34, air: 0.35, sub: 0.7},
  replay: {chords: ['Fs', 'G', 'Fs', 'Em'], bright: 1200, bells: 0.14, air: 0.45, sub: 0.6},
  verification: {chords: ['Bm', 'D', 'G', 'D'], bright: 1250, bells: 0.08, air: 0.25, sub: 0.8},
  physical: {chords: ['G', 'A', 'Bm', 'D'], bright: 2550, bells: 0.16, air: 0.9, sub: 1},
  benchmarks: {chords: ['Em', 'G', 'Em', 'A'], bright: 1500, bells: 0.2, air: 0.3, sub: 0.5},
  research: {chords: ['D', 'G', 'Em', 'D'], bright: 1650, bells: 0.07, air: 0.5, sub: 0.8},
}

/** When a chapter begins: the time its first chord should start, or null to keep the one already coming. */
export function cut(now: number, start: number, next: number) {
  return now - start > 5 && next - now > LATEST ? now + 0.12 : null
}
/** How strongly a chord that started x seconds ago still moves the light: up in half a second, gone in six. */
export const bloomOf = (x: number) => x <= 0 ? 0 : 1.75 * (1 - Math.exp(-x / 0.45)) * Math.exp(-x / 1.8)

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

export class Score {
  private mood: Mood
  private step = 0
  private next: number
  private beat: number
  private start = -1e9
  private arriving = true
  private chord: readonly number[] = CHORDS.D
  private buses: GainNode[] = []
  private marks: {at: number; strength: number}[] = []
  private seed = 7
  private pads: BiquadFilterNode
  private low: GainNode
  private air: GainNode
  private wind: BiquadFilterNode
  private room: ConvolverNode
  private organ: PeriodicWave

  constructor(private ctx: BaseAudioContext, to: AudioNode, chapter = 'hero') {
    const out = ctx.createGain(); out.gain.value = 2.4 // peaks then stay below 0.8 at full volume
    out.connect(to)
    const m = this.mood = MOODS[chapter] ?? MOODS.hero, t = ctx.currentTime
    this.next = this.beat = t + 0.15
    this.organ = ctx.createPeriodicWave(new Float32Array(8), new Float32Array([0, 1, 0.62, 0.34, 0.26, 0.1, 0.12, 0.05]))

    this.room = ctx.createConvolver()
    this.room.buffer = this.impulse(3.6)
    const wet = ctx.createGain(); wet.gain.value = 0.85
    this.room.connect(wet).connect(out)

    this.pads = ctx.createBiquadFilter(); this.pads.type = 'lowpass'; this.pads.Q.value = 0.3; this.pads.frequency.value = m.bright
    const dry = ctx.createGain(); dry.gain.value = 0.55
    this.pads.connect(dry).connect(out); this.pads.connect(this.room)

    this.low = ctx.createGain(); this.low.gain.value = m.sub
    this.low.connect(out)

    const noise = ctx.createBufferSource(); noise.buffer = this.noise(7); noise.loop = true
    this.wind = ctx.createBiquadFilter(); this.wind.type = 'bandpass'; this.wind.Q.value = 0.8; this.wind.frequency.value = 500
    this.air = ctx.createGain(); this.air.gain.value = 0.016 * m.air
    const drift = ctx.createOscillator(), depth = ctx.createGain()
    drift.frequency.value = 0.047; depth.gain.value = 210
    drift.connect(depth).connect(this.wind.frequency)
    noise.connect(this.wind).connect(this.air).connect(this.room)
    noise.start(); drift.start()
  }

  private random() { // mulberry32
    let z = this.seed = (this.seed + 0x6d2b79f5) | 0
    z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
  /** White noise: its samples are independent, so repeating it has no audible seam. */
  private noise(seconds: number) {
    const r = this.ctx.sampleRate, b = this.ctx.createBuffer(1, r * seconds, r), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = this.random() * 2 - 1
    return b
  }
  /** A large, dark hall: decaying noise that loses its high frequencies first. */
  private impulse(seconds: number) {
    const r = this.ctx.sampleRate, n = r * seconds, b = this.ctx.createBuffer(2, n, r)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let y = 0
      for (let i = 0; i < n; i++) {
        const t = i / r, k = 0.5 * Math.exp(-t * 0.9) + 0.04
        y += ((this.random() * 2 - 1) - y) * k
        d[i] = y * Math.exp(-t * 1.25) * Math.min(1, t / 0.03) * Math.min(1, (seconds - t) / 0.5)
      }
    }
    return b
  }

  private pad(at: number) {
    const {ctx} = this, bus = ctx.createGain(), low = ctx.createGain(), stop = at + BAR + 8
    for (const g of [bus, low]) {
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 3.2); g.gain.setTargetAtTime(0, at + BAR, 1.5)
    }
    bus.connect(this.pads); low.connect(this.low)
    this.chord.forEach((note, i) => {
      const pan = ctx.createStereoPanner(); pan.pan.value = (i % 2 ? 1 : -1) * i * 0.13
      const g = ctx.createGain(); g.gain.value = [0.028, 0.044, 0.062, 0.064, 0.058][i]
      g.connect(pan).connect(bus)
      // the second voice is quieter, so that the two beat against each other without ever cancelling
      for (const [cents, level] of [[-3, 1], [4, 0.45]]) {
        const o = ctx.createOscillator(), v = ctx.createGain()
        o.setPeriodicWave(this.organ); o.frequency.value = hz(note) * 2 ** (cents / 1200); v.gain.value = level
        o.connect(v).connect(g); o.start(at); o.stop(stop)
      }
    })
    const root = ctx.createOscillator(), rg = ctx.createGain()
    const n = this.chord[0]; root.frequency.value = hz(n < 36 ? n : n - 12); rg.gain.value = 0.055
    root.connect(rg).connect(low); root.start(at); root.stop(stop)
    root.onended = () => { bus.disconnect(); low.disconnect() }
    this.buses = [bus, low]
  }

  private bell(at: number) {
    const {ctx} = this, up = this.chord[1 + Math.floor(this.random() * 4)] + (this.random() < 0.35 ? 24 : 12)
    const g = ctx.createGain(), pan = ctx.createStereoPanner(), level = 0.03 + 0.025 * this.random()
    pan.pan.value = this.random() * 1.4 - 0.7
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.018); g.gain.setTargetAtTime(0, at + 0.02, 0.6)
    g.connect(pan); pan.connect(this.room)
    const o = ctx.createOscillator(), p = ctx.createOscillator(), pg = ctx.createGain()
    o.frequency.value = hz(up); p.frequency.value = hz(up) * 2.003; pg.gain.value = 0.22
    o.connect(g); p.connect(pg).connect(g)
    for (const x of [o, p]) { x.start(at); x.stop(at + 4) }
    o.onended = () => pan.disconnect()
  }

  /** Schedule everything that starts before this time. */
  fill(until: number) {
    // after a long stall, continue from now instead of catching up
    const now = this.ctx.currentTime
    if (this.next < now - 1) this.next = now + 0.05
    if (this.beat < now - 1) this.beat = now + 0.05
    while (Math.min(this.next, this.beat) < until) {
      if (this.next <= this.beat) {
        this.chord = CHORDS[this.mood.chords[this.step++ % this.mood.chords.length]]
        this.pad(this.next)
        this.marks = [...this.marks.slice(-2), {at: this.next, strength: this.arriving ? 1 : 0.4}]
        this.arriving = false
        this.start = this.next; this.next += BAR
      } else {
        if (this.random() < this.mood.bells) this.bell(this.beat)
        this.beat += BEAT / 2
      }
    }
  }

  /** A chapter came into view: change the colour of the sound and, if it fits, begin its first chord now. */
  arrive(chapter: string) {
    const m = MOODS[chapter]
    if (!m || m === this.mood) return
    const now = this.ctx.currentTime
    this.mood = m; this.step = 0; this.arriving = true
    this.pads.frequency.setTargetAtTime(m.bright, now, 1.2)
    this.low.gain.setTargetAtTime(m.sub, now, 1.5)
    const a = this.air.gain
    a.cancelScheduledValues(now)
    a.setTargetAtTime(0.016 * m.air + 0.02, now, 0.5); a.setTargetAtTime(0.016 * m.air, now + 1.4, 1.6)
    const at = cut(now, this.start, this.next)
    if (at === null) return
    for (const b of this.buses) { b.gain.cancelScheduledValues(at); b.gain.setTargetAtTime(0, at, 1.1) }
    this.next = at
    this.fill(at + 0.01)
  }

  /** 0…1: how much the light should swell with the music at this moment. */
  swell() {
    const now = this.ctx.currentTime - ((this.ctx as AudioContext).outputLatency || 0)
    return Math.min(1, Math.max(0, ...this.marks.map(m => m.strength * bloomOf(now - m.at))))
  }
}

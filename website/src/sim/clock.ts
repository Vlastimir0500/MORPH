import {useRef, useSyncExternalStore} from 'react'
import {programs, type Program} from '../data'
import {runTrace, type Trace} from './trace'

export const CLOCK_HZ = 50_000_000

/** Readable default rates: roughly one protocol symbol every 1–2 s. */
const DEFAULT_SPEED: Record<string, number> = {
  ws2812b_2led: 36, dmx512_5ch: 140, onewire_read_rom: 900, manchester_exact_1mbps: 22,
  manchester_compact_1mbps: 22, uart_tx_a5: 280, spi_mode0_a5: 24, replay: 4, 'edge-demo': 3,
}
/** Width of the waveform window in cycles, chosen so that a few symbols are visible. */
const WINDOW: Record<string, number> = {
  ws2812b_2led: 190, dmx512_5ch: 2200, onewire_read_rom: 9000, manchester_exact_1mbps: 230,
  manchester_compact_1mbps: 230, uart_tx_a5: 3600, spi_mode0_a5: 190, replay: 34, 'edge-demo': 24,
}
const key = (id: string) => id.replace(/~.*$/, '')
export const windowOf = (p: Program) => WINDOW[key(p.id)] ?? 400

const QUIET_SECONDS = 1.6 // runs without any pin change that would take longer than this are compressed
const RAMP = 7            // compressed speed grows with the distance to the nearest pin change: rate = RAMP · distance

interface Prepared {
  trace: Trace
  /** cycles to the next, and since the last, change of any pin value, enable or input */
  until: Int32Array; since: Int32Array
}
const traces = new Map<string, Prepared>()
export function traceOf(p: Program): Prepared {
  let t = traces.get(p.id)
  if (!t) {
    const trace = runTrace(p.words, p.inputs, p.cycles, 40)
    const n = trace.length, until = new Int32Array(n), since = new Int32Array(n)
    const end = trace.haltIndex >= 0 ? trace.haltIndex : n - 1
    const changed = (i: number) => i === end || trace.out[i] !== trace.out[i - 1] || trace.oe[i] !== trace.oe[i - 1] || trace.input[i] !== trace.input[i - 1]
    for (let i = 1; i < n; i++) since[i] = changed(i) ? 0 : since[i - 1] + 1
    for (let i = n - 2; i >= 0; i--) until[i] = changed(i + 1) ? 1 : until[i + 1] + 1
    t = {trace, until, since}
    traces.set(p.id, t)
  }
  return t
}

type FrameListener = (s: Sim, dt: number) => void

/** The one simulation every view on the page reads: program, trace and position. */
export class Sim {
  program: Program = programs[0]
  private prep: Prepared = traceOf(this.program)
  /** position in the trace (index; model cycle = index + 1) */
  t = 0
  playing = true
  speed = DEFAULT_SPEED[this.program.id] ?? 50
  compress = true
  /** cycles per wall-clock second in the last frame, including compression */
  rate = this.speed
  private holdMs = 0
  private frame = new Set<FrameListener>()
  private react = new Set<() => void>()
  private lastIndex = -1
  private raf = 0
  private last = 0
  private aside: {program: Program; t: number; speed: number; cued: string} | null = null

  get trace() { return this.prep.trace }
  get index() { return Math.max(0, Math.min(this.trace.length - 1, Math.floor(this.t) || 0)) }
  get cycle() { return this.index + 1 }
  get end() { return this.trace.haltIndex >= 0 ? this.trace.haltIndex : this.trace.length - 1 }
  get warping() { return this.rate > this.speed * 1.5 }
  get slowdown() { return CLOCK_HZ / this.rate }

  start() {
    if (this.raf) return
    this.last = performance.now()
    const loop = (now: number) => {
      // the first rAF timestamp can precede the performance.now() taken in start()
      const dt = Math.max(0, Math.min(0.25, (now - this.last) / 1000))
      this.last = now
      if (!document.hidden) this.advance(dt)
      for (const f of this.frame) f(this, dt)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  advance(dt: number) {
    if (!this.playing) { this.rate = this.speed; return }
    const end = this.end
    if (this.t >= end) {
      this.rate = this.speed
      this.holdMs += dt * 1000
      if (this.holdMs > 2600) { this.t = 0; this.holdMs = 0 }
      this.notify()
      return
    }
    const i = this.index
    const until = this.prep.until[i], since = this.prep.since[i]
    let rate = this.speed
    if (this.compress && until + since > this.speed * QUIET_SECONDS) rate = Math.max(rate, RAMP * Math.min(until, since + 1))
    this.rate = rate
    let step = dt * rate
    // a compressed run never jumps over the pin change that ends it
    if (rate > this.speed) step = Math.min(step, Math.max(dt * this.speed, until * 0.6))
    this.t = Math.min(end, this.t + step)
    this.notify()
  }

  private notify() {
    const idx = this.index
    if (idx !== this.lastIndex) { this.lastIndex = idx; this.bump() }
  }
  private bump() { for (const f of this.react) f() }

  onFrame(f: FrameListener) { this.frame.add(f); return () => { this.frame.delete(f) } }
  subscribe = (f: () => void) => { this.react.add(f); return () => { this.react.delete(f) } }

  /** A visitor's choice of program. */
  setProgram(id: string) {
    const p = programs.find(q => q.id === id)
    if (!p) return
    this.aside = null
    if (p.id !== this.program.id) this.load(p)
  }
  /** Load any program object, e.g. an image re-instantiated with visitor-chosen WAIT parameters. */
  loadProgram(p: Program) { this.aside = null; this.load(p) }
  private load(p: Program) {
    if (p.kind === 'custom') traces.delete(p.id)
    this.program = p
    this.prep = traceOf(p)
    this.t = 0; this.holdMs = 0; this.lastIndex = -1
    this.speed = this.rate = DEFAULT_SPEED[key(p.id)] ?? 50
    this.bump()
  }
  /** A chapter borrows the simulation for its own program; null gives it back where it was. */
  cue(id: string | null) {
    if (id) {
      if (this.aside || this.program.id === id) return
      const keep = {program: this.program, t: this.t, speed: this.speed, cued: id}
      const p = programs.find(q => q.id === id)
      if (!p) return
      this.load(p)
      this.aside = keep
    } else if (this.aside) {
      const {program, t, speed, cued} = this.aside
      this.aside = null
      if (this.program.id !== cued) return
      this.program = program
      this.prep = traceOf(program)
      this.t = t; this.speed = this.rate = speed; this.holdMs = 0; this.lastIndex = -1
      this.bump()
    }
  }

  toggle() { this.playing = !this.playing; if (this.playing && this.t >= this.end) this.t = 0; this.bump() }
  play(v = true) { this.playing = v; this.bump() }
  step(n = 1) {
    this.playing = false
    this.t = Math.max(0, Math.min(this.trace.length - 1, Math.floor(this.t) + n))
    this.bump()
  }
  /** jump to the next or previous execution step (state = EXEC) */
  stepInstruction(dir: 1 | -1) {
    this.playing = false
    const ex = this.trace.execCycles
    const i = this.index
    let target = i
    if (dir > 0) { for (const c of ex) if (c - 1 > i) { target = c - 1; break } }
    else { for (let k = ex.length - 1; k >= 0; k--) if (ex[k] - 1 < i) { target = ex[k] - 1; break } }
    this.t = target
    this.bump()
  }
  reset() { this.t = 0; this.holdMs = 0; this.bump() }
  seek(index: number) { this.t = Math.max(0, Math.min(this.trace.length - 1, index)); this.holdMs = 0; this.bump() }
  setSpeed(v: number) { this.speed = this.rate = Math.max(0.5, Math.min(200_000, v)); this.bump() }
  setCompress(v: boolean) { this.compress = v; this.bump() }
}

export const sim = new Sim()

function same(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const ka = Object.keys(a), kb = Object.keys(b)
  return ka.length === kb.length && ka.every(k => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** Select from the simulation; the component re-renders only when the selection changes (shallow comparison). */
export function useSim<T>(select: (s: Sim) => T): T {
  const held = useRef<{v: T} | null>(null)
  const get = () => {
    const v = select(sim)
    if (held.current && same(held.current.v, v)) return held.current.v
    held.current = {v}
    return v
  }
  return useSyncExternalStore(sim.subscribe, get, get)
}

export function formatSlowdown(x: number) {
  if (x >= 1e6) return `${(x / 1e6).toFixed(x >= 1e7 ? 0 : 1)} million`
  if (x >= 1e3) return `${Math.round(x / 1e3).toLocaleString('en')} thousand`
  return Math.round(x).toLocaleString('en')
}

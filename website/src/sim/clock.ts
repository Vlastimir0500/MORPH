import {useSyncExternalStore} from 'react'
import {programs, type Program} from '../data'
import {runTrace, type Trace} from './trace'

export const CLOCK_HZ = 50_000_000

/** Readable default rates: roughly one protocol symbol every 1–2 s. */
const DEFAULT_SPEED: Record<string, number> = {
  ws2812b_2led: 36, dmx512_5ch: 140, onewire_read_rom: 900, manchester_exact_1mbps: 22,
  manchester_compact_1mbps: 22, uart_tx_a5: 280, spi_mode0_a5: 24, replay: 4,
}
const WARP = 48 // speed factor inside long WAIT / EDGE_WAIT runs, when enabled
const WARP_MARGIN = 14 // cycles before a state change at which normal speed resumes

const traces = new Map<string, {trace: Trace; calm: Int32Array}>()
export function traceOf(p: Program) {
  let t = traces.get(p.id)
  if (!t) {
    const trace = runTrace(p.words, p.inputs, p.cycles, 40)
    // cycles until the FSM state next changes: lets the clock compress idle runs without skipping events
    const calm = new Int32Array(trace.length)
    for (let i = trace.length - 2; i >= 0; i--) calm[i] = trace.phase[i + 1] === trace.phase[i] ? calm[i + 1] + 1 : 1
    t = {trace, calm}
    traces.set(p.id, t)
  }
  return t
}

type FrameListener = (s: Sim, dt: number) => void

export class Sim {
  program: Program = programs[0]
  trace: Trace = traceOf(this.program).trace
  private calm: Int32Array = traceOf(this.program).calm
  /** position in the trace (index; model cycle = index + 1) */
  t = 0
  playing = true
  speed = DEFAULT_SPEED[this.program.id] ?? 50
  compress = true
  warping = false
  holdMs = 0
  version = 0
  private frame = new Set<FrameListener>()
  private react = new Set<() => void>()
  private lastIndex = -1
  private raf = 0
  private last = 0

  get index() { return Math.max(0, Math.min(this.trace.length - 1, Math.floor(this.t) || 0)) }
  get cycle() { return this.index + 1 }
  /** effective cycles per wall-clock second, including idle compression */
  get rate() { return this.speed * (this.warping ? WARP : 1) }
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

  private advance(dt: number) {
    if (!this.playing) return
    const end = this.trace.haltIndex >= 0 ? this.trace.haltIndex : this.trace.length - 1
    if (this.t >= end) {
      this.warping = false
      this.holdMs += dt * 1000
      if (this.holdMs > 2600) { this.t = 0; this.holdMs = 0 }
      this.notify()
      return
    }
    let budget = dt * this.speed
    const i = this.index
    const calm = this.calm[i]
    const phase = this.trace.phase[i]
    this.warping = this.compress && (phase === 2 || phase === 3) && calm > WARP_MARGIN * 2
    if (this.warping) budget = Math.min(budget * WARP, calm - WARP_MARGIN)
    this.t = Math.min(end, this.t + budget)
    this.notify()
  }

  notify() {
    const idx = this.index
    if (idx !== this.lastIndex) { this.lastIndex = idx; this.bump() }
  }
  bump() { this.version++; for (const f of this.react) f() }

  onFrame(f: FrameListener) { this.frame.add(f); return () => { this.frame.delete(f) } }
  subscribe = (f: () => void) => { this.react.add(f); return () => { this.react.delete(f) } }
  getVersion = () => this.version

  setProgram(id: string) {
    const p = programs.find(q => q.id === id)
    if (!p || p.id === this.program.id) return
    this.loadProgram(p)
  }
  /** Load any program object, e.g. an image re-instantiated with visitor-chosen WAIT parameters. */
  loadProgram(p: Program) {
    if (p.kind === 'custom') traces.delete(p.id)
    this.program = p
    const {trace, calm} = traceOf(p)
    this.trace = trace; this.calm = calm
    this.t = 0; this.holdMs = 0
    this.speed = DEFAULT_SPEED[p.id] ?? DEFAULT_SPEED[p.id.replace(/~.*$/, '')] ?? 50
    this.bump()
  }
  toggle() { this.playing = !this.playing; this.bump() }
  play(v = true) { this.playing = v; this.bump() }
  step(n = 1) {
    this.playing = false
    this.t = Math.max(0, Math.min(this.trace.length - 1, Math.floor(this.t) + n))
    this.warping = false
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
    this.t = target; this.warping = false
    this.bump()
  }
  reset() { this.t = 0; this.holdMs = 0; this.bump() }
  seek(index: number) { this.t = Math.max(0, Math.min(this.trace.length - 1, index)); this.bump() }
  setSpeed(v: number) { this.speed = Math.max(0.5, Math.min(200_000, v)); this.bump() }
  setCompress(v: boolean) { this.compress = v; this.bump() }
}

export const sim = new Sim()

/** Re-render on every simulated cycle (throttled to animation frames). */
export function useSim<T>(select: (s: Sim) => T): T {
  useSyncExternalStore(sim.subscribe, sim.getVersion, sim.getVersion)
  return select(sim)
}

export function formatSlowdown(x: number) {
  if (x >= 1e6) return `${(x / 1e6).toFixed(x >= 1e7 ? 0 : 1)} million`
  if (x >= 1e3) return `${Math.round(x / 1e3).toLocaleString('en')} thousand`
  return Math.round(x).toLocaleString('en')
}

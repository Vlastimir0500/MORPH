import {decode, reset, rleAt, tick, type Registers} from './engine'

/**
 * A complete execution, one entry per model cycle.  Index 0 is model cycle 1,
 * the reset cycle; index j is the state after clock edge j (model cycle j + 1),
 * the numbering of sim/morph_isa_model_v2.py, in which the first execution
 * step is at cycle 2 (L1).
 */
export interface Trace {
  length: number
  phase: Uint8Array; pc: Uint8Array; ir: Uint16Array; out: Uint8Array; oe: Uint8Array
  wait: Uint8Array; shift: Uint8Array; sample: Uint8Array; fault: Uint8Array; input: Uint8Array
  loopRemaining: Uint8Array; loopActive: Uint8Array; loopPC: Uint8Array; loopTarget: Uint8Array
  /** cycles at which state = EXEC (the X_i of T1), and per cycle the number of completed steps */
  execCycles: Int32Array; stepsDone: Int32Array
  /** output changes: [index, oe, out] */
  events: number[][]
  haltIndex: number
}

export function runTrace(words: number[], inputs: number[][], maxCycles: number, tail = 40): Trace {
  const cap = maxCycles + 1
  const t: Trace = {
    length: 0, phase: new Uint8Array(cap), pc: new Uint8Array(cap), ir: new Uint16Array(cap),
    out: new Uint8Array(cap), oe: new Uint8Array(cap), wait: new Uint8Array(cap), shift: new Uint8Array(cap),
    sample: new Uint8Array(cap), fault: new Uint8Array(cap), input: new Uint8Array(cap),
    loopRemaining: new Uint8Array(cap), loopActive: new Uint8Array(cap), loopPC: new Uint8Array(cap),
    loopTarget: new Uint8Array(cap), execCycles: new Int32Array(0), stepsDone: new Int32Array(cap),
    events: [], haltIndex: -1,
  }
  let s: Registers = reset()
  const exec: number[] = []
  const hint = {k: 0}
  let prevOe = 0, prevOut = 0, n = 1
  for (let i = 1; i < cap; i++) {
    const pin = rleAt(inputs, i - 1, hint)
    s = tick(s, words, pin)
    t.phase[i] = s.phase; t.pc[i] = s.pc; t.ir[i] = s.ir; t.out[i] = s.out; t.oe[i] = s.oe
    t.wait[i] = s.wait; t.shift[i] = s.shift; t.sample[i] = s.sample; t.fault[i] = +s.fault
    t.input[i] = pin; t.loopRemaining[i] = s.remaining
    t.loopActive[i] = +s.loop; t.loopPC[i] = s.loopPC; t.loopTarget[i] = s.target
    if (s.phase === 1) exec.push(i + 1)
    t.stepsDone[i] = exec.length
    if (s.oe !== prevOe || s.out !== prevOut) { t.events.push([i, s.oe, s.out]); prevOe = s.oe; prevOut = s.out }
    n = i + 1
    if (s.phase === 4 && t.haltIndex < 0) t.haltIndex = i
    if (t.haltIndex >= 0 && i - t.haltIndex >= tail) break
  }
  t.length = n
  t.execCycles = Int32Array.from(exec)
  return t
}

/** Cycle cost of each executed instruction, from consecutive EXEC cycles (T1). */
export function stepCosts(t: Trace, upto: number): {cycle: number; word: number; cost: number}[] {
  const out = []
  for (let k = 0; k + 1 < t.execCycles.length && t.execCycles[k + 1] - 1 <= upto; k++) {
    const i = t.execCycles[k] - 1
    out.push({cycle: t.execCycles[k], word: t.ir[i], cost: t.execCycles[k + 1] - t.execCycles[k]})
  }
  return out
}

/** Level of one pin at each index: 1, 0 or -1 when released (high impedance). */
export function pinLevel(t: Trace, i: number, pin: number): number {
  if (!((t.oe[i] >> pin) & 1)) return -1
  return (t.out[i] >> pin) & 1
}

export function costOf(word: number): string {
  const d = decode(word)
  if (d.op === 3) return `${d.low + 2}`
  if (d.op === 4) return 'k + 2'
  if (d.op === 0) return '—'
  return '2'
}

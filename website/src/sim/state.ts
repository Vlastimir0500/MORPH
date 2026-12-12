import {replay} from '../data'
import type {Sim} from './clock'
import type {Trace} from './trace'

/** Capture records as stored by morph_x_trace_capture.sv: {ticks[15:0], changes[7:0], pin_sync[7:0]}. */
export const captureRecords = replay.capture.slots.map(([levels, changed, lo, hi]) =>
  ({ticks: (hi << 8) | lo, changed, levels, word: ((hi << 24) | (lo << 16) | (changed << 8) | levels) >>> 0}))

/** Index at which the replayed waveform shows its first edge; the capture is aligned to it. */
export const replayOrigin = (t: Trace) => t.events.find(([, oe, out]) => oe & 1 && out & 1)?.[0] ?? 0
export const recordIndex = (t: Trace, k: number) => replayOrigin(t) + captureRecords[k].ticks - captureRecords[0].ticks

/** Capture-buffer words shown at trace index i: filled while the replay program runs, aligned at the first edge. */
export function captureWords(s: Sim): number[] {
  if (s.program.id !== 'replay') return []
  return captureRecords.filter((_, k) => s.index >= recordIndex(s.trace, k)).map(r => r.word)
}

/** Every architectural register outside the program memory, with the value it holds now. */
export function registerValues(s: Sim): [key: string, value: number, width: number][] {
  const t = s.trace, i = s.index
  return [
    ['ir', t.ir[i], 16], ['pc', t.pc[i], 6], ['state', 1 << t.phase[i], 5], ['wait_count', t.wait[i], 8],
    ['loop_remaining', t.loopRemaining[i], 6], ['loop_active', t.loopActive[i], 1], ['loop_pc', t.loopPC[i], 6], ['loop_target', t.loopTarget[i], 6],
    ['shift_reg', t.shift[i], 8], ['sample_reg', t.sample[i], 1],
    ['pin_out', t.out[i], 8], ['pin_oe', t.oe[i], 8],
    ['pin_sync_1', t.input[i], 8], ['pin_sync_2', t.input[Math.max(0, i - 1)], 8], ['pin_prev', t.input[Math.max(0, i - 2)], 8],
  ]
}

/** Index of the execution step in progress, or −1 before the first. */
export const currentStep = (t: Trace, i: number) => t.stepsDone[i] - 1
/** Trace index at which step m executes (X_m − 1). */
export const stepIndex = (t: Trace, m: number) => t.execCycles[m] - 1
/** X_{m+1} − X_m, or null for the last step. */
export const stepCost = (t: Trace, m: number) => m + 1 < t.execCycles.length ? t.execCycles[m + 1] - t.execCycles[m] : null
/** Elapsed fraction of the step in progress, 0–1. */
export function stepProgress(s: Sim): number {
  const t = s.trace, m = currentStep(t, s.index)
  if (m < 0) return 0
  const c = stepCost(t, m)
  return c === null ? 1 : Math.max(0, Math.min(1, (s.t - stepIndex(t, m)) / c))
}

export interface Gap {constraint: number; from: number; to: number}
/** Measured gaps of the loaded program as trace indices.  Step pairs come from the certificate checker. */
const gapCache = new WeakMap<Trace, Gap[]>()
export function gapsOf(s: Sim): Gap[] {
  const t = s.trace
  let g = gapCache.get(t)
  if (!g) {
    const n = t.execCycles.length
    g = (s.program.measure?.gaps ?? []).filter(([, a, b]) => a < n && b < n)
      .map(([c, a, b]) => ({constraint: c, from: t.execCycles[a], to: t.execCycles[b]}))
    gapCache.set(t, g)
  }
  return g
}

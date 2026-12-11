/**
 * Cycle-level TypeScript model of the protected engine rtl/morph_engine_v2.sv
 * (sha256 ebaad3f7…0895de98), adapted from the repository's Python reference
 * model sim/morph_isa_model_v2.py.  It is not trusted on its own: engine.test.ts
 * compares every architectural field, in every cycle, against fingerprints of
 * the Python model for the shipped images and 160 random programs.
 */
export const ISA = [
  {name: 'HALT', mask: 0x0fff, fields: '[11:0] = 0', cost: '—', meaning: 'Stop. Pin values and enables are kept.'},
  {name: 'DRIVE', mask: 0x00fe, fields: 'pin[11:8] · 0[7:1] · v[0]', cost: '2', meaning: 'Drive pin to v and enable its output.'},
  {name: 'SAMPLE', mask: 0x00ff, fields: 'pin[11:8] · 0[7:0]', cost: '2', meaning: 'Copy the synchronized input bit to the sample register.'},
  {name: 'WAIT', mask: 0x0f00, fields: '0[11:8] · n[7:0]', cost: 'n + 2', meaning: 'Idle for n further cycles in WAIT_STATE.'},
  {name: 'EDGE', mask: 0, fields: 'pin[11:8] · t[7:1] · dir[0]', cost: 'k + 2', meaning: 'Wait for a rising (1) or falling (0) edge; t = 0 waits forever; timeout faults.'},
  {name: 'SHIFT', mask: 0x0fff, fields: '[11:0] = 0', cost: '2', meaning: 'shift ← (shift << 1) | sample.'},
  {name: 'BRANCH', mask: 0x0fc0, fields: '0[11:6] · target[5:0]', cost: '2', meaning: 'pc ← target.'},
  {name: 'RELEASE', mask: 0x00ff, fields: 'pin[11:8] · 0[7:0]', cost: '2', meaning: 'Clear the pin value and its output enable.'},
  {name: 'BRANCH_SAMPLE', mask: 0x0f40, fields: 'e[7] · 0[6] · target[5:0]', cost: '2', meaning: 'Branch if sample = e.'},
  {name: 'LOOP', mask: 0, fields: 'count[11:6] · target[5:0]', cost: '2', meaning: 'Repeat the region back to target, count passes in total; one active loop.'},
  {name: 'LOAD_IMM', mask: 0x0f00, fields: '0[11:8] · imm[7:0]', cost: '2', meaning: 'shift ← imm.'},
  {name: 'OD_SHIFT', mask: 0x00ff, fields: 'pin[11:8] · 0[7:0]', cost: '2', meaning: 'Open drain: pull low if shift[7] = 0, else release; then shift.'},
  {name: 'DRIVE_SHIFT', mask: 0x00ff, fields: 'pin[11:8] · 0[7:0]', cost: '2', meaning: 'Drive shift[7] on the pin, enable it; then shift.'},
] as const

export const PHASES = ['FETCH', 'EXEC', 'WAIT_STATE', 'EDGE_WAIT', 'HALT'] as const
export const hex = (v: number, width = 4) => v.toString(16).toUpperCase().padStart(width, '0')

export interface Registers {
  phase: number; pc: number; ir: number; out: number; oe: number; sample: number
  shift: number; wait: number; timedOut: boolean; fault: boolean
  sync1: number; sync2: number; previous: number
  loop: boolean; loopPC: number; target: number; remaining: number
}

export const reset = (): Registers => ({
  phase: 0, pc: 0, ir: 0, out: 0, oe: 0, sample: 0, shift: 0, wait: 0, timedOut: false, fault: false,
  sync1: 0, sync2: 0, previous: 0, loop: false, loopPC: 0, target: 0, remaining: 0,
})

export function decode(word: number, pc = 64) {
  const op = word >>> 12, spec = ISA[op] as (typeof ISA)[number] | undefined, pin = (word >>> 8) & 15
  const target = word & 63, count = (word >>> 6) & 63, value = word & 1
  const low = word & 255, timeout = low >>> 1, expect = (word >>> 7) & 1
  let error = ''
  if (!spec) error = 'reserved opcode'
  else if ((word & spec.mask) !== 0) error = 'reserved bits set'
  else if ([1, 2, 4, 7, 11, 12].includes(op) && pin > 7) error = 'pin selector above 7'
  else if (op === 9 && (count === 0 || target >= pc)) error = 'LOOP needs count ≥ 1 and a backward target'
  const operands = ['', `${pin}, ${value}`, `${pin}`, `${low}`, `${pin}, ${value ? 'RISE' : 'FALL'}, ${timeout || 'FOREVER'}`,
    '', `${target}`, `${pin}`, `${expect}, ${target}`, `${count}, ${target}`, `0x${hex(low, 2)}`, `${pin}`, `${pin}`]
  const asm = spec ? `${spec.name} ${operands[op]}`.trim() : 'RESERVED'
  return {op, name: spec?.name ?? 'RESERVED', pin, target, count, value, low, timeout, expect, error, asm}
}

/** One clock edge.  `pins` is the raw input byte sampled at this edge. */
export function tick(s: Registers, words: ArrayLike<number>, pins: number): Registers {
  const next = {...s, sync1: pins, sync2: s.sync1, previous: s.sync2}
  const advance = () => { next.pc = (s.pc + 1) & 63; next.phase = 0 }
  const fail = () => { next.fault = true; next.oe = 0; next.phase = 4 }
  const d = decode(s.ir, s.pc)
  const bit = 1 << (d.pin & 7)
  const branch = () => {
    if (s.loop && (d.target < s.target || d.target > s.loopPC)) { next.loop = false; next.remaining = 0 }
    next.pc = d.target; next.phase = 0
  }
  if (s.phase === 0) {
    next.ir = words[s.pc] ?? 0
    next.phase = 1
  } else if (s.phase === 2) {
    next.wait = Math.max(0, s.wait - 1)
    if (s.wait <= 1) advance()
  } else if (s.phase === 3) {
    const changed = (s.sync2 ^ s.previous) & bit
    if (changed && Number(Boolean(s.sync2 & bit)) === d.value) {
      next.wait = 0; advance()
    } else if (s.wait) {
      next.wait = s.wait - 1
      if (next.wait === 0) { next.timedOut = true; fail() }
    }
  } else if (s.phase === 1) {
    if (d.error) {
      if (d.op === 9) { next.loop = false; next.remaining = 0 }
      fail(); return next
    }
    advance()
    switch (d.op) {
      case 0: next.phase = 4; next.pc = s.pc; break
      case 1: next.out = d.value ? s.out | bit : s.out & ~bit; next.oe |= bit; break
      case 2: next.sample = Number(Boolean(s.sync2 & bit)); break
      case 3: if (d.low) { next.wait = d.low; next.phase = 2; next.pc = s.pc } break
      case 4: next.wait = d.timeout; next.phase = 3; next.pc = s.pc; break
      case 5: next.shift = ((s.shift << 1) | s.sample) & 255; break
      case 6: branch(); break
      case 7: next.out &= ~bit; next.oe &= ~bit; break
      case 8: if (s.sample === d.expect) branch(); break
      case 9:
        if (!s.loop && d.count > 1) {
          next.loop = true; next.loopPC = s.pc; next.target = d.target
          next.remaining = d.count - 1; next.pc = d.target
        } else if (s.loop && s.loopPC !== s.pc) {
          next.loop = false; next.remaining = 0; next.pc = s.pc; fail()
        } else if (s.loop && s.remaining > 1) {
          next.remaining--; next.pc = s.target
        } else {
          next.loop = false; next.remaining = 0
        }
        break
      case 10: next.shift = d.low; break
      case 11:
        next.out &= ~bit; next.oe = s.shift & 128 ? s.oe & ~bit : s.oe | bit
        next.shift = (s.shift << 1) & 255; break
      case 12:
        next.out = s.shift & 128 ? s.out | bit : s.out & ~bit; next.oe |= bit
        next.shift = (s.shift << 1) & 255; break
    }
  }
  return next
}

/** The ten fields the Python fingerprint covers, in its order. */
export const oracleFields = (s: Registers) =>
  [s.phase, s.pc, s.ir, s.out, s.oe, s.sample, s.shift, s.wait, +s.timedOut, +s.fault]

/** Value at index i of a run-length list [[start, value], …]. */
export function rleAt(rle: number[][], i: number, hint = {k: 0}): number {
  let k = hint.k
  if (k >= rle.length || rle[k][0] > i) k = 0
  while (k + 1 < rle.length && rle[k + 1][0] <= i) k++
  hint.k = k
  return rle[k]?.[1] ?? 0
}

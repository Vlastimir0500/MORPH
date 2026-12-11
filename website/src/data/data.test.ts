import {describe, expect, it} from 'vitest'
import {bench, evalGap, programs, signoff} from './index'
import {runTrace} from '../sim/trace'
import {edgeCycle} from '../chapters/Mathematics'

describe('exported data', () => {
  it('certificate gap expressions evaluate to the analyzer ranges at the certified assignment', () => {
    let n = 0
    for (const p of programs) {
      const c = (p as {certificate?: {assignment: Record<string, number>; checks: {gap: string; gap_range: number[]}[]}}).certificate
      if (!c) continue
      for (const k of c.checks) {
        const v = evalGap(k.gap, c.assignment)
        if (v === null) continue
        if (k.gap_range[0] === k.gap_range[1]) { expect(v).toBe(k.gap_range[0]); n++ }
      }
    }
    expect(n).toBeGreaterThan(0)
  })
  it('signoff constants match the benchmark rows', () => {
    const rows = (bench.other as Record<string, string>[]).filter(r => r.benchmark === 'signoff_timing')
    expect(rows.map(r => +r.fmax_estimate_mhz)).toEqual(signoff.fmax)
    expect(rows.map(r => +r.setup_wns_ns)).toEqual(signoff.setupWns)
  })
  it('T4 demo: next execution step is s + 4', () => {
    const t = runTrace([0x4001, 0x1101, 0x0000], [[0, 0], [7, 1]], 24, 2)
    expect(t.execCycles[1] - edgeCycle(t)).toBe(4)
  })
})

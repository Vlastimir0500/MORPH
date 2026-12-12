import {describe, expect, it} from 'vitest'
import {programs} from '../data'
import {Sim, traceOf} from './clock'
import {gapsOf, currentStep, registerValues, stepCost, stepIndex, stepProgress} from './state'

const load = (id: string) => { const s = new Sim(); s.setProgram(id); s.reset(); return s }

describe('shared simulation', () => {
  it('compression never jumps over a pin, enable or input change', () => {
    for (const p of programs) {
      const s = load(p.id), {trace} = traceOf(p)
      const changes = new Set<number>()
      for (let i = 1; i <= s.end; i++) if (trace.out[i] !== trace.out[i - 1] || trace.oe[i] !== trace.oe[i - 1] || trace.input[i] !== trace.input[i - 1]) changes.add(i)
      let last = 0, frames = 0
      while (s.t < s.end && frames++ < 200_000) {
        s.advance(1 / 60)
        const warped = s.rate > s.speed
        // a compressed frame may land on a change, not pass it
        if (warped) for (let i = last + 1; i < s.index; i++) expect(changes.has(i), `${p.id} skipped ${i}`).toBe(false)
        last = s.index
      }
      expect(s.t).toBe(s.end)
    }
  })
  it('a chapter borrows the simulation and returns it where it was', () => {
    const s = load('spi_mode0_a5')
    s.seek(37); s.setSpeed(11)
    s.cue('replay')
    expect(s.program.id).toBe('replay')
    s.step(3)
    s.cue(null)
    expect([s.program.id, s.t, s.speed]).toEqual(['spi_mode0_a5', 37, 11])
  })
  it("a visitor's choice inside the borrowing chapter is kept", () => {
    const s = load('spi_mode0_a5')
    s.cue('replay')
    s.setProgram('uart_tx_a5')
    s.cue(null)
    expect(s.program.id).toBe('uart_tx_a5')
  })
})

describe('views derived from the trace', () => {
  it('the gaps on the timeline are the certificate checks, each inside its window', () => {
    let n = 0
    for (const p of programs) {
      const s = load(p.id), G = p.measure?.constraints ?? []
      for (const g of gapsOf(s)) {
        expect(g.to - g.from).toBeGreaterThanOrEqual(G[g.constraint].low)
        expect(g.to - g.from).toBeLessThanOrEqual(G[g.constraint].high)
        n++
      }
      if (p.measure) expect(gapsOf(s).length).toBe(p.measure.gaps.length)
    }
    expect(n).toBe(280)
  })
  it('step index, cost and progress agree with the trace', () => {
    const s = load('manchester_exact_1mbps'), t = s.trace
    for (let m = 0; m < t.execCycles.length; m++) {
      s.seek(stepIndex(t, m))
      expect(currentStep(t, s.index)).toBe(m)
      expect(t.phase[s.index]).toBe(1)
      const c = stepCost(t, m)
      if (c !== null) { expect(stepProgress(s)).toBe(0); s.seek(stepIndex(t, m) + c / 2); expect(stepProgress(s)).toBeCloseTo(0.5) }
    }
  })
  it('register values fit their widths', () => {
    for (const p of programs) {
      const s = load(p.id)
      for (let i = 0; i <= s.end; i += 7) { s.seek(i); for (const [key, v, w] of registerValues(s)) expect(v, key).toBeLessThan(2 ** w) }
    }
  })
})

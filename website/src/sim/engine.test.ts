import {createHash} from 'node:crypto'
import {describe, expect, it} from 'vitest'
import programs from '../data/programs.json'
import random from '../data/random-programs.json'
import replay from '../data/replay.json'
import {oracleFields, reset, rleAt, tick} from './engine'
import {runTrace} from './trace'

/** Same serialisation as build_data.py: json.dumps(fields, separators=(",", ":")). */
function fingerprint(words: number[], inputs: number[][], cycles: number) {
  let s = reset()
  const hint = {k: 0}
  const rows: number[][] = []
  for (let i = 0; i < cycles; i++) {
    s = tick(s, words, rleAt(inputs, i, hint))
    rows.push(oracleFields(s))
  }
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex')
}

describe('TypeScript engine against the Python reference model, every field of every cycle', () => {
  for (const p of [...programs.programs, replay.program]) {
    it(`${p.id}: ${p.cycles.toLocaleString('en')} cycles`, () => {
      expect(fingerprint(p.words, p.inputs, p.cycles)).toBe(p.reference.fingerprint)
    })
  }
  it(`${random.programs.length} random images with random inputs, including faults`, () => {
    for (const r of random.programs) expect(fingerprint(r.words, r.inputs, 600)).toBe(r.fingerprint)
  })
})

describe('trace builder', () => {
  for (const p of programs.programs) {
    it(`${p.id}: output events and halt cycle match the reference`, () => {
      const t = runTrace(p.words, p.inputs, p.cycles, 40)
      // reference events index fields from 0; trace index 0 is the reset cycle
      expect(t.events.map(([i, oe, out]) => [i - 1, oe, out])).toEqual(p.reference.events)
      expect(t.haltIndex).toBe(p.haltedAt)
      expect(t.execCycles[0]).toBe(2)
    })
  }
  it('step costs obey T1 on every executed WAIT', () => {
    for (const p of programs.programs) {
      const t = runTrace(p.words, p.inputs, p.cycles, 0)
      for (let k = 0; k + 1 < t.execCycles.length; k++) {
        const w = t.ir[t.execCycles[k] - 1]
        const cost = t.execCycles[k + 1] - t.execCycles[k]
        if (w >> 12 === 3) expect(cost).toBe((w & 255) + 2)
        else if (w >> 12 !== 4) expect(cost).toBe(2)
      }
    }
  })
})

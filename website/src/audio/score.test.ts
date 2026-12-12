import {expect, test} from 'vitest'
import {CHAPTERS} from '../scene/choreography'
import {bloomOf, cut, MOODS} from './score'

test('every chapter has its own music', () => {
  expect(Object.keys(MOODS).sort()).toEqual(CHAPTERS.map(c => c[0]).sort())
  expect(new Set(Object.values(MOODS).map(m => JSON.stringify(m))).size).toBe(CHAPTERS.length)
})

test('a chapter starts its first chord at once, unless one has just begun or is about to', () => {
  expect(cut(106, 100, 109)).toBeCloseTo(106.12)
  expect(cut(102, 100, 109)).toBeNull()  // the last chord is still rising
  expect(cut(107.5, 100, 109)).toBeNull() // the next chord is close, and may already be scheduled
})

test('the light rises with a chord and returns to rest', () => {
  const xs = Array.from({length: 1200}, (_, i) => i / 100), ys = xs.map(bloomOf)
  expect(bloomOf(-1)).toBe(0)
  expect(Math.max(...ys)).toBeGreaterThan(0.8)
  expect(Math.max(...ys)).toBeLessThanOrEqual(1)
  expect(xs[ys.indexOf(Math.max(...ys))]).toBeLessThan(1)
  expect(bloomOf(9)).toBeLessThan(0.02)
})

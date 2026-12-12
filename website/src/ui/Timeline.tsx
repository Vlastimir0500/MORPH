import {useEffect, useRef, useState} from 'react'
import {Minus, Plus} from 'lucide-react'
import {sim, windowOf, type Sim} from '../sim/clock'
import {decode, rleAt} from '../sim/engine'
import {watch} from './watch'
import {currentStep, gapsOf, stepIndex} from '../sim/state'

const PIN_NAMES: Record<string, string[]> = {spi_mode0_a5: ['CS', 'MOSI', 'SCK']}
const C = {cyan: '#3ee6ff', violet: '#8b5cf6', uv: '#b79cff', steel: '#8b97a7', silver: '#c9d1dc', white: '#f2f6fa',
  amber: '#f2b552', red: '#ff6b7a', rule: 'rgba(160,182,206,0.16)'}
/** fill, text per instruction class */
const opColour = (op: number): [string, string] =>
  op === 3 ? ['rgba(139,92,246,0.30)', C.uv] : op === 4 || op === 2 ? ['rgba(242,181,82,0.26)', C.amber]
    : [1, 7, 11, 12].includes(op) ? ['rgba(62,230,255,0.26)', C.cyan] : ['rgba(160,182,206,0.18)', C.silver]
const HEAD = 0.7 // playhead position; to its right is the part of the trace that has not run yet
const GUTTER = 62

/**
 * The execution as one drawing: instruction steps X_m, pin levels and the
 * certificate's gaps, on a common cycle axis under a fixed playhead.  It reads
 * the same trace and position as the die, the listing and the state machine.
 */
export function Timeline({gaps = true}: {gaps?: boolean}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(1)
  useEffect(() => { zoomRef.current = zoom }, [zoom])

  useEffect(() => {
    const c = ref.current!, ctx = c.getContext('2d')!
    let span = windowOf(sim.program), lastAria = 0, font = false
    void document.fonts.ready.then(() => { font = false })
    const box = watch(c)

    const draw = (s: Sim, dt: number) => {
      const p = s.program, t = s.trace, oneWire = Boolean(p.slaveLow)
      const ins = p.inputPins ?? []
      const pins = [...ins.map(q => ~q), ...(oneWire ? [0] : p.pins.length ? p.pins : [0])] // ~q is input q
      const list = gaps ? gapsOf(s) : [], G = p.measure?.constraints ?? []
      const laneH = pins.length > 1 ? 34 : 46, H = 164 // the same for every program: three lanes, or one and its gaps
      if (!box.visible) return
      const now = performance.now()
      if (now - lastAria > 400) {
        lastAria = now
        c.setAttribute('aria-valuemax', String(t.length)); c.setAttribute('aria-valuenow', String(s.cycle))
        c.setAttribute('aria-valuetext', `cycle ${s.cycle}, ${decode(t.ir[s.index]).asm}`)
      }
      const want = windowOf(p) / zoomRef.current
      span += (want - span) * Math.min(1, dt * 8)
      if (Math.abs(span - want) < 0.5) span = want
      const dpr = Math.min(2, window.devicePixelRatio || 1), W = box.width
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); font = false }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const left = GUTTER, right = W, head = left + (right - left) * HEAD, k = (right - left) / span
      const x = (i: number) => head + (i - s.t) * k
      const i0 = Math.max(0, Math.floor(s.t - (head - left) / k)), i1 = Math.min(t.length - 1, Math.ceil(s.t + (right - head) / k))
      ctx.textBaseline = 'middle'
      // resizing the canvas resets the font; setting it on every frame would force a style pass each time
      if (!font) { ctx.font = '10px "IBM Plex Mono", monospace'; font = true }

      ctx.save()
      ctx.beginPath(); ctx.rect(left, 0, right - left, H); ctx.clip()
      // ruler: 1-2-5 steps in microseconds; trace index i is model cycle i + 1
      const us = span * 0.02
      const unit = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(v => us / v <= Math.max(3, (right - left) / 90)) ?? 500
      for (let g = Math.ceil(i0 * 0.02 / unit) * unit; g * 50 <= i1; g += unit) {
        const gx = x(g * 50)
        ctx.strokeStyle = C.rule; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(gx, 16); ctx.lineTo(gx, H); ctx.stroke()
        ctx.fillStyle = C.steel; ctx.fillText(`${+g.toFixed(2)} µs`, gx + 4, 8)
      }

      // instruction steps: step m occupies [X_m, X_{m+1})
      const ex = t.execCycles, y0 = 22, bh = 26
      const mNow = currentStep(t, s.index)
      for (let m = Math.max(0, currentStep(t, i0)); m < ex.length; m++) {
        const a = stepIndex(t, m), b = m + 1 < ex.length ? stepIndex(t, m + 1) : a + 2
        if (a > i1) break
        const xa = x(a), w = Math.max(1, (b - a) * k - 1), d = decode(t.ir[a])
        const [fill, text] = opColour(d.op)
        ctx.fillStyle = fill; ctx.fillRect(xa, y0, w, bh)
        if (m === mNow) {
          ctx.fillStyle = fill; ctx.fillRect(xa, y0, Math.min(w, (s.t - a) * k), bh)
          ctx.strokeStyle = text; ctx.lineWidth = 1; ctx.strokeRect(xa + 0.5, y0 + 0.5, Math.max(1, w - 1), bh - 1)
        }
        if (w > 26) {
          const full = d.asm, label = ctx.measureText(full).width + 10 < w ? full : d.name
          if (ctx.measureText(label).width + 8 < w) {
            ctx.fillStyle = m === mNow ? C.white : text
            // keep the label of a long step on screen while its block scrolls past
            const lx = Math.min(Math.max(xa, left) + 5, xa + w - ctx.measureText(label).width - 5)
            ctx.fillText(label, lx, y0 + bh / 2 + 0.5)
          }
        }
      }

      // pins
      const hint = {k: 0}
      const base = y0 + bh + 8
      pins.forEach((pin, row) => {
        const top = base + row * laneH, hi = top + 5, lo = top + laneH - 9, mid = (hi + lo) / 2
        const level = (i: number) => pin < 0 ? (t.input[i] >> ~pin) & 1 : oneWire ? t.input[i] & 1 : (t.oe[i] >> pin) & 1 ? (t.out[i] >> pin) & 1 : -1
        let i = i0, prev: number | null = null
        ctx.lineWidth = 1.8; ctx.lineJoin = 'round'
        while (i <= i1) {
          const v = level(i); let j = i + 1
          while (j <= i1 && level(j) === v) j++
          const xa = x(i), xb = x(j), y = v === 1 ? hi : v === 0 ? lo : mid
          const slave = oneWire && v === 0 && rleAt(p.slaveLow!, i - 1, hint) === 1
          if (v === 1 || slave) { ctx.fillStyle = slave ? 'rgba(139,92,246,0.18)' : 'rgba(62,230,255,0.09)'; ctx.fillRect(xa, hi, xb - xa, lo - hi) }
          ctx.strokeStyle = slave ? C.violet : v === -1 ? C.steel : pin < 0 ? C.amber : C.cyan
          ctx.setLineDash(v === -1 ? [3, 3] : [])
          ctx.beginPath(); ctx.moveTo(xa, prev ?? y); ctx.lineTo(xa, y); ctx.lineTo(xb, y); ctx.stroke()
          prev = y; i = j
        }
        ctx.setLineDash([])
      })

      // gaps between the pin events each certificate window refers to
      if (list.length) {
        const gy = base + pins.length * laneH + 8
        const rowEnd = [-1e9, -1e9]
        for (const g of list) {
          if (g.to < i0 || g.from > i1) continue
          const q = G[g.constraint], done = s.t >= g.to, live = s.t >= g.from && !done
          const len = live ? Math.floor(s.t) - g.from : g.to - g.from
          const ok = g.to - g.from >= q.low && g.to - g.from <= q.high
          const xa = x(g.from), xb = x(g.to), row = xa >= rowEnd[0] - 1 ? 0 : 1
          rowEnd[row] = xb
          const yy = gy + row * 18
          ctx.strokeStyle = !ok ? C.red : done ? C.cyan : live ? C.white : C.steel; ctx.lineWidth = 1
          ctx.beginPath(); ctx.moveTo(xa + 0.5, yy - 5); ctx.lineTo(xa + 0.5, yy + 5); ctx.moveTo(xa, yy); ctx.lineTo(live ? head : xb, yy)
          if (!live) { ctx.moveTo(xb - 0.5, yy - 5); ctx.lineTo(xb - 0.5, yy + 5) }
          ctx.stroke()
          const label = `${q.id} ${len}`, w = ctx.measureText(label).width
          if (w + 10 < xb - xa) {
            const lx = Math.min(Math.max(xa, left) + 5, xb - w - 6)
            ctx.fillStyle = '#080b10'; ctx.fillRect(lx - 3, yy - 6, w + 6, 12)
            ctx.fillStyle = ctx.strokeStyle; ctx.fillText(label, lx, yy + 0.5)
          }
        }
      }
      // what has not run yet
      ctx.fillStyle = 'rgba(9,12,17,0.72)'; ctx.fillRect(head, 16, right - head, H - 16)
      ctx.restore()

      ctx.fillStyle = C.steel
      ctx.fillText('engine', 0, y0 + bh / 2)
      pins.forEach((pin, row) => ctx.fillText(pin < 0 ? `uio_in[${~pin}]` : oneWire ? 'DQ line' : PIN_NAMES[p.id]?.[row] ?? `uio[${pin}]`, 0, base + row * laneH + laneH / 2 - 2))
      if (list.length) ctx.fillText('gaps', 0, base + pins.length * laneH + 8)
      ctx.strokeStyle = C.white; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(head + 0.5, 16); ctx.lineTo(head + 0.5, H); ctx.stroke()
      ctx.fillStyle = C.white; ctx.beginPath(); ctx.moveTo(head - 4, 13); ctx.lineTo(head + 5, 13); ctx.lineTo(head + 0.5, 19); ctx.fill()
    }

    // drag to scrub
    let drag: {x: number; t: number; playing: boolean} | null = null
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); drag = {x: e.clientX, t: sim.t, playing: sim.playing}; sim.play(false) }
    const move = (e: PointerEvent) => { if (drag) sim.seek(drag.t - (e.clientX - drag.x) * span / (c.clientWidth - GUTTER)) }
    const up = () => { if (drag) { const d = drag; drag = null; sim.play(d.playing) } }
    const keys = (e: KeyboardEvent) => {
      const step = e.shiftKey ? 10 : 1
      if (e.key === 'ArrowRight') sim.step(step)
      else if (e.key === 'ArrowLeft') sim.step(-step)
      else if (e.key === 'Home') sim.seek(0)
      else if (e.key === 'End') sim.seek(sim.end)
      else return
      e.preventDefault()
    }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('keydown', keys)
    const off = sim.onFrame(draw)
    return () => {
      off(); box.stop()
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('keydown', keys)
    }
  }, [gaps])

  return <div className="timeline">
    <canvas ref={ref} tabIndex={0} role="slider" aria-label="Execution timeline: drag, or use the arrow keys, to move through the simulated cycles"
      aria-valuemin={1} aria-valuemax={1} aria-valuenow={1}/>
    <div className="timeline-zoom">
      <button onClick={() => setZoom(z => Math.min(16, z * 2))} aria-label="Zoom into the timeline"><Plus size={13}/></button>
      <button onClick={() => setZoom(z => Math.max(0.25, z / 2))} aria-label="Zoom out of the timeline"><Minus size={13}/></button>
    </div>
  </div>
}

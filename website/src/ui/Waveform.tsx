import {useEffect, useRef} from 'react'
import {sim, type Sim} from '../sim/clock'
import {rleAt} from '../sim/engine'

const WINDOW: Record<string, number> = {
  ws2812b_2led: 260, dmx512_5ch: 2600, onewire_read_rom: 9000, manchester_exact_1mbps: 320,
  manchester_compact_1mbps: 320, uart_tx_a5: 4600, spi_mode0_a5: 460, replay: 40,
}
const PIN_NAMES: Record<string, string[]> = {spi_mode0_a5: ['CS', 'MOSI', 'SCK']}
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#3ee6ff'

/**
 * Pin levels of the running program, drawn from the shared simulation: the
 * right edge is the current cycle.  For 1-Wire the trace is the open-drain
 * line (pull-up), and the low periods caused by the slave model are marked.
 */
export function Waveform({height = 150, label = true, windowCycles}: {height?: number; label?: boolean; windowCycles?: number}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    let visible = true
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    io.observe(c)
    const draw = (s: Sim) => {
      if (!visible) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const p = s.program, t = s.trace
      const oneWire = Boolean(p.slaveLow)
      const pins = oneWire ? [0] : p.pins.length ? p.pins : [0]
      const span = windowCycles ?? WINDOW[p.id] ?? 400
      const end = s.t
      const startC = end - span
      const left = label ? 64 : 8, right = W - 10
      const x = (i: number) => left + ((i - startC) / span) * (right - left)
      const lane = (H - 22) / pins.length
      const cyan = css('--cyan'), violet = css('--violet'), rule = css('--rule-strong'), steel = css('--steel')
      // time grid: 1-2-5 steps in microseconds
      const us = span * 0.02
      const step = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => us / v <= 8) ?? 1000
      const stepC = step / 0.02
      ctx.font = '10px "IBM Plex Mono", monospace'
      ctx.textBaseline = 'top'
      for (let g = Math.ceil(Math.max(0, startC) / stepC) * stepC; g <= end; g += stepC) {
        ctx.strokeStyle = rule; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(x(g), 4); ctx.lineTo(x(g), H - 18); ctx.stroke()
        ctx.fillStyle = steel
        ctx.fillText(`${+(g * 0.02).toFixed(2)} µs`, x(g) + 3, H - 14)
      }
      const hint = {k: 0}
      pins.forEach((pin, row) => {
        const top = 6 + row * lane, hi = top + 6, lo = top + lane - 10, mid = (hi + lo) / 2
        if (label) {
          ctx.fillStyle = steel
          ctx.fillText(oneWire ? 'DQ line' : PIN_NAMES[p.id]?.[row] ?? `uio[${pin}]`, 4, mid - 5)
        }
        const level = (i: number) => {
          if (i < 0) return -1
          if (oneWire) return t.input[Math.min(i, t.length - 1)] & 1
          const k = Math.min(i, t.length - 1)
          return (t.oe[k] >> pin) & 1 ? (t.out[k] >> pin) & 1 : -1
        }
        // walk run by run from the window start to the cursor
        let i = Math.max(0, Math.floor(startC))
        const last = Math.min(Math.floor(end), t.length - 1)
        ctx.lineWidth = 1.6
        let prevY: number | null = null
        while (i <= last) {
          const v = level(i)
          let j = i + 1
          while (j <= last && level(j) === v) j++
          const x0 = Math.max(left, x(i)), x1 = Math.min(right, x(j))
          const y = v === 1 ? hi : v === 0 ? lo : mid
          let slave = false
          if (oneWire && v === 0) slave = rleAt(p.slaveLow!, i - 1, hint) === 1
          ctx.strokeStyle = slave ? violet : v === -1 ? steel : cyan
          ctx.setLineDash(v === -1 ? [3, 3] : [])
          ctx.beginPath()
          if (prevY !== null) { ctx.moveTo(x0, prevY); ctx.lineTo(x0, y) } else ctx.moveTo(x0, y)
          ctx.lineTo(x1, y)
          ctx.stroke()
          if (v === 1 && !oneWire) { ctx.fillStyle = cyan + '14'; ctx.fillRect(x0, hi, x1 - x0, lo - hi) }
          if (slave) { ctx.fillStyle = violet + '26'; ctx.fillRect(x0, hi, x1 - x0, lo - hi) }
          prevY = y
          i = j
        }
        ctx.setLineDash([])
      })
      // the present
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.7; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(right, 2); ctx.lineTo(right, H - 18); ctx.stroke(); ctx.globalAlpha = 1
    }
    const off = sim.onFrame(s => draw(s))
    return () => { off(); io.disconnect() }
  }, [windowCycles, label])
  return <canvas ref={ref} className="waveform" style={{height}} role="img"
    aria-label="Pin waveform of the selected program from the shared simulation; the right edge is the current cycle"/>
}

import {useEffect, useRef, useState} from 'react'
import {sim, type Sim} from '../sim/clock'
import {decode, hex, PHASES} from '../sim/engine'
import {sound} from '../audio/sound'
import {captureWords} from '../sim/state'
import {approach, poseNow} from './choreography'
import {LAYER_NAMES, LAYER_ORDER} from './layers'
import type {ChipScene} from './ChipScene'

const base = import.meta.env.BASE_URL
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
export const reducedMotion = () => reduced.matches

function webglAvailable() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch { return false }
}

/** The block of the chip the text is talking about; the scene lights its flip-flops. */
let focus: string | null = null
export const focusBlock = (name: string | null) => { focus = name }

const LABELS: [string, string, (s: Sim, i: number) => string][] = [
  ['prog_mem', 'Program memory', (s, i) => `word ${s.trace.pc[i]} = ${hex(s.program.words[s.trace.pc[i]] ?? 0)}`],
  ['ir', 'Instruction register', (s, i) => decode(s.trace.ir[i]).asm],
  ['pc', 'Program counter · FSM', (s, i) => `pc ${s.trace.pc[i]} · ${PHASES[s.trace.phase[i]]}`],
  ['wait_count', 'Timing engine', (s, i) => `wait ${s.trace.wait[i]}`],
  ['shift_reg', 'Datapath', (s, i) => `shift 0x${hex(s.trace.shift[i], 2)}`],
  ['pin_sync_1', 'Input synchronizers', (s, i) => `uio_in 0x${hex(s.trace.input[i], 2)}`],
  ['pin_out', 'GPIO output', (s, i) => `uio_out 0x${hex(s.trace.out[i], 2)} · oe 0x${hex(s.trace.oe[i], 2)}`],
  ['trace_events', 'Capture buffer', s => { const n = captureWords(s).length; return n ? `${n} of 8 records` : 'empty' }],
]

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'loading' | 'webgl' | 'fallback'>('loading')

  useEffect(() => {
    if (!webglAvailable()) { setMode('fallback'); return }
    let scene: ChipScene | null = null, disposed = false
    let stop = () => {}
    const c = canvas.current!, over = overlay.current!
    ;(async () => {
      const [{ChipScene}, phys, regs] = await Promise.all([
        import('./ChipScene'), import('../data/physical.json'), import('../data/registers.json')])
      if (disposed) return
      try { scene = new ChipScene(c, phys.default as never, regs.default as never, base) } catch { setMode('fallback'); return }
      const S = scene
      let w = 0, h = 0 // kept here: reading them from the canvas on every frame would force a layout
      const fit = () => { w = c.clientWidth; h = c.clientHeight; S.resize(w, h) }
      fit()
      const ro = new ResizeObserver(fit); ro.observe(c)
      const lost = (e: Event) => { e.preventDefault(); stop(); setMode('fallback') }
      c.addEventListener('webglcontextlost', lost)
      let target = poseNow(), dirty = true
      Object.assign(S.pose, target)
      const mark = () => { dirty = true }
      const layout = new ResizeObserver(mark); layout.observe(document.body)
      window.addEventListener('scroll', mark, {passive: true}); window.addEventListener('resize', mark)
      const labels = [...over.querySelectorAll<HTMLElement>('[data-anchor]')], values = labels.map(l => l.querySelector('em')!)
      const leaders = [...over.querySelectorAll<SVGPathElement>('[data-leader]')]
      const tags = [...over.querySelectorAll<HTMLElement>('[data-layer]')]
      let shown = true
      const off = sim.onFrame((s, dt) => {
        const still = reducedMotion()
        if (dirty) { target = poseNow(); dirty = false }
        approach(S.pose, target, still ? 1 : 1 - Math.exp(-dt * 5))
        S.still = still; S.focus = focus; S.swell = still ? 0 : sound.swell()
        const P = S.pose, visible = P.opacity > 0.012
        if (visible !== shown) { shown = visible; c.style.visibility = over.style.visibility = visible ? 'visible' : 'hidden' }
        if (!visible) return
        S.frame(s, dt)

        // Callouts: the control registers lie within a fraction of a millimetre of each other, so their
        // labels stand in a column beside the logic, with leader lines to the flip-flops.
        const a = P.labels > 0.5 ? (P.labels - 0.5) * 2 : 0
        const colX = w - 232, gap = 46
        const pts = LABELS.map(([key]) => S.project(S.anchors[key], w, h))
        const order = pts.map((p, k) => [k, p.y]).sort((p, q) => p[1] - q[1])
        const top0 = Math.max(84, Math.min(h - 190 - gap * order.length, pts.reduce((n, p) => n + p.y, 0) / pts.length - gap * order.length / 2))
        order.forEach(([k], slot) => {
          const el = labels[k], line = leaders[k], p = pts[k]
          el.style.opacity = String(a); line.setAttribute('opacity', String(a * 0.75))
          if (!a) return
          const ly = top0 + slot * gap
          el.style.transform = `translate(${colX}px, ${ly.toFixed(1)}px)`
          line.setAttribute('d', `M${p.x.toFixed(1)},${p.y.toFixed(1)} L${colX - 26},${(ly + 19).toFixed(1)} L${colX},${(ly + 19).toFixed(1)}`)
          const text = LABELS[k][2](s, s.index)
          if (values[k].textContent !== text) values[k].textContent = text
        })
        tags.forEach((el, k) => {
          const o = P.layers * P.opacity
          el.style.opacity = String(o)
          if (o < 0.02) return
          const p = S.project(S.layerAnchors[k], w, h)
          el.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - 8).toFixed(1)}px)`
        })
      })
      stop = () => {
        off(); ro.disconnect(); layout.disconnect(); c.removeEventListener('webglcontextlost', lost)
        window.removeEventListener('scroll', mark); window.removeEventListener('resize', mark)
      }
      setMode('webgl')
    })()
    return () => { disposed = true; stop(); scene?.dispose() }
  }, [])

  return <div className={'stage ' + mode} data-mode={mode} aria-hidden={mode !== 'fallback'}>
    {mode === 'fallback' ? <img className="stage-fallback" src={base + 'fallback/morph-hero.webp'}
      alt="Pre-rendered isometric view of the MORPH layout: Metal2 to Metal4 masks and placed cells from the signed-off GDS, in false colour"/> : <>
      <canvas ref={canvas} className="stage-canvas"/>
      <div className="stage-overlay" ref={overlay}>
        <svg className="leaders">{LABELS.map(([key]) => <path key={key} data-leader={key} opacity="0"/>)}</svg>
        {LABELS.map(([key, title]) => <div className="anchor-label" data-anchor={key} key={key}><b>{title}</b><em/></div>)}
        {LAYER_ORDER.map(n => <div className="layer-label" data-layer={n} key={n}><span/>{LAYER_NAMES[n]}</div>)}
      </div></>}
  </div>
}

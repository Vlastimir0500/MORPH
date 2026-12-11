import {useEffect, useRef, useState} from 'react'
import {sim} from '../sim/clock'
import {decode, hex, PHASES} from '../sim/engine'
import {approach, poseAt, scrollPosition} from './choreography'
import type {ChipScene} from './ChipScene'

const base = import.meta.env.BASE_URL

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

/** Shared capture words for the replay chapter (lights the real capture-buffer flip-flops). */
export const stageBus: {capture: number[] | null; scene: ChipScene | null} = {capture: null, scene: null}

const LABELS: [string, string, (i: number) => string][] = [
  ['prog_mem', 'Program memory', i => `word ${sim.trace.pc[i]} · ${hex(sim.program.words[sim.trace.pc[i]] ?? 0)}`],
  ['ir', 'Instruction register', i => decode(sim.trace.ir[i]).asm],
  ['pc', 'Program counter · FSM', i => `pc ${sim.trace.pc[i]} · ${PHASES[sim.trace.phase[i]]}`],
  ['wait_count', 'Timing engine', i => `wait ${sim.trace.wait[i]}`],
  ['shift_reg', 'Datapath', i => `shift 0x${hex(sim.trace.shift[i], 2)}`],
  ['pin_sync_1', 'Input synchronizer · edge detect', i => `in ${(sim.trace.input[i] & 1)}`],
  ['pin_out', 'GPIO output', i => `uio_out 0x${hex(sim.trace.out[i], 2)} · oe 0x${hex(sim.trace.oe[i], 2)}`],
  ['trace_events', 'Capture buffer', () => stageBus.capture ? `${stageBus.capture.length} records` : 'idle'],
]

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'loading' | 'webgl' | 'fallback'>('loading')

  useEffect(() => {
    if (!webglAvailable()) { setMode('fallback'); return }
    let scene: ChipScene | null = null
    let stop = () => {}
    let disposed = false
    ;(async () => {
      const [{ChipScene}, phys, regs] = await Promise.all([
        import('./ChipScene'), import('../data/physical.json'), import('../data/registers.json')])
      if (disposed || !canvas.current) return
      try {
        scene = new ChipScene(canvas.current, phys.default as never, regs.default as never, base)
      } catch { setMode('fallback'); return }
      stageBus.scene = scene
      setMode('webgl')
      const narrow = () => window.innerWidth < 900
      const fit = () => scene!.resize(canvas.current!.clientWidth, canvas.current!.clientHeight)
      fit()
      const ro = new ResizeObserver(fit); ro.observe(canvas.current)
      let target = poseAt(0, 0, narrow())
      Object.assign(scene.pose, target)
      const onScroll = () => { const {index, f} = scrollPosition(); target = poseAt(index, f, narrow()) }
      window.addEventListener('scroll', onScroll, {passive: true})
      window.addEventListener('resize', onScroll)
      onScroll()
      const rm = reducedMotion()
      const labels = overlay.current ? [...overlay.current.querySelectorAll<HTMLElement>('[data-anchor]')] : []
      const leaders = overlay.current ? [...overlay.current.querySelectorAll<SVGPathElement>('[data-leader]')] : []
      const layerTags = overlay.current ? [...overlay.current.querySelectorAll<HTMLElement>('[data-layer]')] : []
      let lastText = -1
      const off = sim.onFrame((s, dt) => {
        approach(scene!.pose, rm ? {...target, spin: 0} : target, rm ? 1 : dt, rm ? 1e6 : 4.2)
        if (rm) scene!.pose.spin = 0
        scene!.capture = stageBus.capture
        const visible = scene!.pose.opacity > 0.01
        canvas.current!.style.opacity = visible ? '1' : '0'
        scene!.visible = visible
        if (!visible) { if (overlay.current) overlay.current.style.opacity = '0'; return }
        scene!.frame(s, dt)
        const w = canvas.current!.clientWidth, h = canvas.current!.clientHeight
        const P = scene!.pose
        if (overlay.current) overlay.current.style.opacity = String(P.opacity)
        const updateText = s.index !== lastText
        lastText = s.index
        // Callouts: the control registers sit within about 2 x 1 mm of each other, so the
        // labels go in a column beside the logic with leader lines to the real flip-flops.
        const pts = LABELS.map(([key]) => { const a = scene!.anchors[key]; return a ? scene!.project(a, w, h) : null })
        const show = P.labels >= 0.02
        const order = pts.map((p, k) => [k, p ? p.y : 0] as [number, number]).sort((a, b) => a[1] - b[1])
        const valid = pts.filter(Boolean) as {x: number; y: number}[]
        const colX = Math.min(w - 260, Math.max(...valid.map(p => p.x), 0) + 56)
        const gap = 44, top0 = Math.max(70, Math.min(h - 120 - gap * order.length,
          valid.reduce((s, p) => s + p.y, 0) / Math.max(1, valid.length) - gap * order.length / 2))
        order.forEach(([k], slot) => {
          const el = labels[k], line = leaders[k], p = pts[k]
          if (!el || !line) return
          if (!p || !show || p.behind) { el.style.opacity = '0'; line.setAttribute('opacity', '0'); return }
          const ly = top0 + slot * gap
          el.style.transform = `translate(${colX.toFixed(1)}px, ${(ly - 8).toFixed(1)}px)`
          el.style.opacity = String(P.labels)
          line.setAttribute('d', `M${p.x.toFixed(1)},${p.y.toFixed(1)} L${(colX - 18).toFixed(1)},${ly.toFixed(1)} L${(colX - 4).toFixed(1)},${ly.toFixed(1)}`)
          line.setAttribute('opacity', String(P.labels * 0.7))
          if (updateText) el.querySelector('em')!.textContent = LABELS[k][2](s.index)
        })
        layerTags.forEach((el, k) => {
          const a = scene!.layerAnchors[k]
          if (!a || P.layerLabels < 0.02) { el.style.opacity = '0'; return }
          const p = scene!.project(a, w, h)
          el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`
          el.style.opacity = String(P.layerLabels * P.opacity)
        })
      })
      stop = () => { off(); ro.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
    })()
    return () => { disposed = true; stop(); scene?.dispose(); stageBus.scene = null }
  }, [])

  return <div className="stage" aria-hidden={mode !== 'fallback'}>
    {mode !== 'fallback' && <canvas ref={canvas} className="stage-canvas"/>}
    {mode === 'fallback' && <img className="stage-fallback" src={base + 'fallback/morph-hero.webp'}
      alt="Pre-rendered isometric view of the MORPH layout: real Metal2 to Metal4 masks and placed cells from the signed-off GDS, in false colour"/>}
    <div className="stage-overlay" ref={overlay}>
      <svg className="leaders">{LABELS.map(([key]) => <g key={key}><path data-leader={key} opacity="0"/></g>)}</svg>
      {LABELS.map(([key, title]) => <div className="anchor-label" data-anchor={key} key={key}>
        <span className="anchor-dot"/><b>{title}</b><em/>
      </div>)}
      {['N-well', 'Active', 'Gate poly', 'Contact', 'Metal1', 'Via1', 'Metal2', 'Via2', 'Metal3', 'Via3', 'Metal4'].map(n =>
        <div className="layer-label" data-layer={n} key={n}><span/>{n}</div>)}
    </div>
  </div>
}

import {useEffect, useMemo, useRef, useState} from 'react'
import {blob, evalGap, postfreeze} from '../data'
import {type Trace, runTrace} from '../sim/trace'
import {PHASES} from '../sim/engine'
import {Tex} from '../ui/Machine'
import {Chapter} from './Chapter'

const inG = (g: number) => g === 2 || g >= 4

/** Windows taken from the certificates' specs (ns), plus the 10 Mb/s request the analyzer rejects. */
const WINDOWS = [
  {id: 'ws-t0h', label: 'WS2812B T0H', min: 250, max: 550, target: 400},
  {id: 'dmx-bit', label: 'DMX512 bit', min: 3920, max: 4080, target: 4000},
  {id: 'man1', label: 'Manchester 1 Mb/s half-bit', min: 475, max: 525, target: 500},
  {id: 'man10', label: 'Manchester 10 Mb/s half-bit', min: 47.5, max: 52.5, target: 50},
  {id: 'ws-t1l', label: 'WS2812B T1L', min: 300, max: 600, target: 450},
]

function Quantization() {
  const [w, setW] = useState(WINDOWS[3])
  const [mhz, setMhz] = useState(50)
  const lo = Math.ceil((w.min * mhz) / 1000 - 1e-9), hi = Math.floor((w.max * mhz) / 1000 + 1e-9)
  const exact = [(w.min * mhz) / 1000, (w.max * mhz) / 1000]
  const view = Math.max(8, Math.ceil(exact[1] * 1.25) + 2)
  const feasible: number[] = []
  for (let g = Math.max(0, lo); g <= hi; g++) if (inG(g)) feasible.push(g)
  const verdict = lo > hi ? 'empty' : feasible.length ? 'ok' : 'lattice'
  const X = (c: number) => 20 + (c / view) * 560
  const ticks = view <= 40 ? Array.from({length: view + 1}, (_, k) => k) : []
  return <div className="panel">
    <h3 className="panel-title">Quantization and L2 <span>computed in your browser</span></h3>
    <div className="seg" role="tablist" aria-label="Timing window">
      {WINDOWS.map(x => <button key={x.id} role="tab" aria-selected={x.id === w.id} className={x.id === w.id ? 'on' : ''} onClick={() => setW(x)}>{x.label}</button>)}
    </div>
    <label className="slider"><span>clock f = <b>{mhz} MHz</b></span>
      <input type="range" min={1} max={100} value={mhz} onChange={e => setMhz(+e.target.value)} aria-label="Clock frequency in MHz"/></label>
    <svg viewBox="0 0 600 120" className="lattice" role="img" aria-label={`Window ${w.min} to ${w.max} ns at ${mhz} MHz is cycles ${lo} to ${hi}`}>
      <rect className="win-exact" x={X(exact[0])} y={22} width={Math.max(1.5, X(exact[1]) - X(exact[0]))} height={52}/>
      {lo <= hi && <rect className="win-int" x={X(lo) - 3} y={30} width={X(hi) - X(lo) + 6} height={36}/>}
      <line x1={20} x2={580} y1={48} y2={48} className="axis"/>
      {ticks.map(k => <g key={k} transform={`translate(${X(k)},48)`} className={'lat' + (inG(k) ? '' : ' miss') + (feasible.includes(k) ? ' hit' : '')}>
        <circle r={k <= 3 ? 4.5 : 3.2}/>{(k <= 6 || k % 5 === 0) && <text y={26} textAnchor="middle">{k}</text>}
      </g>)}
      {!ticks.length && <text x={300} y={100} textAnchor="middle" className="note">every integer ≥ 4 is achievable; window shown to scale</text>}
    </svg>
    <div className="readout">
      <Tex>{`[\\lceil ${w.min}\\,\\text{ns}\\cdot f\\rceil,\\ \\lfloor ${w.max}\\,\\text{ns}\\cdot f\\rfloor] = [${lo},\\ ${hi}]`}</Tex>
      <p className={'verdict ' + verdict}>{verdict === 'empty' ? 'The integer window is empty. No MORPH program can place this gap at this clock: the request is impossible for the ISA, not for one template.'
        : verdict === 'lattice' ? 'The window only holds gaps of 1 or 3 cycles, which T2 excludes in fault-free execution.'
        : `Achievable gaps in the window: ${feasible.length > 6 ? feasible.slice(0, 3).join(', ') + ', …, ' + feasible[feasible.length - 1] : feasible.join(', ')}. L2 is necessary, not sufficient: a given template may still fail.`}</p>
    </div>
  </div>
}

/** Animated: each WAIT parameter moves from 0 to the certified value; every gap is the certificate's own affine expression. */
function Sweep() {
  const [pid, setPid] = useState(postfreeze[0].id)
  const p = postfreeze.find(x => x.id === pid)!
  const cert = p.certificate!
  const [u, setU] = useState(1)
  const raf = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setU(1); return }
    let t0 = performance.now(), visible = true
    const el = document.getElementById('sweep')
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    if (el) io.observe(el)
    const loop = (now: number) => {
      if (visible) {
        const s = ((now - t0) / 1000) % 7
        setU(s < 4.5 ? Math.min(1, s / 4) : 1)
      } else t0 = now
      raf.current = requestAnimationFrame(loop)
    }
    raf.current = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf.current); io.disconnect() }
  }, [pid])
  const a = Object.fromEntries(Object.entries(cert.assignment).map(([k, v]) => [k, Math.round(v * u)]))
  const rows = cert.checks.filter(c => c.gap.includes('p:'))
  return <div className="panel" id="sweep">
    <h3 className="panel-title">Feasible solutions entering their windows <span>gap expressions from the certificate</span></h3>
    <div className="seg" role="tablist" aria-label="Protocol">
      {postfreeze.map(x => <button key={x.id} role="tab" aria-selected={x.id === pid} className={x.id === pid ? 'on' : ''} onClick={() => setPid(x.id)}>{x.short}</button>)}
    </div>
    <p className="fine mono">{Object.entries(a).map(([k, v]) => `${k} = ${v}`).join('   ')}</p>
    <div className="sweep-rows">
      {rows.map((c, k) => {
        const g = evalGap(c.gap, a)!
        const [wl, wh] = c.window
        const lo = Math.min(wl, evalGap(c.gap, Object.fromEntries(cert.parameters.map(q => [q, 0])))!) - 4
        const hi = Math.max(wh, c.gap_range[1]) + (wh - wl) * 0.6 + 4
        const X = (v: number) => ((v - lo) / (hi - lo)) * 100
        const inside = g >= wl && g <= wh
        return <div className="sweep-row" key={k}>
          <code>{c.constraint}</code>
          <div className="track">
            <span className="band" style={{left: X(wl) + '%', width: X(wh) - X(wl) + '%'}}/>
            {c.target !== null && <span className="target" style={{left: X(c.target) + '%'}}/>}
            <span className={'dot' + (inside ? ' in' : '')} style={{left: Math.max(0, Math.min(100, X(g))) + '%'}}/>
          </div>
          <span className="gapv">{c.gap} = <b>{g}</b></span>
        </div>
      })}
    </div>
    <p className="fine">Band: the window in cycles, rounded inwards. Tick: the nominal target. Dot: the gap for the current parameter
      values. The analyzer minimizes the total distance to the targets over the box [0, 255]<sup>p</sup> (L4).</p>
  </div>
}

/** T4 computed, not drawn: a three-word program run on the engine model with one rising input edge. */
/** Level on the pin during model cycle c: it is the value sampled by the edge that ends cycle c (trace index c). */
export const levelDuring = (t: Trace, c: number) => t.input[c]
/** First cycle during which pin 0 shows 1 (the s of T4). */
export function edgeCycle(t: Trace) { let c = 1; while (c < t.length && levelDuring(t, c) === 0) c++; return c }

function EdgeLatency() {
  const rows = useMemo(() => {
    const words = [0x4001, 0x1101, 0x0000] // EDGE 0, RISE, FOREVER · DRIVE 1, 1 · HALT
    const t = runTrace(words, [[0, 0], [7, 1]], 24, 2)
    return {t, s: edgeCycle(t), n: Math.min(t.length, edgeCycle(t) + 7)}
  }, [])
  const {t, s, n} = rows
  const cols = Array.from({length: n - (s - 3)}, (_, k) => s - 3 + k)
  return <div className="panel">
    <h3 className="panel-title">Edge latency T4 <span>run on the engine model in your browser</span></h3>
    <p className="fine mono">EDGE 0, RISE, FOREVER · DRIVE 1, 1 · HALT — the input shows the new level from cycle s = {s}</p>
    <div className="t4" role="table" aria-label="Cycle-by-cycle registers around an input edge">
      <div role="row" className="t4-row head"><span role="columnheader">cycle</span>{cols.map(c => <span role="columnheader" key={c} className={c === s ? 's' : c === s + 4 ? 'x' : ''}>{c}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">uio_in[0]</span>{cols.map(c => <span role="cell" key={c}>{levelDuring(t, c)}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">state</span>{cols.map(c => <span role="cell" key={c} className={'ph ph' + t.phase[c - 1]}>{PHASES[t.phase[c - 1]].replace('_STATE', '').replace('EDGE_', 'E·')}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">uio_out[1]</span>{cols.map(c => <span role="cell" key={c}>{(t.oe[c - 1] >> 1) & 1 ? (t.out[c - 1] >> 1) & 1 : '–'}</span>)}</div>
    </div>
    <Tex block>{'X_{i+1} = s + 4'}</Tex>
    <p className="fine">The next execution step (EXEC of DRIVE) is at cycle {t.execCycles[1]} = s + {t.execCycles[1] - s}. The level present in cycle s is
      sampled at the clock edge that ends it; two synchronizer stages, the edge comparison and a fetch follow.
      T4 is proved on the RTL for every input and program; this run is one instance computed in your browser.</p>
  </div>
}

function Infeasible() {
  const cert = postfreeze.find(p => p.id === 'manchester_exact_1mbps')!.certificate!
  const exprs = [...new Set(cert.checks.map(c => c.gap))]
  const [mhz, setMhz] = useState(50)
  const lo = Math.ceil(47.5 * mhz / 1000 - 1e-9), hi = Math.floor(52.5 * mhz / 1000 + 1e-9)
  const reach = exprs.map(e => [evalGap(e, {h: 0, hb: 0})!, evalGap(e, {h: 255, hb: 255})!])
  const isa = lo > hi || ![...Array(Math.max(0, hi - lo + 1))].some((_, k) => inG(lo + k))
  const tpl = !isa && reach.some(([a, b]) => b < lo || a > hi)
  return <div className="panel">
    <h3 className="panel-title">An impossible request, and a merely unsolved one <span>10 Mb/s Manchester, ±5 %</span></h3>
    <label className="slider"><span>clock f = <b>{mhz} MHz</b></span>
      <input type="range" min={10} max={100} value={mhz} onChange={e => setMhz(+e.target.value)} aria-label="Clock frequency in MHz"/></label>
    <ul className="facts">
      <li>window: <Tex>{`[\\lceil 47.5\\,\\text{ns}\\cdot f\\rceil,\\lfloor 52.5\\,\\text{ns}\\cdot f\\rfloor]=[${lo},${hi}]`}</Tex></li>
      {exprs.map((e, k) => <li key={e}>template gap <code>{e}</code> ranges over [{reach[k][0]}, {reach[k][1]}]</li>)}
    </ul>
    <p className={'verdict ' + (isa ? 'empty' : tpl ? 'lattice' : 'ok')}>
      {isa ? 'Architectural: the window contains no achievable gap (L2). No program of any shape meets it at this clock.'
        : tpl ? 'Template-relative: achievable gaps exist, but this template cannot produce them. Another program shape might.'
        : 'Both the ISA and this template can meet the window at this clock.'}</p>
    <p className="fine">At 50 MHz the analyzer reports <code>INFEASIBLE</code> with core
      “HALF_BIT: gap ranges over [6, 261] … but the window is [3, 2]”, re-checked by enumeration. In the benchmark the ISA itself is the reason at 16 of 18 clocks; at 40 and 100 MHz it is this template.
      Source: <a href={blob('benchmark_results.csv')}>benchmark_results.csv</a>.</p>
  </div>
}

export function Mathematics() {
  return <Chapter id="mathematics" n={3} title="The mathematics" wide
    lede={<>The cost model turns time into arithmetic. Every pin event on every control path happens at an exact affine function of the WAIT parameters, so meeting a datasheet window becomes an integer feasibility problem.</>}>
    <div className="math-head">
      <Tex block>{'X_m \\;=\\; 2+\\sum_{i<m} c_i \\;=\\; \\mathbf a_m^{\\top}\\mathbf x+\\mathbf b_m^{\\top}\\mathbf k+c_m,\\qquad \\mathbf x\\in[0,255]^p'}</Tex>
      <Tex block>{'G=\\{2\\}\\cup\\{4,5,6,\\dots\\}\\qquad G\\cap[\\lceil t_{\\min}f\\rceil,\\lfloor t_{\\max}f\\rfloor]\\neq\\varnothing'}</Tex>
    </div>
    <div className="math-grid">
      <Quantization/>
      <Sweep/>
      <EdgeLatency/>
      <Infeasible/>
    </div>
    <p className="fine">T1–T5 and L1–L4 are this project's labels. T1, T3, T4, T5 and the absence of gaps 1 and 3 are proved on the RTL; the other statements are paper proofs from them.
      All five theorems assume fault-free execution where stated: an EDGE timeout can release pins 3 cycles after the previous change. Full statements: <a href={blob('MATHEMATICAL_MODEL.md')}>MATHEMATICAL_MODEL.md</a>.</p>
  </Chapter>
}

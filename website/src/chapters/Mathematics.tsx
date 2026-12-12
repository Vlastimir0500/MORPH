import {useMemo, useState} from 'react'
import {blob, evalGap, postfreeze, type Program} from '../data'
import {sim, useSim} from '../sim/clock'
import {type Trace, runTrace} from '../sim/trace'
import {PHASES} from '../sim/engine'
import {Choice, LiveWindows, ProgramChoice, Tex} from '../ui/Machine'
import {Timeline} from '../ui/Timeline'
import {Chapter} from './Chapter'

const inG = (g: number) => g === 2 || g >= 4

/** Windows taken from the certificates' specs (ns), plus the 10 Mb/s request the analyzer rejects. */
const WINDOWS = [
  {id: 'ws-t0h', label: 'WS2812B T0H', min: 250, max: 550},
  {id: 'dmx-bit', label: 'DMX512 bit', min: 3920, max: 4080},
  {id: 'man1', label: 'Manchester 1 Mb/s', min: 475, max: 525},
  {id: 'man10', label: 'Manchester 10 Mb/s', min: 47.5, max: 52.5},
]

function Quantization() {
  const [id, setId] = useState('man10')
  const w = WINDOWS.find(x => x.id === id)!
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
    <h3 className="panel-title">From nanoseconds to cycles</h3>
    <Choice label="Timing window" value={id} options={WINDOWS.map(x => [x.id, x.label])} onChange={setId}/>
    <label className="slider"><span>clock f = <b>{mhz} MHz</b></span>
      <input type="range" min={1} max={100} value={mhz} onChange={e => setMhz(+e.target.value)} aria-label="Clock frequency in MHz"/></label>
    <svg viewBox="0 0 600 96" className="lattice" role="img" aria-label={`Window ${w.min} to ${w.max} ns at ${mhz} MHz is cycles ${lo} to ${hi}`}>
      <rect className="win-exact" x={X(exact[0])} y={14} width={Math.max(1.5, X(exact[1]) - X(exact[0]))} height={52}/>
      {lo <= hi && <rect className="win-int" x={X(lo) - 3} y={22} width={X(hi) - X(lo) + 6} height={36}/>}
      <line x1={20} x2={580} y1={40} y2={40} className="axis"/>
      {ticks.map(k => <g key={k} transform={`translate(${X(k)},40)`} className={'lat' + (inG(k) ? '' : ' miss') + (feasible.includes(k) ? ' hit' : '')}>
        <circle r={k <= 3 ? 4.5 : 3.2}/>{(k <= 6 || k % 5 === 0) && <text y={42} textAnchor="middle">{k}</text>}
      </g>)}
      {!ticks.length && <text x={300} y={88} textAnchor="middle" className="note">every whole number of cycles from 4 up is achievable; window to scale</text>}
    </svg>
    <div className="readout">
      <Tex>{`[\\lceil ${w.min}\\,\\text{ns}\\cdot f\\rceil,\\ \\lfloor ${w.max}\\,\\text{ns}\\cdot f\\rfloor] = [${lo},\\ ${hi}]`}</Tex>
      <p className={'verdict ' + verdict}>{verdict === 'empty' ? 'No whole number of cycles fits. No MORPH program can place this gap at this clock: the request is impossible for the ISA, not for one template.'
        : verdict === 'lattice' ? 'The window only holds gaps of 1 or 3 cycles, which T2 excludes in fault-free execution.'
        : `Achievable gaps in the window: ${feasible.length > 6 ? feasible.slice(0, 3).join(', ') + ', …, ' + feasible[feasible.length - 1] : feasible.join(', ')}. This is necessary, not sufficient (L2): a given template may still fail.`}</p>
    </div>
  </div>
}

/** Level on the pin during model cycle c: it is the value sampled by the edge that ends cycle c (trace index c). */
export const levelDuring = (t: Trace, c: number) => t.input[c]
/** First cycle during which pin 0 shows 1 (the s of T4). */
export function edgeCycle(t: Trace) { let c = 1; while (c < t.length && levelDuring(t, c) === 0) c++; return c }

/** T4 computed, not drawn: a three-word program run on the engine model with one rising input edge. */
const EDGE_DEMO: Program = {
  id: 'edge-demo~custom', label: 'T4 · one input edge', short: 'T4 edge', kind: 'custom', source: '', sourcePath: '',
  words: [0x4001, 0x1101, 0x0000], // EDGE 0, RISE, FOREVER · DRIVE 1, 1 · HALT
  wordsSha256: '', inputs: [[0, 0], [7, 1]], cycles: 24, haltedAt: null,
  reference: {fingerprint: '', events: [], final: []}, hwComparedCycles: null, pins: [1], inputPins: [0],
}

function EdgeLatency() {
  const {t, s, cols} = useMemo(() => {
    const t = runTrace(EDGE_DEMO.words, EDGE_DEMO.inputs, EDGE_DEMO.cycles, 2), s = edgeCycle(t)
    return {t, s, cols: Array.from({length: Math.min(t.length, s + 7) - (s - 3)}, (_, k) => s - 3 + k)}
  }, [])
  const now = useSim(x => x.program.id === EDGE_DEMO.id ? x.cycle : -1)
  const at = (c: number) => c === now ? ' now' : ''
  return <div className="panel">
    <h3 className="panel-title">Four cycles from edge to action <span>T4</span></h3>
    <p className="small">A program waits for pin 0 to rise, then drives pin 1. The input shows the new level from cycle s = {s}; the next instruction
      executes at cycle {t.execCycles[1]}, always s + 4.</p>
    <div className="t4" role="table" tabIndex={0} aria-label="Cycle-by-cycle registers around an input edge">
      <div role="row" className="t4-row head"><span role="columnheader">cycle</span>{cols.map(c => <span role="columnheader" key={c} className={(c === s ? 's' : c === s + 4 ? 'x' : '') + at(c)}>{c}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">uio_in[0]</span>{cols.map(c => <span role="cell" key={c} className={at(c)}>{levelDuring(t, c)}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">state</span>{cols.map(c => <span role="cell" key={c} className={'ph ph' + t.phase[c - 1] + at(c)}>{PHASES[t.phase[c - 1]].replace('EDGE_WAIT', 'EDGE')}</span>)}</div>
      <div role="row" className="t4-row"><span role="rowheader">uio_out[1]</span>{cols.map(c => <span role="cell" key={c} className={at(c)}>{(t.oe[c - 1] >> 1) & 1 ? (t.out[c - 1] >> 1) & 1 : '–'}</span>)}</div>
    </div>
    <div className="row-buttons"><button className="btn ghost" onClick={() => { sim.loadProgram(EDGE_DEMO); sim.play(true) }}>Run this on the chip</button></div>
    <p className="fine">The level present in cycle s is sampled at the clock edge that ends it; two synchronizer stages, the edge comparison and a fetch follow.
      T4 is proved on the RTL for every input and program. This table is one instance, computed in your browser.</p>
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
    <h3 className="panel-title">Impossible, or only unsolved? <span>Manchester, 10 Mb/s ± 5 %</span></h3>
    <label className="slider"><span>clock f = <b>{mhz} MHz</b></span>
      <input type="range" min={10} max={100} value={mhz} onChange={e => setMhz(+e.target.value)} aria-label="Clock frequency for the 10 Mb/s request, in MHz"/></label>
    <ul className="facts">
      <li>window: <Tex>{`[\\lceil 47.5\\,\\text{ns}\\cdot f\\rceil,\\lfloor 52.5\\,\\text{ns}\\cdot f\\rfloor]=[${lo},${hi}]`}</Tex></li>
      {exprs.map((e, k) => <li key={e}>this template's gap <code>{e.replaceAll('p:', '')}</code> ranges over [{reach[k][0]}, {reach[k][1]}]</li>)}
    </ul>
    <p className={'verdict ' + (isa ? 'empty' : tpl ? 'lattice' : 'ok')}>
      {isa ? 'Architectural: the window contains no achievable gap (L2). No program of any shape meets it at this clock.'
        : tpl ? 'Template-relative: achievable gaps exist, but this template cannot produce them. Another program shape might.'
        : 'Both the ISA and this template can meet the window at this clock.'}</p>
    <p className="fine">At 50 MHz the analyzer reports <code>INFEASIBLE</code> with the core “HALF_BIT: gap ranges over [6, 261] … but the window is [3, 2]”,
      re-checked by enumeration. In the benchmark the ISA itself is the reason at 16 of 18 clocks; at 40 and 100 MHz it is this template
      (<a href={blob('benchmark_results.csv')}>benchmark_results.csv</a>).</p>
  </div>
}

export function Mathematics() {
  return <Chapter id="mathematics" n={3} title="Time as arithmetic" wide
    lede="Every pin event on every control path happens at an exact affine function of the WAIT parameters. Meeting a datasheet window becomes an integer problem, and the running program shows the answer.">
    <div className="math-head">
      <Tex block>{'X_m \\;=\\; 2+\\sum_{i<m} c_i \\;=\\; \\mathbf a_m^{\\top}\\mathbf x+\\mathbf b_m^{\\top}\\mathbf k+c_m,\\qquad \\mathbf x\\in[0,255]^p'}</Tex>
      <Tex block>{'G=\\{2\\}\\cup\\{4,5,6,\\dots\\}\\qquad G\\cap[\\lceil t_{\\min}f\\rceil,\\lfloor t_{\\max}f\\rfloor]\\neq\\varnothing'}</Tex>
    </div>
    <div className="math-grid">
      <div className="panel span2">
        <h3 className="panel-title">Windows filling as the program runs <span>gap pairs from the certificate checker</span></h3>
        <ProgramChoice label="Protocol"/>
        <div className="live-split"><Timeline/><LiveWindows/></div>
        <p className="fine">Each row is one constraint of the timing certificate. The band is its window in whole cycles, the tick its target. The dot is the gap
          being measured in the running program; it must come to rest inside the band. At the right, gaps finished out of those in the whole run.</p>
      </div>
      <Quantization/>
      <EdgeLatency/>
      <Infeasible/>
      <div className="panel">
        <h3 className="panel-title">What is proved, and how</h3>
        <dl className="kv">
          <div><dt>on the RTL</dt><dd>T1 step cost, T3 reset, T4 edge latency, T5 bounded waits, and the absence of gaps of 1 and 3 cycles (T2)</dd></div>
          <div><dt>on paper, from those</dt><dd>L1 exact event times, L2 the window test, L3 determinism, L4 optimal synthesis, and that every other gap occurs (T2)</dd></div>
          <div><dt>assumed</dt><dd>fault-free execution where stated: an EDGE timeout can release pins 3 cycles after the previous change</dd></div>
        </dl>
        <p className="fine">T1–T5 and L1–L4 are this project's labels. Full statements: <a href={blob('MATHEMATICAL_MODEL.md')}>MATHEMATICAL_MODEL.md</a>.</p>
      </div>
    </div>
  </Chapter>
}

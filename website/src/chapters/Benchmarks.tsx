import {useState} from 'react'
import {bench, blob, formal, postfreeze} from '../data'
import {sim, useSim} from '../sim/clock'
import {Chapter} from './Chapter'

const SUBJECT_TO_ID: Record<string, string> = {
  'WS2812B (2 LEDs)': 'ws2812b_2led', 'DMX512 (6 slots)': 'dmx512_5ch', '1-Wire READ ROM': 'onewire_read_rom',
  'Manchester 1 Mb/s exact (1 B)': 'manchester_exact_1mbps', 'Manchester 1 Mb/s compact (4 B)': 'manchester_compact_1mbps',
}
const SUBJECTS = ['WS2812B (2 LEDs)', 'DMX512 (6 slots)', '1-Wire READ ROM', 'Manchester 1 Mb/s exact (1 B)', 'Manchester 1 Mb/s compact (4 B)', 'Manchester 10 Mb/s exact (1 B)']
const CLOCKS = [...new Set(bench.frontier.map(r => r.clock))].sort((a, b) => (a ?? 0) - (b ?? 0)) as number[]
const cell = (s: string, c: number) => bench.frontier.find(r => r.subject === s && r.clock === c)

function Heatmap({sel}: {sel: string}) {
  const [hover, setHover] = useState<{s: string; c: number} | null>(null)
  const h = hover ? cell(hover.s, hover.c) : null
  return <div className="panel span2">
    <h3 className="panel-title">Where the frozen ISA stops <span>6 templates × 18 clocks · every certificate re-checked</span></h3>
    <div className="heat" role="table" aria-label="Feasibility of each protocol template at each clock frequency">
      <div role="row" className="heat-row head"><span role="columnheader">MHz</span>{CLOCKS.map(c => <span role="columnheader" key={c} className={c === 50 ? 'now' : ''}>{c}</span>)}</div>
      {SUBJECTS.map(s => <div role="row" key={s} className={'heat-row' + (SUBJECT_TO_ID[s] === sel ? ' sel' : '')}>
        <span role="rowheader"><button onClick={() => SUBJECT_TO_ID[s] && sim.setProgram(SUBJECT_TO_ID[s])} disabled={!SUBJECT_TO_ID[s]}
          title={SUBJECT_TO_ID[s] ? 'load the 50 MHz image into the shared simulation' : 'no feasible image'}>{s}</button></span>
        {CLOCKS.map(c => { const r = cell(s, c)!; return <span role="cell" key={c} tabIndex={0}
          className={'hc ' + r.result + (c === 50 ? ' now' : '')}
          onMouseEnter={() => setHover({s, c})} onFocus={() => setHover({s, c})} onMouseLeave={() => setHover(null)}
          aria-label={`${s} at ${c} MHz: ${r.result}${r.words ? `, ${r.words} words` : ''}`}>{r.result === 'feasible' ? r.words : r.result === 'memory' ? '>64' : '×'}</span> })}
      </div>)}
    </div>
    <div className="heat-legend"><span className="hc feasible">n</span> feasible, words used <span className="hc timing">×</span> timing infeasible <span className="hc memory">&gt;64</span> exceeds memory
      <span className="heat-info">{h ? `${h.subject} at ${h.clock} MHz: ${h.result}${h.words ? ` · ${h.words} words` : ''}${h.error !== null ? ` · max error ${h.error} cycles (${h.errorNs} ns)` : ''}${h.core ? ` · core ${h.core}` : ''}` : 'hover or focus a cell'}</span></div>
  </div>
}

function MemoryChart({sel}: {sel: string}) {
  const W = 560, H = 230, L = 40, B = 30
  const x = (c: number) => L + (Math.log(c) / Math.log(100)) * (W - L - 10)
  const y = (w: number) => H - B - (w / 70) * (H - B - 10)
  return <div className="panel">
    <h3 className="panel-title">Program memory against clock <span>words of 64</span></h3>
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Words used by each feasible program at each clock">
      <line x1={L} x2={W - 10} y1={y(64)} y2={y(64)} className="limit"/><text x={W - 12} y={y(64) - 5} textAnchor="end" className="lbl">64-word memory</text>
      {[1, 2, 5, 10, 20, 50, 100].map(c => <g key={c}><line x1={x(c)} x2={x(c)} y1={10} y2={H - B} className="grid"/><text x={x(c)} y={H - 12} textAnchor="middle" className="lbl">{c}</text></g>)}
      {[0, 16, 32, 48].map(w => <text key={w} x={L - 6} y={y(w) + 4} textAnchor="end" className="lbl">{w}</text>)}
      {SUBJECTS.slice(0, 5).map(s => {
        const pts = CLOCKS.map(c => cell(s, c)!).filter(r => r.words !== null && r.result !== 'timing')
        const on = SUBJECT_TO_ID[s] === sel
        return <g key={s} className={'series' + (on ? ' on' : '')}>
          <polyline points={pts.map(r => `${x(r.clock!)},${y(Math.min(70, r.words!))}`).join(' ')}/>
          {pts.map(r => <circle key={r.clock} cx={x(r.clock!)} cy={y(Math.min(70, r.words!))} r={r.result === 'memory' ? 4 : 2.6} className={r.result}/>)}
        </g>
      })}
      <text x={W / 2} y={H - 0} textAnchor="middle" className="lbl">clock (MHz, log)</text>
    </svg>
    <p className="fine">Faster clocks need longer delays in cycles, so delay loops grow. DMX512 overflows from 66 MHz, 1-Wire above 66 MHz.</p>
  </div>
}

function ErrorChart({sel}: {sel: string}) {
  const rows = SUBJECTS.slice(0, 5).map(s => cell(s, 50)!)
  return <div className="panel">
    <h3 className="panel-title">Timing error at 50 MHz <span>largest distance from a datasheet target</span></h3>
    <ul className="bars">{rows.map(r => <li key={r.subject} className={SUBJECT_TO_ID[r.subject] === sel ? 'on' : ''}>
      <span>{r.subject}</span><i style={{width: `${Math.max(1.5, (r.error ?? 0) / 4 * 100)}%`}}/><b>{r.error} cycle{r.error === 1 ? '' : 's'} · {r.errorNs} ns</b></li>)}</ul>
    <p className="fine">Every gap is inside its window in all five; the error is only the distance from the nominal target.</p>
  </div>
}

function Audit() {
  const rows = bench.audit.filter(r => r.gaps)
  const x = (g: number) => 150 + (Math.log(g) / Math.log(1000)) * 400
  return <div className="panel span2">
    <h3 className="panel-title">Static audit of the shipped firmware <span>every pin-event gap on every path</span></h3>
    <svg viewBox="0 0 570 220" className="chart" role="img" aria-label="Gaps between pin events in the shipped firmware; none is 1 or 3 cycles">
      <rect x={x(0.85)} width={x(1.15) - x(0.85)} y={4} height={196} className="forbid"/><rect x={x(2.8)} width={x(3.2) - x(2.8)} y={4} height={196} className="forbid"/>
      <text x={x(1)} y={214} textAnchor="middle" className="lbl">1</text><text x={x(3)} y={214} textAnchor="middle" className="lbl">3</text>
      {[2, 10, 100, 1000].map(g => <text key={g} x={x(g)} y={214} textAnchor="middle" className="lbl">{g}</text>)}
      {rows.map((r, k) => <g key={r.subject} transform={`translate(0,${14 + k * 20})`}>
        <text x={144} y={4} textAnchor="end" className="lbl">{r.subject.replace('.morph', '').replace('v2_', '')}</text>
        {r.gaps.split(' ').map(t => { const [g, n] = t.split('x').map(Number); return <circle key={t} cx={x(g)} cy={0} r={2 + Math.min(6, Math.sqrt(n))} className="gapdot"><title>{`gap ${g} cycles × ${n}`}</title></circle> })}
      </g>)}
    </svg>
    <p className="fine">Bands mark gaps of 1 and 3 cycles, which T2 forbids in fault-free execution: none occurs. UART TX has a bit of exactly 436 cycles, 114,679 baud at 50 MHz (−0.45 %).</p>
  </div>
}

export function Benchmarks() {
  const sel = useSim(s => s.program.id.replace(/~custom$/, ''))
  const hw = postfreeze.reduce((a, p) => a + (p.hwComparedCycles ?? 0), 0)
  return <Chapter id="benchmarks" n={9} title="Benchmarks" wide
    lede={<>All values are rows of <a href={blob('benchmark_results.csv')}>benchmark_results.csv</a>, which <code>scripts/morph_benchmarks.py</code> regenerates byte for byte; CI checks it. Selecting a protocol here loads it into the shared simulation.</>}>
    <div className="bench-grid">
      <Heatmap sel={sel}/>
      <MemoryChart sel={sel}/>
      <ErrorChart sel={sel}/>
      <Audit/>
      <div className="panel span2 results">
        {[['1,409', 'Python tests passing'], [`${formal.theorems + formal.lemmas}`, 'formal assertions proved'], [`${formal.covers.length}`, 'covers reached'],
          [`${formal.controls.length}`, 'negative controls refuted'], ['8 / 8', 'analyzer mutants detected'], [hw.toLocaleString('en'), 'netlist cycles ≡ model'],
          ['108', 'frontier certificates re-checked'], ['0', 'DRC · LVS · antenna violations']].map(([v, k]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}
      </div>
    </div>
    <p className="fine">No figure here compares MORPH's speed with other devices: the systems in the next chapter are compared by published features only.</p>
  </Chapter>
}

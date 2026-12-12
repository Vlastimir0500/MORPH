import {useEffect, useRef} from 'react'
import {blob, programs, replay} from '../data'
import {sim, traceOf, useSim} from '../sim/clock'
import {hex} from '../sim/engine'
import {captureRecords, recordIndex, replayOrigin} from '../sim/state'
import {Listing} from '../ui/Machine'
import {Chapter} from './Chapter'

const trace = traceOf(programs.find(p => p.id === 'replay')!).trace
const captured = captureRecords.map((r, k) => [recordIndex(trace, k), r.levels & 1])
const driven = trace.events.filter(([, oe]) => oe & 1).map(([i, , out]) => [i, out & 1])
const SPAN = trace.haltIndex + 3
const X = (i: number) => 112 + i / SPAN * 480

/** Both waveforms on the cycle axis of the running replay program. */
function Overlay() {
  const head = useRef<SVGGElement>(null), clip = useRef<SVGRectElement>(null)
  useEffect(() => sim.onFrame(s => {
    const on = s.program.id === 'replay', x = X(on ? Math.min(s.t, SPAN) : SPAN)
    head.current?.setAttribute('transform', `translate(${x.toFixed(1)},0)`); head.current?.setAttribute('opacity', on ? '1' : '0')
    clip.current?.setAttribute('width', x.toFixed(1))
  }), [])
  const path = (edges: number[][], hi: number, lo: number) => edges.reduce((d, [i, v]) => d + `H${X(i).toFixed(1)}V${v ? hi : lo}`, `M${X(0)} ${lo}`) + `H${X(SPAN)}`
  const gap = (a: number, b: number, y: number) => <g key={a} className="gap"><path d={`M${X(a)} ${y - 4}v8M${X(a)} ${y}H${X(b)}M${X(b)} ${y - 4}v8`}/>
    <text x={(X(a) + X(b)) / 2} y={y - 5} textAnchor="middle">{b - a}</text></g>
  return <svg viewBox="0 0 600 150" className="replay-wave" role="img" aria-label="Captured and replayed edges on one cycle axis; both have gaps of 6 and 6 cycles">
    <defs><clipPath id="ran"><rect ref={clip} x={0} y={0} width={600} height={150}/></clipPath></defs>
    {Array.from({length: SPAN + 1}, (_, k) => <line key={k} x1={X(k)} x2={X(k)} y1={8} y2={142} className={'grid' + (k % 6 === replayOrigin(trace) % 6 ? ' major' : '')}/>)}
    <text x={0} y={36}>captured input</text><text x={0} y={122}>replayed output</text>
    <path d={path(captured, 16, 50)} className="cap ghost"/><path d={path(driven, 102, 136)} className="rep ghost"/>
    <g clipPath="url(#ran)"><path d={path(captured, 16, 50)} className="cap"/><path d={path(driven, 102, 136)} className="rep"/></g>
    {captured.slice(1).map(([b], k) => gap(captured[k][0], b, 78))}
    <g ref={head}><line y1={4} y2={146} className="cursor"/></g>
  </svg>
}

export function Replay() {
  const {on, n} = useSim(s => {
    const on = s.program.id === 'replay'
    return {on, n: on ? captureRecords.filter((_, k) => s.index >= recordIndex(s.trace, k)).length : captureRecords.length}
  })
  return <Chapter id="replay" n={6} title="Record an edge, play it back" tall
    lede="MORPH X records input changes on chip. The host compiles the record back into a program that reproduces the same relative timing. It replays edges; it does not infer protocols.">
    <div className="stack">
      <div className="panel">
        <h3 className="panel-title">Original and replay, aligned at the first edge <span>{on ? 'running on the chip now' : 'paused'}</span></h3>
        <Overlay/>
        {!on && <div className="row-buttons"><button className="btn" onClick={() => { sim.setProgram('replay'); sim.play(true) }}>Run the replay on the chip</button></div>}
        <p className="fine">Edge times relative to the first: captured {captured.map(([i]) => i - captured[0][0]).join(', ')}; replayed {driven.map(([i]) => i - driven[0][0]).join(', ')} cycles.
          Agreement is exact for this capture, on the reference model and in the repository's RTL test. The real recording precedes the replay; the two are overlaid here.
          This chapter runs its own program and hands the chip back when you leave.</p>
      </div>
      <div className="panel">
        <h3 className="panel-title">1 · Capture buffer <span>{n} of 8 records used</span></h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Capture records">
          <table className="mono-table"><thead><tr><th>slot</th><th>ticks</th><th>changed</th><th>levels</th><th>stored word</th></tr></thead>
            <tbody>{captureRecords.map((r, k) => <tr key={k} className={k < n ? 'on' : ''}>
              <td>{k}</td><td>{r.ticks}</td><td>{hex(r.changed, 2)}</td><td>{hex(r.levels, 2)}</td><td>{hex(r.word, 8)}</td></tr>)}</tbody></table>
        </div>
        <p className="fine">Each stored word lights on the die as it fills, in the capture-buffer flip-flops that would hold it. Read-back status 0x{hex(replay.capture.status, 2)}: {captureRecords.length} events, primed.</p>
      </div>
      <div className="two-up">
        <div className="panel">
          <h3 className="panel-title">2 · Relative timing</h3>
          <ul className="words big">{replay.ir.events.map((e, k) => <li key={k} className={k < n ? 'on' : ''}><i>+{e.cycle}</i>pin {replay.ir.pin} <span>→ {e.value}</span></li>)}</ul>
        </div>
        <div className="panel">
          <h3 className="panel-title">3 · Compiled program</h3>
          {on ? <Listing rows={7} label="Replay program listing"/> : <pre className="source">{replay.assembly.trim()}</pre>}
        </div>
      </div>
    </div>
    <p className="fine">Check on the model: first DRIVE at cycle {replay.verification.first_drive_model_cycle}, HALT at cycle {replay.verification.halt_model_cycle}, pin released before HALT.</p>
    <details className="limits"><summary>Limits of the replay tool</summary><ul>{replay.limits.map(l => <li key={l}>{l}</li>)}</ul>
      <p className="fine">The last item is the replay tool's own wording; an RTL test of replayed images now exists (<a href={blob('sim/test_morph_x_replay_rtl.py')}>sim/test_morph_x_replay_rtl.py</a>).</p></details>
  </Chapter>
}

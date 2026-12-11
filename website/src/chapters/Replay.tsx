import {useEffect, useMemo, useRef, useState} from 'react'
import {blob, replay} from '../data'
import {hex} from '../sim/engine'
import {runTrace} from '../sim/trace'
import {sim} from '../sim/clock'
import {stageBus} from '../scene/Stage'
import {Chapter} from './Chapter'

/** Capture record as stored by morph_x_trace_capture.sv: {ticks[15:0], changes[7:0], pin_sync[7:0]}. */
const records = replay.capture.slots.map(([levels, changed, lo, hi]) => ((hi << 24) | (lo << 16) | (changed << 8) | levels) >>> 0)

function Wave({edges, until, span, cls, offset = 0}: {edges: [number, number][]; until: number; span: number; cls: string; offset?: number}) {
  const X = (c: number) => 10 + ((c + offset) / span) * 580
  let d = `M${X(0)} 44`, lvl = 0
  for (const [c, v] of edges) { if (c > until) break; d += `H${X(c)}V${v ? 12 : 44}`; lvl = v }
  d += `H${X(Math.min(until, span))}`
  void lvl
  return <path d={d} className={cls}/>
}

export function Replay() {
  const t = useMemo(() => runTrace(replay.words, [[0, 0]], 64, 4), [])
  const drives = useMemo(() => t.events.filter(([, oe]) => oe & 1).map(([i, , out]) => [i + 1, out & 1] as [number, number]), [t])
  const captured: [number, number][] = replay.capture.slots.map(([lv, , lo, hi]) => [(hi << 8) | lo, lv & 1])
  const firstCap = captured[0][0], firstRep = drives[0][0]
  const span = 28
  const [now, setNow] = useState(span)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    let visible = false, raf = 0, t0 = performance.now()
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      stageBus.capture = visible ? records : null
    }, {threshold: 0.15})
    io.observe(el)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const loop = (ms: number) => {
      if (visible && !reduce && sim.playing) setNow(((ms - t0) / 1000 * 4) % (span + 6))
      else if (!visible) t0 = ms
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); io.disconnect(); stageBus.capture = null }
  }, [])
  const cur = Math.min(span, now)
  const lit = (c: number) => cur >= c
  return <Chapter id="replay" n={6} title="Capture and replay" tall
    lede="MORPH X records input changes on chip, and the host compiles them back into a program that reproduces the same relative timing. It replays edges; it does not infer protocols.">
    <div className="replay" ref={box}>
      <div className="panel span2">
        <h3 className="panel-title">Original and replayed waveform <span>aligned at the first edge · cycle {Math.floor(cur)}</span></h3>
        <svg viewBox="0 0 600 120" className="replay-wave" role="img" aria-label="Captured edges at timestamps 7, 13 and 19 and replayed edges 6 cycles apart, overlaid">
          {Array.from({length: span + 1}, (_, k) => <line key={k} x1={10 + k / span * 580} x2={10 + k / span * 580} y1={6} y2={104} className="grid"/>)}
          <g transform="translate(0,4)"><Wave edges={captured.map(([c, v]) => [c - firstCap + 2, v])} until={cur} span={span} cls="cap"/></g>
          <g transform="translate(0,54)"><Wave edges={drives.map(([c, v]) => [c - firstRep + 2, v])} until={cur} span={span} cls="rep"/></g>
          <text x={14} y={14} className="lbl">captured uio_in[0]</text><text x={14} y={64} className="lbl">replayed uio_out[0]</text>
          <line x1={10 + cur / span * 580} x2={10 + cur / span * 580} y1={2} y2={108} className="cursor"/>
        </svg>
        <p className="fine">Relative edge times: captured {captured.map(([c]) => c - firstCap).join(', ')} · replayed on the model {drives.map(([c]) => c - firstRep).join(', ')} cycles.
          Agreement is exact for this capture, in the reference model and in the repository's RTL test.</p>
      </div>
      <ol className="replay-steps">
        <li className={lit(2) ? 'on' : ''}><h4>Trace capture</h4>
          <p>status 0x{hex(replay.capture.status, 2)}: {records.length} events, primed</p>
          <table className="mono-table"><thead><tr><th>slot</th><th>ticks</th><th>changed</th><th>levels</th><th>record</th></tr></thead>
            <tbody>{replay.capture.slots.map(([lv, ch, lo, hi], k) => <tr key={k} className={lit(((hi << 8) | lo) - firstCap + 2) ? 'on' : ''}>
              <td>{k}</td><td>{(hi << 8) | lo}</td><td>{hex(ch, 2)}</td><td>{hex(lv, 2)}</td><td>{hex(records[k], 8)}</td></tr>)}</tbody></table>
          <p className="fine">On the die, the capture-buffer flip-flops of slots 0–2 hold these records; bits that are 1 are lit, at their real placement.</p>
        </li>
        <li className={lit(8) ? 'on' : ''}><h4>Temporal IR</h4>
          <pre>{replay.ir.events.map(e => `cycle ${String(e.cycle).padStart(2)} → ${e.value}`).join('\n')}</pre>
          <p className="fine">pin {replay.ir.pin} · relative timing only</p></li>
        <li className={lit(14) ? 'on' : ''}><h4>Replay compiler</h4>
          <pre>{replay.assembly.trim()}</pre></li>
        <li className={lit(20) ? 'on' : ''}><h4>Firmware and check</h4>
          <pre>{replay.words.map(w => hex(w)).join(' ')}</pre>
          <p className="fine">model: first DRIVE at cycle {replay.verification.first_drive_model_cycle}, HALT at {replay.verification.halt_model_cycle}, pin released before HALT.</p>
          <button className="btn ghost" onClick={() => { sim.setProgram('replay'); sim.play(true) }}>Run it in the shared simulation</button></li>
      </ol>
    </div>
    <details className="limits"><summary>Limits</summary><ul>{replay.limits.map(l => <li key={l}>{l}</li>)}</ul>
      <p className="fine">The last item is the replay tool's own wording; an RTL test of replayed images now exists (<a href={blob('sim/test_morph_x_replay_rtl.py')}>sim/test_morph_x_replay_rtl.py</a>).</p></details>
  </Chapter>
}

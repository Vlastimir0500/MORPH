import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {blob, evalGap, type Program} from '../data'
import {reducedMotion} from '../scene/Stage'
import {sim, useSim} from '../sim/clock'
import {decode, hex} from '../sim/engine'
import {ProgramChoice, usePostfreeze} from '../ui/Machine'
import {Chapter} from './Chapter'

const ns = (cycles: number) => (cycles * 20).toLocaleString('en')
const expr = (e: string) => e.replaceAll('p:', '')

/** Words around the program counter of the running image. */
function LiveWords({p}: {p: Program}) {
  const pc = useSim(s => s.program.id === p.id ? s.trace.pc[s.index] : 0)
  const from = Math.max(0, Math.min(p.words.length - 7, pc - 3))
  return <ul className="words">{p.words.slice(from, from + 7).map((w, k) => <li key={from + k} className={from + k === pc ? 'on' : ''}>
    <i>{String(from + k).padStart(2, '0')}</i>{hex(w)} <span>{decode(w).name}</span></li>)}</ul>
}

function Pipeline({p}: {p: Program}) {
  const c = p.certificate!
  const stages: [string, string, ReactNode][] = [
    ['Specification', 'datasheet windows, ns', <ul>{c.constraints.slice(0, 6).map(k => <li key={k.id}><code>{k.id}</code><span>{k.min_ns.toLocaleString('en')}–{k.max_ns.toLocaleString('en')}</span></li>)}</ul>],
    ['Constraints', `${c.paths} path${c.paths > 1 ? 's' : ''}, every instance`, <ul>{c.checks.slice(0, 5).map((k, i) => <li key={i}><code>{expr(k.gap)}</code><span>in [{k.window[0].toLocaleString('en')}, {k.window[1].toLocaleString('en')}]</span></li>)}</ul>],
    ['Synthesis', c.solver.replaceAll('_', ' ').toLowerCase(), <ul>{Object.entries(c.assignment).map(([k, v]) => <li key={k}><code>{k}</code><span>= {v}</span></li>)}</ul>],
    ['Firmware', `${p.words.length} of 64 words, running`, <LiveWords p={p}/>],
    ['Certificate', c.status.toLowerCase(), <ul><li>largest error <span>{c.maxError} cycle{c.maxError === 1 ? '' : 's'}</span></li><li>image <code>{c.programSha256.slice(0, 10)}</code></li></ul>],
    ['Checker', 'reference model, not the analyzer', <ul><li>re-assembled</li><li>re-executed</li><li>every gap measured again: <b>verified</b></li></ul>],
    ['Hardware', 'RTL and frozen netlist', <ul><li>both identical to the model, pin for pin</li><li><b>{(p.hwComparedCycles ?? 0).toLocaleString('en')}</b> cycles</li></ul>],
  ]
  return <ol className="pipeline" aria-label="From specification to execution" key={p.id}>
    {stages.map(([name, sub, body], i) => <li key={name} className="stage-card" style={{'--i': i} as React.CSSProperties}>
      <span className="pipe-n">{i + 1}</span>
      <h3>{name}</h3><p className="pipe-sub">{sub}</p>
      <div className="pipe-body">{body}</div>
    </li>)}
  </ol>
}

function Playground({p}: {p: Program}) {
  const c = p.certificate!
  const [a, setA] = useState<Record<string, number>>(c.assignment)
  const raf = useRef(0)
  const custom = useSim(s => s.program.kind === 'custom')
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const rows = useMemo(() => c.checks.map(k => {
    const g = evalGap(k.gap, a), [lo, hi] = k.window, aim = k.target ?? lo
    const scale = Math.min(hi * 1.2, Math.max(lo, aim) * 1.8)
    return {k, g, lo, hi, scale, ok: g !== null && g >= lo && g <= hi, err: g !== null && k.target !== null ? g - k.target : null}
  }), [a, c])
  const allOk = rows.every(r => r.ok)
  const maxErr = Math.max(0, ...rows.map(r => Math.abs(r.err ?? 0)))
  const isCert = Object.entries(c.assignment).every(([k, v]) => a[k] === v)
  const set = (next: Record<string, number>) => { cancelAnimationFrame(raf.current); setA(next) }
  const sweep = () => {
    cancelAnimationFrame(raf.current)
    if (reducedMotion()) { setA(c.assignment); return }
    const t0 = performance.now()
    const tick = (now: number) => {
      const u = Math.max(0, Math.min(1, (now - t0) / 2600)), e = 1 - (1 - u) ** 3
      setA(Object.fromEntries(Object.entries(c.assignment).map(([k, v]) => [k, Math.round(v * e)])))
      if (u < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  const load = () => {
    const words = [...p.words]
    for (const [param, slots] of Object.entries(p.slots ?? {})) for (const i of slots) words[i] = 0x3000 | a[param]
    sim.loadProgram({...p, id: `${p.id}~custom`, kind: 'custom', label: `${p.short} · your parameters`, words, cycles: p.cycles * 3, hwComparedCycles: null})
    sim.play(true)
  }
  return <div className="panel playground">
    <h3 className="panel-title">Choose the delays yourself <span>{p.label}</span></h3>
    <div className="params">
      {c.parameters.map(q => <label key={q} className="slider">
        <span><code>{q}</code> = <b>{a[q]}</b>{a[q] !== c.assignment[q] && <em> certificate: {c.assignment[q]}</em>}</span>
        <input type="range" min={c.domains[q][0]} max={c.domains[q][1]} value={a[q]} aria-label={`WAIT parameter ${q}`} onChange={e => set({...a, [q]: +e.target.value})}/>
      </label>)}
    </div>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Windows at the chosen delays">
      <table className="checks">
        <thead><tr><th>constraint</th><th>gap, cycles</th><th className="bandcol">window</th><th>ns</th><th><span className="sr-only">inside</span></th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={r.ok ? '' : 'bad'}>
          <td><code>{r.k.constraint}</code></td><td><code>{expr(r.k.gap)}</code>{/p:/.test(r.k.gap) && <> = <b>{r.g?.toLocaleString('en')}</b></>}</td>
          <td className="bandcol"><span className="track mini" title={`${r.lo}–${r.hi} cycles`}>
            <span className="band" style={{left: r.lo / r.scale * 100 + '%', width: Math.min(100, r.hi / r.scale * 100) - r.lo / r.scale * 100 + '%'}}/>
            {r.k.target !== null && <span className="target" style={{left: r.k.target / r.scale * 100 + '%'}}/>}
            <span className="dot" style={{left: Math.min(100, (r.g ?? 0) / r.scale * 100) + '%'}}/></span></td>
          <td>{r.g === null ? '—' : ns(r.g)}</td><td>{r.ok ? '✓' : '✗'}</td></tr>)}</tbody>
      </table>
    </div>
    <p className={'verdict ' + (allOk ? 'ok' : 'lattice')} role="status">{allOk
      ? `Every window holds${isCert ? '. This is the certified assignment' : `; largest distance from a target: ${maxErr} cycle${maxErr === 1 ? '' : 's'}`}.`
      : 'At least one window is violated; the analyzer would not emit this image.'}</p>
    <div className="row-buttons">
      <button className="btn" onClick={load} disabled={Boolean(p.slaveLow)}>Run these delays on the chip</button>
      <button className="btn ghost" onClick={sweep}>Sweep from 0 to the solution</button>
      {(custom || !isCert) && <button className="btn ghost" onClick={() => { set(c.assignment); sim.setProgram(p.id) }}>Back to the certified image</button>}
    </div>
    <p className="fine">Gaps are the certificate's affine expressions (L1), exact for this template. “Run” rewrites the WAIT immediates of the certified image
      and executes it on the engine model in your browser; only the certified image was checked by the analyzer and run on the RTL and the netlist.
      {p.slaveLow && ' For 1-Wire the line depends on a reactive slave model that runs only in Python, so your values cannot be executed here.'}</p>
  </div>
}

export function Analyzer() {
  const p = usePostfreeze()
  return <Chapter id="analyzer" n={4} title="The temporal analyzer" wide
    lede={<><code>morph_temporal.py</code> enumerates every control path, computes the exact time of each pin event, solves for the WAIT constants
      and writes a certificate that an independent checker validates again on the reference model.</>}>
    <ProgramChoice label="Protocol" big/>
    <Pipeline p={p}/>
    <div className="analyzer-grid">
      <Playground key={p.id} p={p}/>
      <div className="panel">
        <h3 className="panel-title">Template <span><a href={blob(p.templatePath!)}>{p.templatePath}</a></span></h3>
        <pre className="source fill" tabIndex={0} role="region" aria-label="Template source">{p.template}</pre>
      </div>
    </div>
    <p className="fine">Three outcomes are possible: FEASIBLE with an optimal or best-found assignment; INFEASIBLE with a minimal set of conflicting
      windows, re-checked by enumeration; or UNDECIDED when the node budget runs out, which is never reported as a proof.
      Certificate: <a href={blob(p.certificate!.path)}>{p.certificate!.path}</a>.</p>
  </Chapter>
}

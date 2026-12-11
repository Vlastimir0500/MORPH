import {useMemo, useState} from 'react'
import {blob, evalGap, postfreeze, type Program} from '../data'
import {sim, useSim} from '../sim/clock'
import {hex} from '../sim/engine'
import {Chapter} from './Chapter'

const ns = (cycles: number) => (cycles * 20).toLocaleString('en')

function Pipeline({p}: {p: Program}) {
  const c = p.certificate!
  const stages: [string, string, React.ReactNode][] = [
    ['Spec', 'datasheet windows, ns', <ul>{c.constraints.slice(0, 5).map(k => <li key={k.id}><code>{k.id}</code> {k.min_ns.toLocaleString('en')}–{k.max_ns.toLocaleString('en')}{k.target_ns !== undefined && <> · {k.target_ns.toLocaleString('en')}</>}</li>)}</ul>],
    ['Constraints', 'every path, every instance', <ul>{c.checks.slice(0, 5).map((k, i) => <li key={i}><code>{k.gap}</code> ∈ [{k.window[0]}, {k.window[1]}]</li>)}</ul>],
    ['Integer synthesis', c.solver.replace('_', ' ').toLowerCase(), <ul>{Object.entries(c.assignment).map(([k, v]) => <li key={k}><code>{k}</code> = {v}</li>)}</ul>],
    ['Firmware', `${p.words.length} / 64 words`, <pre>{p.words.slice(0, 6).map((w, i) => `${String(i).padStart(2, '0')} ${hex(w)}`).join('\n')}{'\n…'}</pre>],
    ['Certificate', 'morph-temporal-certificate/1', <ul><li>status <b>{c.status}</b></li><li>max error {c.maxError} cycle{c.maxError === 1 ? '' : 's'}</li><li>image <code>{c.programSha256.slice(0, 12)}…</code></li></ul>],
    ['Independent check', 'reference model, not the analyzer', <ul><li>re-assembled from the template</li><li>executed on the cycle model</li><li>every gap re-measured: <b>verified</b></li></ul>],
    ['Hardware', 'RTL and signed-off netlist', <ul><li>RTL: identical</li><li>gate level: identical</li><li>{(p.hwComparedCycles ?? 0).toLocaleString('en')} cycles</li></ul>],
  ]
  return <ol className="pipeline" aria-label="From specification to execution">
    {stages.map(([name, sub, body], i) => <li key={name} style={{'--i': i} as React.CSSProperties}>
      <span className="pipe-n">{i + 1}</span>
      <h4>{name}</h4><p className="pipe-sub">{sub}</p>
      <div className="pipe-body">{body}</div>
      <span className="pipe-packet" aria-hidden/>
    </li>)}
  </ol>
}

function Playground({p}: {p: Program}) {
  const c = p.certificate!
  const [a, setA] = useState<Record<string, number>>(c.assignment)
  const current = useSim(s => s.program)
  const rows = useMemo(() => c.checks.map(k => {
    const g = evalGap(k.gap, a)
    return {k, g, ok: g !== null && g >= k.window[0] && g <= k.window[1], err: g !== null && k.target !== null ? g - k.target : null}
  }), [a, c])
  const allOk = rows.every(r => r.ok)
  const maxErr = Math.max(0, ...rows.map(r => Math.abs(r.err ?? 0)))
  const isCert = Object.entries(c.assignment).every(([k, v]) => a[k] === v)
  const load = () => {
    const words = [...p.words]
    for (const [param, slots] of Object.entries(p.slots ?? {})) for (const i of slots) words[i] = 0x3000 | a[param]
    sim.loadProgram({...p, id: `${p.id}~custom`, kind: 'custom', label: `${p.short} · your parameters`, words,
      cycles: p.cycles * 3, hwComparedCycles: null})
    sim.play(true)
  }
  return <div className="panel playground">
    <h3 className="panel-title">Parameter playground <span>{p.label}</span></h3>
    <div className="params">
      {c.parameters.map(q => <label key={q} className="slider">
        <span><code>{q}</code> = <b>{a[q]}</b>{a[q] !== c.assignment[q] && <em> (certificate: {c.assignment[q]})</em>}</span>
        <input type="range" min={c.domains[q][0]} max={c.domains[q][1]} value={a[q]} aria-label={`WAIT parameter ${q}`}
          onChange={e => setA({...a, [q]: +e.target.value})}/>
      </label>)}
    </div>
    <table className="checks">
      <thead><tr><th>constraint</th><th>gap (cycles)</th><th>window</th><th>target</th><th>gap · ns</th><th/></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className={r.ok ? '' : 'bad'}>
        <td><code>{r.k.constraint}</code></td><td><code>{r.k.gap}</code> = <b>{r.g}</b></td>
        <td>[{r.k.window[0].toLocaleString('en')}, {r.k.window[1].toLocaleString('en')}]</td><td>{r.k.target ?? '—'}</td>
        <td>{r.g === null ? '—' : ns(r.g)}</td><td>{r.ok ? '✓' : '✗'}</td></tr>)}</tbody>
    </table>
    <p className={'verdict ' + (allOk ? 'ok' : 'lattice')}>{allOk
      ? `Every window holds${isCert ? ' — this is the certified, optimal assignment' : `; largest distance from a target: ${maxErr} cycle${maxErr === 1 ? '' : 's'}`}.`
      : 'At least one window is violated; the analyzer would not emit this image.'}</p>
    <div className="row-buttons">
      <button className="btn" onClick={load} disabled={Boolean(p.slaveLow)}
        title={p.slaveLow ? 'needs the reactive 1-Wire slave model, which runs only in Python' : undefined}>Run these values in the shared simulation</button>
      <button className="btn ghost" onClick={() => { setA(c.assignment); sim.setProgram(p.id) }}>Back to the certified image</button>
    </div>
    <p className="fine">Gaps are the certificate's affine expressions (L1) evaluated in your browser; they are exact for this template. “Run” rewrites the
      WAIT immediates of the certified image at the slots the parameter occupies and executes it on the engine model. Only the certified image
      was checked by the analyzer and run on the RTL and netlist{current.kind === 'custom' ? '; the simulation is now running your values.' : '.'}
      {p.slaveLow && ' For 1-Wire the line depends on the reactive slave model, which runs only in Python, so only the expressions are evaluated here.'}</p>
  </div>
}

export function Analyzer() {
  const [pid, setPid] = useState(postfreeze[0].id)
  const p = postfreeze.find(x => x.id === pid)!
  return <Chapter id="analyzer" n={4} title="MORPH temporal analyzer" wide
    lede={<><code>morph_temporal.py</code> enumerates every control path, computes the exact time of each pin event, solves for the WAIT constants
      and writes a certificate that an independent checker re-validates on the reference model.</>}>
    <div className="seg big" role="tablist" aria-label="Example">
      {postfreeze.map(x => <button key={x.id} role="tab" aria-selected={x.id === pid} className={x.id === pid ? 'on' : ''} onClick={() => setPid(x.id)}>{x.short}</button>)}
    </div>
    <Pipeline p={p}/>
    <div className="analyzer-grid">
      <Playground key={p.id} p={p}/>
      <div className="panel">
        <h3 className="panel-title">Template <span><a href={blob(p.templatePath!)}>{p.templatePath}</a></span></h3>
        <pre className="source">{p.template}</pre>
      </div>
    </div>
    <p className="fine">Three outcomes are possible: FEASIBLE with an optimal or best-found assignment; INFEASIBLE with a minimal set of conflicting
      windows, re-checked by enumeration; or UNDECIDED when the node budget runs out, which is never reported as a proof.
      Certificate: <a href={blob(p.certificate!.path)}>{p.certificate!.path}</a>.</p>
  </Chapter>
}

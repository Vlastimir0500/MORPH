import {useState} from 'react'
import {blob, formal, meta, postfreeze, REPO} from '../data'
import {Tex} from '../ui/Machine'
import {Chapter} from './Chapter'

const THEOREMS = [
  {id: 'T1', name: 'Step cost', tex: 'X_{i+1}-X_i=\\begin{cases}n+2&\\texttt{WAIT}\\ n\\\\k_i+2,\\ 1\\le k_i\\ (\\le t\\text{ if } t\\neq0)&\\texttt{EDGE}\\\\2&\\text{otherwise}\\end{cases}',
    plain: 'Every instruction takes exactly 2 cycles, except WAIT n (n + 2) and EDGE (k + 2, with k bounded by a non-zero timeout).',
    assume: 'Reset in the first cycle; nothing else. Any of the 2¹⁰²⁴ program images and any input sequence.',
    limits: 'Says nothing about what an instruction computes, only how long it takes.', controls: ['wait_cost_off_by_one', 'unit_cost_is_one', 'edge_min_four']},
  {id: 'T2', name: 'Gap lattice', tex: 'G=\\{2\\}\\cup\\{4,5,6,\\dots\\}',
    plain: 'In fault-free execution two consecutive output changes are never 1 or 3 cycles apart (RTL-proved); every other gap ≥ 2 occurs (paper proof).',
    assume: 'Fault-free execution. An EDGE timeout can release pins 3 cycles after the previous change: the cover C_gap3_with_fault reaches it.',
    limits: 'The “every gap occurs” half is a paper proof; covers show gaps 2, 4 and 5 are reachable on the RTL.', controls: ['gap_two_impossible', 'gap_three_without_fault_hypothesis']},
  {id: 'T3', name: 'Reset completeness', tex: '\\mathrm{rst}\\lor\\mathrm{prog}\\;\\Rightarrow\\;\\sigma_{t+1}=\\sigma_0\\quad(\\text{program memory kept})',
    plain: 'One cycle of reset or program mode puts all 14 execution registers into fixed values. With L3 this makes a run a deterministic function of the image and the inputs, which is why a model check speaks about the hardware.',
    assume: 'None beyond the RTL.', limits: 'Covers the engine, not the trace-capture block or the wrapper.', controls: []},
  {id: 'T4', name: 'Edge latency', tex: 'X_{i+1}=s+4',
    plain: 'If an EDGE executes and the input first shows the awaited level in cycle s ≥ Xᵢ − 1, the next step is exactly 4 cycles later.',
    assume: 'The two-flop synchronizer is modelled as ideal registers; metastability is outside the proof.', limits: 'Logical latency only; no analogue timing.', controls: ['edge_latency_three']},
  {id: 'T5', name: 'Bounded progress', tex: '\\text{WAIT\\_STATE}\\le256,\\qquad \\text{EDGE\\_WAIT}\\le127\\ (t\\neq0)',
    plain: 'The engine leaves WAIT_STATE within 256 cycles of its execution step and a bounded EDGE_WAIT within 127.',
    assume: 'EDGE with timeout 0 waits forever by design and is excluded.', limits: 'Bounds a single instruction; a program can still loop forever.', controls: ['edge_timeout_bound_one_less']},
]

function KInduction() {
  return <svg viewBox="0 0 600 110" className="kind" role="img" aria-label="k-induction: a base case over the first 12 steps from reset and an inductive step over any 8 consecutive states">
    {Array.from({length: 26}, (_, k) => <circle key={k} cx={20 + k * 22.4} cy={52} r={6} className={k === 0 ? 'reset' : ''}/>)}
    <rect className="base" x={12} y={34} width={12 * 22.4} height={36} rx={4}/>
    <rect className="step" x={300} y={30} width={9 * 22.4} height={44} rx={4}/>
    <text x={14} y={24}>base case: all assertions hold on every path of 12 steps from reset</text>
    <text x={300} y={96}>induction: 8 good states ⇒ the next is good</text>
  </svg>
}

export function Verification() {
  const [sel, setSel] = useState(0)
  const T = THEOREMS[sel]
  const asserts = formal.assertions.filter(a => a.name.startsWith(T.id + '_'))
  const hw = postfreeze.reduce((a, p) => a + (p.hwComparedCycles ?? 0), 0)
  const badge = (wf: string) => `${REPO}/actions/workflows/${wf}/badge.svg?branch=competition%2Fmorph-x-final`
  return <Chapter id="verification" n={7} title="Formal verification" wide
    lede="Five timing theorems are proved by unbounded k-induction on the protected production RTL. The proof is about selected properties of the engine, not about the whole chip.">
    <div className="verif-grid">
      <div className="panel">
        <div className="seg" role="tablist" aria-label="Theorem">
          {THEOREMS.map((x, k) => <button key={x.id} role="tab" aria-selected={k === sel} className={k === sel ? 'on' : ''} onClick={() => setSel(k)}>{x.id} · {x.name}</button>)}
        </div>
        <Tex block>{T.tex}</Tex>
        <p>{T.plain}</p>
        <dl className="kv">
          <div><dt>assumptions</dt><dd>{T.assume}</dd></div>
          <div><dt>limits</dt><dd>{T.limits}</dd></div>
          <div><dt>refuted neighbours</dt><dd>{T.controls.length ? T.controls.map(c => <code key={c}>{c}</code>) : '—'}</dd></div>
        </dl>
        <h4 className="sub">SystemVerilog assertions <a href={blob(formal.propsPath)}>temporal_props.svh</a></h4>
        <ul className="sva">{asserts.map(a => <li key={a.name}><code className="nm">{a.name}</code><code>{a.expr}</code></li>)}</ul>
      </div>
      <div className="panel">
        <h3 className="panel-title">Proof structure <span>SymbiYosys · smtbmc · bitwuzla</span></h3>
        <KInduction/>
        <ul className="tally">
          <li><b>{formal.assertions.length}</b> assertions: {formal.theorems} theorem, {formal.lemmas} lemma — <em>PASS</em></li>
          <li><b>{formal.covers.length}</b> covers reached at steps 5–8: the theorems are not vacuous</li>
          <li><b>{formal.controls.length}</b> negative controls: false variants of the theorems, each refuted with a counterexample</li>
          <li><b>8 / 8</b> seeded analyzer mutants detected by the test suite</li>
          <li><b>1,062</b> analyzer ≡ reference-model tests, part of <b>1,409</b> passing Python tests</li>
          <li><b>2 / 2</b> earlier safety proofs (ABC PDR): output gating, fault releases every pin</li>
          <li><b>5 RTL + 5 gate-level</b> post-freeze runs, identical to the model for <b>{hw.toLocaleString('en')}</b> cycles</li>
          <li className="open">ABC PDR on T1–T5 did not complete; the k-induction proof is complete without it</li>
        </ul>
        <details><summary>Covers ({formal.covers.length})</summary><ul className="sva">{formal.covers.map(c => <li key={c.name}><code className="nm">{c.name}</code><code>{c.expr}</code></li>)}</ul></details>
        <details><summary>Negative controls ({formal.controls.length})</summary><ul className="sva">{formal.controls.map(c => <li key={c}><code className="nm">{c}</code></li>)}</ul></details>
        <div className="badges">
          <a href={`${REPO}/actions/workflows/morph-formal-qualification.yml?query=branch%3Acompetition%2Fmorph-x-final`}><img src={badge('morph-formal-qualification.yml')} alt="Formal qualification workflow status" height={20}/></a>
          <a href={`${REPO}/actions/workflows/morph-engineering.yml?query=branch%3Acompetition%2Fmorph-x-final`}><img src={badge('morph-engineering.yml')} alt="Engineering workflow status" height={20}/></a>
        </div>
      </div>
    </div>
    <div className="scope">
      <div><h4>Proved</h4><p>T1–T5 on <code>rtl/morph_engine_v2.sv</code> (sha256 <code>{meta.protected['rtl/morph_engine_v2.sv'].slice(0, 8)}…</code>), every program image, every input.</p></div>
      <div><h4>Tested</h4><p>Model ≡ RTL (Verilator, cycle by cycle); analyzer ≡ model; certified images on RTL and on the signed-off netlist (zero-delay gate level).</p></div>
      <div><h4>Not covered</h4><p>Metastability, analogue pins, the trace-capture block, formal equivalence of model, RTL and netlist, and soundness of the analyzer for all programs — each certificate is checked instead.</p></div>
    </div>
    <p className="fine">Run locally: <code>bash formal/temporal/run.sh</code>. Report: <a href={blob('FORMAL_VERIFICATION_REPORT.md')}>FORMAL_VERIFICATION_REPORT.md</a>.</p>
  </Chapter>
}

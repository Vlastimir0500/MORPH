import {blob, meta, REPO, tree} from '../data'
import {Chapter} from './Chapter'

const COMPARE: [string, string[]][] = [
  ['How timing is set', ['WAIT immediates', 'delay field + WAIT', 'instruction counting', 'timer configuration', 'timers in code', 'timing instructions']],
  ['Cycles per instruction', ['2 (WAIT n: n + 2)', '1', 'mostly 1', 'n/a (configured)', 'deterministic', 'fine-grained threads']],
  ['Program memory', ['64 × 16 bit', '32 per block', 'per-core RAM', 'n/a', 'per-tile RAM', 'core RAM']],
  ['Static timing analysis', ['exact, all paths', 'by inspection', 'hand counting', 'n/a', 'best / worst case', 'not found*']],
  ['Delay synthesis from ns windows', ['yes, certified', 'not found*', 'not found*', 'not found*', 'not found*', 'not found*']],
  ['Timing model proved on RTL', ['T1–T5, k-induction', 'not found*', 'not found*', 'not found*', 'not found*', 'not found*']],
  ['Data path', ['payload in image', 'FIFOs, DMA, side-set', '32-bit RISC', 'shifters + timers', 'multicore', 'RISC-V']],
  ['Available as silicon', ['no, not fabricated', 'yes', 'yes', 'yes', 'yes', 'research processor']],
]
const SYSTEMS: [string, string][] = [
  ['MORPH', ''], ['RP2040 PIO', 'https://docs.micropython.org/en/latest/rp2/tutorial/pio.html'],
  ['TI PRU-ICSS', 'https://software-dl.ti.com/processor-sdk-linux/esd/AM64X/10_01_10_04/exports/docs/common/PRU-ICSS/Overview.html'],
  ['NXP FlexIO', 'https://www.nxp.com/docs/en/application-note/AN12174.pdf'],
  ['XMOS + XTA', 'https://www.xmos.ai/download/XMOS-Timing-Analyzer-Manual(1_2).pdf'],
  ['FlexPRET', 'https://www2.eecs.berkeley.edu/Pubs/TechRpts/2013/EECS-2013-172.html'],
]

export function Research() {
  return <Chapter id="research" n={10} title="The case for fabrication" wide
    lede="The netlist was frozen first. Everything after that is software, and that software still turns datasheet numbers into protocols with certified timing, checked on that netlist. Where it cannot, it says why.">
    <div className="contrib">
      {[['Exact timing on every path', 'Each pin event gets an exact affine time over the delay parameters and symbolic edge latencies, not an interval or a simulation sample.'],
        ['Delays synthesized from nanoseconds', 'Datasheet windows go in; optimal WAIT constants and a two-sided certificate come out. Feasible results are re-executed; infeasible ones carry a minimal core checked by enumeration.'],
        ['A cost model proved on the signed-off RTL', 'T1–T5 by unbounded k-induction, with covers that show the theorems are not vacuous and false variants that are refuted.'],
        ['Evidence after the freeze', 'Five protocols designed after signoff, identical on the RTL and on the signed-off netlist for every compared cycle.'],
      ].map(([h, p], i) => <div key={h}><span>{i + 1}</span><h3>{h}</h3><p>{p}</p></div>)}
    </div>
    <p className="fine">These are claims of novelty scoped to the cited documentation: we did not find these features there, and we have not verified that the systems lack them.
      The synthesis problem is a decidable special case of parametric timing analysis (finite box, affine times); parametric timed automata in general are undecidable
      (<a href="https://cis.upenn.edu/~alur/Stoc93.html">Alur, Henzinger, Vardi, STOC 1993</a>).</p>

    <div className="panel compare-wrap">
      <h3 className="panel-title">A fair comparison <span>published features, nothing measured</span></h3>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Feature comparison"><table className="compare">
        <thead><tr><th><span className="sr-only">feature</span></th>{SYSTEMS.map(([n, u]) => <th key={n} className={n === 'MORPH' ? 'me' : ''}>{u ? <a href={u}>{n}</a> : n}</th>)}</tr></thead>
        <tbody>{COMPARE.map(([k, vals]) => <tr key={k}><th>{k}</th>{vals.map((v, i) => <td key={i} className={(i === 0 ? 'me ' : '') + (v.startsWith('not found') || v.startsWith('n/a') ? 'dim' : '')}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      <p className="fine">* not found in the cited documentation. The other engines are far more capable I/O processors, and they exist as silicon. FlexPRET: Zimmer, Broman, Shaver, Lee, RTAS 2014.
        More: <a href={blob('PRIOR_ART_COMPARISON.md')}>PRIOR_ART_COMPARISON.md</a>.</p>
    </div>

    <div className="two">
      <div className="panel">
        <h3 className="panel-title">Limitations</h3>
        <ul className="plain">
          <li>Not fabricated. Every number is simulation, proof or a signoff-tool result; power and Fmax are estimates.</li>
          <li>Two cycles per instruction and one pin change per instruction: 40 ns is the finest output step at 50 MHz.</li>
          <li>64 words, one active loop, no FIFO. Payloads are compiled into the image.</li>
          <li>The analyzer is tested, not proved; each certificate is re-checked on the reference model instead.</li>
          <li>Proofs cover the engine. Not metastability, analogue pins or the trace-capture block. Gate-level runs are zero-delay.</li>
          <li>No USB, Ethernet or other differential or high-speed interface: they need simultaneous edges and transceivers MORPH does not have.</li>
        </ul>
      </div>
      <div className="panel">
        <h3 className="panel-title">Reproduce</h3>
        <pre className="source" tabIndex={0} role="region" aria-label="Commands to reproduce the results">{`git clone ${REPO}.git && cd MORPH
git checkout competition/morph-x-final
python3 scripts/morph_demo.py
python3 -m pytest -q sim                # 1,409 tests
bash formal/temporal/run.sh             # T1–T5, covers, controls
bash scripts/run_postfreeze_hw.sh rtl   # five protocols on the RTL
bash scripts/run_postfreeze_hw.sh gl    # ... on the signed-off netlist`}</pre>
        <h3 className="panel-title">Documents</h3>
        <ul className="links">
          <li><a href={blob('COMPETITION_SUBMISSION.md')}>Competition write-up</a></li>
          <li><a href={`${REPO}/tree/competition/morph-x-final#readme`}>README</a></li>
          <li><a href={blob('MATHEMATICAL_MODEL.md')}>Mathematical model</a></li>
          <li><a href={blob('FORMAL_VERIFICATION_REPORT.md')}>Formal verification report</a></li>
          <li><a href={blob('BENCHMARK_RESULTS.md')}>Benchmark results</a></li>
          <li><a href={blob('PHYSICAL_QUALIFICATION.md')}>Physical qualification</a></li>
          <li><a href={blob('FINAL_ENGINEERING_REPORT.md')}>Final engineering report</a></li>
          <li><a href={blob('docs/isa_v2.md')}>ISA specification</a></li>
          <li><a href={tree('formal')}>Proof sources</a></li>
        </ul>
      </div>
    </div>
  </Chapter>
}

export function Footer() {
  return <footer id="finale" className="finale">
    <div className="finale-copy">
      <p className="finale-line">The layout is fixed. The protocols are not.</p>
      <div className="row-buttons">
        <a className="btn" href={REPO}>Repository</a>
        <a className="btn ghost" href={blob('COMPETITION_SUBMISSION.md')}>Read the write-up</a>
        <a className="btn ghost" href="#hero">Back to the top</a>
      </div>
    </div>
    <div className="foot">
      <p><b>MORPH</b> by Vlastimir · Apache License 2.0 · <a href={REPO}>github.com/Vlastimir0500/MORPH</a></p>
      <p>Data: commit <a href={`${REPO}/commit/${meta.commit}`}><code>{meta.commit.slice(0, 7)}</code></a> of <code>{meta.branch}</code>;
        layout from signoff run 44727701671, commit 1290ce4. MORPH has not been fabricated.</p>
      <p><a href={blob('COMPETITION_SUBMISSION.md') + '#ai-assistance'}>AI assistance</a> · <a href={import.meta.env.BASE_URL + 'third-party-licenses.txt'}>Third-party licences</a> ·
        <a href={`${REPO}/tree/website-m6-atlas-f964df8`}> Previous version of this site</a></p>
    </div>
  </footer>
}

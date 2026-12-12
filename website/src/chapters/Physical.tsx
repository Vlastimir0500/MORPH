import {layers, qualification as Q, REPO, signoff as s, SIGNOFF_RUN} from '../data'
import {Explorer} from '../ui/Explorer'

const n = (x: number) => x.toLocaleString('en')

export function Physical() {
  const rows: [string, string, string][] = [
    ['engineering run', String(Q.layout.run), String(Q.latest.run)],
    ['commit, date', `${Q.layout.commit.slice(0, 7)}, ${Q.layout.date}`, `${Q.latest.commit.slice(0, 7)}, ${Q.latest.date}`],
    ['flow', Q.layout.flow, Q.latest.flow],
    ['PDK revision', Q.layout.pdk.slice(0, 8), Q.latest.pdk.slice(0, 8)],
    ['standard cells', n(Q.layout.cells), n(Q.latest.cells)],
    ['routed wire', `${Q.layout.wireMm} mm`, `${Q.latest.wireMm} mm`],
    ['setup slack, slow / typ / fast', Q.layout.setupNs.map(x => x.toFixed(3)).join(' / ') + ' ns', Q.latest.setupNs.map(x => x.toFixed(3)).join(' / ') + ' ns'],
    ['worst hold slack', `${Q.layout.holdNs.toFixed(3)} ns`, `${Q.latest.holdNs.toFixed(3)} ns`],
    ['power at 50 MHz, estimate', `${Q.layout.powerMw.toFixed(2)} mW`, `${Q.latest.powerMw.toFixed(2)} mW`],
    ['DRC · LVS · antenna', `${Q.layout.drc} · ${Q.layout.lvs} · ${Q.layout.antenna}`, `${Q.latest.drc} · ${Q.latest.lvs} · ${Q.latest.antenna}`],
    ['GDS sha256', Q.layout.gds.slice(0, 12), Q.latest.gds.slice(0, 12)],
  ]
  return <section id="physical" className="physical" aria-labelledby="physical-title">
    <div id="physical-flight">
      <header className="chapter-head">
        <p className="chapter-n">08</p>
        <h2 id="physical-title">Down to the metal</h2>
        <p className="lede">The whole die is {s.die[0]} × {s.die[1]} µm. The logic fills its western third. Keep scrolling to land on the flip-flops that run the program.</p>
      </header>
    </div>
    <div id="physical-explorer" className="veil">
      <h3 className="serif">The layout, mask by mask</h3>
      <p className="small">Every pixel is a polygon of the GDS. The lit cells are register bits that are 1 at the current cycle, at the flip-flops that hold them.</p>
      <Explorer/>
      <dl className="metrics">
        {[['process', s.process], ['area', `${s.tiles} tiles`], ['cells', `${n(s.cells)}, of which ${n(s.flipflops)} flip-flops`],
          ['cell area', `${n(s.stdcellArea)} µm², ${s.utilization} % of the core`], ['Fmax, estimate', `${s.fmax.join(' / ')} MHz`],
          ['energy, estimate', `${s.pjPerInstruction} pJ per instruction`], ['clock tree', `${s.ctsBuffers} buffers`], ['antenna diodes', String(s.diodes)]]
          .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className="panel">
        <h3 className="panel-title">Two clean builds of one RTL <span>shown on this page, and the latest qualification</span></h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Comparison of the two layout builds">
          <table className="builds">
            <thead><tr><th><span className="sr-only">property</span></th><th>layout shown here</th><th>latest qualification</th></tr></thead>
            <tbody>{rows.map(([k, a, b]) => <tr key={k}><th>{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="fine">Both builds start from the same protected RTL. The later one used a newer flow and PDK revision, so cells and wires lie elsewhere and the GDS differs; it
          passed the GDS build, precheck, gate-level test and post-route gate. This page, the post-freeze netlist tests and the figures refer to the first.</p>
      </div>
      <p className="fine">Sources: <a href={SIGNOFF_RUN}>run {Q.layout.run}</a>, <a href={`${REPO}/actions/runs/${Q.latest.run}`}>run {Q.latest.run}</a>. Timing, Fmax, energy and power are tool
        results, not measurements. Masks: KLayout renders of the GDS, three layers per texture, GDS sha256 <code>{layers.gdsSha256.slice(0, 8)}</code>.</p>
    </div>
  </section>
}

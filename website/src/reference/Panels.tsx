import { useState, type ReactNode } from "react";
import { Download, ExternalLink } from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";
import data from "./evidence.generated.json";
import fontNotices from "./font-notices.txt?url";
import assetGuide from "../../ASSETS.md?url";
import type { Source } from "./entries";
export const tree = "https://github.com/Vlastimir0500/MORPH";
export function sourceLink(id: Source, line?: string) {
  return tree+"/blob/"+data.sha+"/"+data.sources[id].path+(line ? "#L"+line : "");
}
const rawArchives = import.meta.glob<string>("../../scripts/evidence/archive/*.zip",{query:"?url&no-inline",import:"default",eager:true});
function asset(name: string) { return rawArchives["../../scripts/evidence/archive/"+name+".zip"]; }
export function Sources({ids}:{ids: Source[]}) {
  return <div className="ref-citations">{ids.map(id=><a key={id} href={sourceLink(id)}>{data.sources[id].path.split("/").pop()} <ExternalLink size={12} aria-hidden="true"/></a>)}</div>;
}
function Evidence({title,status,id,method,source,archive,children}:{title:string;status:string;id:string;method:string;source:Source;archive:string;children?:ReactNode}) {
  const a=data.artifacts.find(x=>x.name===archive)!;
  return <details className="ref-evidence"><summary><span>{title}</span><span className="ref-status">{status}</span></summary><div>
    <p>{method}</p>{children}
    <dl><dt>Evidence identifier</dt><dd>{id}</dd><dt>Release</dt><dd>{data.tag}</dd><dt>Commit</dt><dd>{data.sha}</dd><dt>Source file</dt><dd><a href={sourceLink(source)}>{data.sources[source].path}</a></dd><dt>Report artifact</dt><dd><a href={tree+"/actions/runs/"+a.run+"/artifacts/"+a.id}>{a.name} · {a.id}</a></dd><dt>Archive SHA-256</dt><dd>{a.digest.replace("sha256:","")}</dd></dl>
    <a className="ref-download" href={asset(archive)} download={archive+".zip"}><Download size={15}/> Download archived evidence</a>
  </div></details>;
}
export function DataTable({headers,rows,label}:{headers:string[];rows:ReactNode[][];label:string}) {
  return <div className="ref-table-scroll" role="region" aria-label={label} tabIndex={0}><table><caption>{label}</caption><thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((cell,j)=>j===0?<th key={j} scope="row">{cell}</th>:<td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
export function IsaTable() {
  return <><DataTable label="Instruction fields from the V2 specification" headers={["Code","Mnemonic","Fields","Encoding rules"]} rows={data.sources.isa.rows}/><Sources ids={["isa","engine"]}/></>;
}
export function Verification(){
  const [suite, choose] = useState<"morph-cocotb-results"|"gatelevel_test_results"|"precheck_reports">("morph-cocotb-results");
  const cases=data.suites[suite];
  return <section className="ref-panel"><h3>Qualification record</h3><p>Each workflow link opens the job that ran on the M6 commit.</p>
    <DataTable label="Exact-commit workflow jobs" headers={["Job","Run","Conclusion"]} rows={data.runs.flatMap(r=>r.jobs.map(j=>[<a href={j.html_url}>{j.name}</a>,r.id,j.conclusion]))}/>
    <h4>Formal properties</h4>
    <Evidence title="Output-enable interlock" status={"Formally proven under stated assumptions · "+data.proofs.gating} id="gating / ABC-PDR" source="gating" archive="morph-v2-formal-proofs" method="The wrapper exposes unconstrained digital inputs. The combinational assertion requires every external output enable to be zero whenever enable is low, reset is asserted, or programming mode is selected.">
      <code>¬ena ∨ ¬rst_n ∨ program_mode ⇒ uio_oe = 0</code></Evidence>
    <Evidence title="Engine fault releases outputs" status={"Formally proven under stated assumptions · "+data.proofs.fault} id="fault / ABC-PDR" source="fault" archive="morph-v2-formal-proofs" method="The harness assumes reset low before the first clock edge. Once reset_seen is true, an asserted engine fault implies that all eight output enables are clear.">
      <code>reset_seen ∧ fault ⇒ pin_oe = 0</code></Evidence>
    <h4>Inspect individual checks</h4>
    <label className="ref-select">Test suite <select value={suite} onChange={e=>choose(e.target.value as typeof suite)}><option value="morph-cocotb-results">Top-level RTL simulation</option><option value="gatelevel_test_results">Gate-level simulation</option><option value="precheck_reports">Tiny Tapeout precheck</option></select></label>
    <p>{cases.filter(x=>x.status==="passed").length} of {cases.length} checks passed in the archived JUnit report.</p>
    <details className="ref-evidence"><summary>Test identifiers and outcomes</summary><DataTable label="Individual cases" headers={["Identifier","Outcome"]} rows={cases.map(c=>[c.line?<a href={sourceLink("cocotb",c.line)}>{c.name}</a>:c.name,c.status])}/></details>
    <a className="ref-download" href={asset(suite)} download={suite+".zip"}><Download size={15}/> Download {suite}.zip</a>
  </section>;
}
export function Results(){
  const p=data.physical;
  return <section className="ref-panel"><h3>M6 engineering results</h3>
    <DataTable label="Simulation and physical checks" headers={["Evidence","Observation","Scope"]} rows={[
      ["RTL simulation",data.suites["morph-cocotb-results"].filter(x=>x.status==="passed").length+" passed","Top-level Cocotb test cases"],
      ["Gate-level simulation",data.suites.gatelevel_test_results.filter(x=>x.status==="passed").length+" passed","The same test identities on the netlist"],
      ["GDS precheck",data.suites.precheck_reports.filter(x=>x.status==="passed").length+" passed","Checks listed in the Tiny Tapeout JUnit report"],
      ["Detailed route",p.corners.detailed_routing.route_drc_errors+" routing DRC errors","OpenROAD detailed routing counter"],
      ["Antenna gate",p.corners.detailed_routing.final_antenna_net_violations+" final net violations","Post-route report"],
    ]}/>
    <figure className="ref-area"><figcaption>Mapped cell area after synthesis</figcaption>
      <div role="img" aria-label={data.submission.sequentialPercent+" percent sequential cell area"}><i style={{width:data.submission.sequentialPercent+"%"}}/></div>
      <p>{data.submission.sequentialPercent}% sequential · {(100-data.submission.sequentialPercent).toFixed(2)}% other cells</p>
      <p>Yosys reports {data.submission.cells.toLocaleString("en-US")} mapped cells with a total library area of {data.submission.area.toLocaleString("en-US")} µm². Sequential elements contribute {data.submission.sequentialArea.toLocaleString("en-US")} µm². These figures describe the mapped netlist before placement and routing.</p>
      <a href={tree+"/actions/runs/44436083832/artifacts/14493101485"}>tt_submission/stats/synthesis-stats.txt · artifact 14493101485</a>
    </figure>
    <DataTable label="Static timing at the configured 20 ns period" headers={["Library corner","Setup violations","Hold violations"]} rows={p.corners_checked.map(name=>{
      const corner=p.corners[name as keyof typeof p.corners];
      return [name, "timing" in corner ? corner.timing.timing__setup_vio__count : "—","timing" in corner ? corner.timing.timing__hold_vio__count : "—"];
    })}/>
    <Evidence title="Final post-route physical gate" status="Physically implemented" id="44436083832 / 135295969112" source="checks" archive="morph-physical-signoff-gate" method="The release workflow checks the final OpenROAD reports at fast 1.32 V / −40 °C, slow 1.08 V / 125 °C and typical 1.20 V / 25 °C. These are modeled library conditions."/>
    <Evidence title="Tiny Tapeout submission checks" status="Precheck passed" id="44436083832 / 135295968319" source="flow" archive="precheck_reports" method="The precheck runs KLayout, pin labels, geometry, boundary, allowed layer, cell naming and syntax checks on the submitted design. The archive contains the original precheck reports."/>
  </section>;
}
export function Downloads(){
  return <section className="ref-panel"><h3>Release and artifacts</h3><div className="ref-citations"><a href={tree+"/tree/"+data.tag}>Annotated M6 tag</a><a href={tree+"/commit/"+data.sha}>Immutable commit</a>{data.runs.map(r=><a key={r.id} href={r.html_url}>{r.name}</a>)}</div>
  <p>The archived submission records {data.submission.toolchain.FLOW_NAME} {data.submission.toolchain.FLOW_VERSION}, PDK {data.submission.toolchain.PDK} and IHP-Open-PDK revision <code>{data.submission.toolchain.PDK_VERSION}</code>.</p>
  <p>These archived copies preserve GitHub’s artifact bytes. Each checksum is verified during the website build.</p>
  <DataTable label="Downloadable M6 evidence" headers={["Archive","GitHub artifact","SHA-256"]} rows={data.artifacts.map(a=>[<a download={a.name+".zip"} href={asset(a.name)}>{a.name}.zip</a>,<a href={tree+"/actions/runs/"+a.run+"/artifacts/"+a.id}>{a.id}</a>,<code className="ref-hash">{a.digest.slice(7)}</code>])}/>
  <a href={tree+"/actions/runs/44436083832/artifacts/14493101485"}>Original Tiny Tapeout submission, GDS and physical reports</a>
  <h4>Atlas assets and attribution</h4>
  <div className="ref-citations"><a href={assetGuide} download="ASSETS.md">Media and dependency register</a><a href={fontNotices} download="font-notices.txt">Font copyright and license notices</a></div></section>;
}
export function Timing(){
  const [wait, change]=useState(2);
  const math=(s:string)=><span className="ref-math" dangerouslySetInnerHTML={{__html:katex.renderToString(s,{throwOnError:true,output:"htmlAndMathml"})}}/>;
  return <section className="ref-panel"><h3>Deriving an inter-drive gap</h3><p>Two adjacent DRIVE operations execute two clocks apart. Inserting one WAIT adds its fetch and execute cycles, plus the encoded wait count.</p>
    <div className="ref-equation">{math(String.raw`\Delta t = 2 + \sum_{i=1}^{m}(2+n_i),\qquad 0\leq n_i\leq255`)}</div>
    <label className="ref-slider">WAIT immediate <output>{wait} clocks</output><input type="range" min={0} max={255} value={wait} onChange={e=>change(Number(e.target.value))}/></label>
    <div className="ref-equation" aria-live="polite">{math(String.raw`\Delta t=2+(2+${wait})=${4+wait}\ \text{clocks}`)}</div>
    <p>With zero WAIT words the gap is two. With one or more, the minimum is four. This gives the one- and three-clock exclusions before applying the 64-word program limit.</p>
    <Sources ids={["ir","compiler","engine"]}/>
    <h4>Relative trace equality</h4><div className="ref-equation">{math(String.raw`\forall i:\;(t_i-t_0,\,p_i,\,v_i)=(t'_i-t'_0,\,p'_i,\,v'_i)`)}</div><p>Unprimed triples denote requested cycle, pin and value. Primed triples denote the observed DRIVE sequence. The checker first requires equal event counts.</p><Sources ids={["compiler","multi"]}/>
  </section>;
}
export function Contract(){
  const c=data.contract;
  return <section className="ref-panel"><h3>Observe a compiled contract</h3><p>The M6 contract report numbers reset as cycle 1 and the first external input sample as cycle 2. The synchronized input determines when the edge is consumed.</p>
  <DataTable label="Observed pin-zero output enables" headers={["Scenario","Enable high","Enable low","Terminal state"]} rows={c.scenarios.map(s=>[s.name,s.observed_transitions.pin_oe[0].cycle,s.observed_transitions.pin_oe[1].cycle,s.final_observed.fault?"Fault + halt":s.final_observed.state])}/>
  <Evidence title="Edge-timed release contract" status="Simulated" id={c.contract} source="contract" archive="morph-v2-contract-evidence" method="The independent V2 model evaluates the emitted image for two digital input vectors. The CI artifact supplies these cycle numbers and the expected transition checks."/>
  </section>;
}

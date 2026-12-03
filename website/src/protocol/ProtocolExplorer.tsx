import { useEffect, useMemo, useState } from "react";
import type { PointerEvent } from "react";
import fixtures from "./fixtures.json";
import { decode, execute, HEX, ISA, PHASES, reset, tick } from "./engine";
import type { Frame, Program, Registers } from "./engine";
import "./protocol.css";

const source = (path:string) => "https://github.com/Vlastimir0500/MORPH/blob/"+fixtures.pin+"/"+path;
const report = "traceforge/reports/protocol_trace_contract_validation_v0.1.md";
const clamp = (n:number, lo:number, hi:number) => Math.min(hi, Math.max(lo, n));
const format = (n:number, radix:string, width=2) => radix==="hex" ? "0x"+HEX(n,width) : n.toString(2).padStart(width*4,"0");
function SourceLinks({items}:{items:[string,string][]}) {
  return <div className="px-sources"><span>Sources · {fixtures.pin.slice(0,7)}</span>{items.map(([label,path])=><a key={path} href={source(path)}>{label}</a>)}</div>;
}
function RegisterStrip({s,radix}:{s:Registers;radix:string}) {
  const data=[["Phase", PHASES[s.phase]],["PC", format(s.pc,radix)],["IR", format(s.ir,radix,4)],["Pin out",format(s.out,radix)],["Pin OE",format(s.oe,radix)],["Shift",format(s.shift,radix)],["Sample",s.sample],["Wait",s.wait],["Fault",+s.fault],["Timeout",+s.timedOut]];
  return <dl className="px-registers">{data.map(([name,val])=><div key={name}><dt>{name}</dt><dd>{val}</dd></div>)}</dl>;
}
function Isa() {
  const [input,setInput]=useState("1201"), [address,setAddress]=useState(1), [pins,setPins]=useState(4), [clocks,setClocks]=useState(0);
  const valid=/^[0-9a-fA-F]{1,4}$/.test(input);
  const word=valid?parseInt(input,16):0, d=decode(word,address);
  const setWord=(v:string)=>{setInput(v);setClocks(0);};
  // All sandbox state is explicit, including the fixed reset-like seed and nonzero PC.
  const s=useMemo(()=>{
    let state={...reset(),pc:address,shift:0xa5,sample:1,sync1:pins,sync2:pins,previous:pins};
    const words=Array<number>(64).fill(0); words[address]=word;
    for(let i=0;i<clocks;i++) state=tick(state,words,pins);
    return state;
  },[word,address,clocks,pins]);
  return <section className="px-tool" aria-label="Interactive instruction decoder">
    <div className="px-title"><div><div className="px-kicker">Temporal instruction set</div><h1>Instruction decoder</h1></div><span className="px-tag">V2 · 16 bits</span></div>
    <p className="px-lede">Select a mnemonic or change a bit. Step the V2 model through fetch, execution, and any additional wait clocks.</p>
    <div className="px-controls">
      <label>Instruction<select value={valid && d.spec ? d.op : -1} onChange={e=>setWord(HEX(ISA[Number(e.target.value)].example,4))}><option value={-1} disabled>Custom word</option>{ISA.map((op,i)=><option key={op.name} value={i}>{HEX(i,1)} · {op.name}</option>)}</select></label>
      <label>Hex word<input type="text" value={input} maxLength={4} spellCheck={false} onChange={e=>setWord(e.target.value)} aria-invalid={!valid}/></label>
      <label>Instruction address<input type="number" min={0} max={63} value={address} onChange={e=>{setAddress(clamp(Number(e.target.value),0,63));setClocks(0);}}/></label>
      <label>Input pins (decimal)<input type="number" min={0} max={255} value={pins} onChange={e=>{setPins(clamp(Number(e.target.value),0,255));setClocks(0);}}/></label>
    </div>
    {valid ? <>
      <div className="px-word">{Array.from({length:16},(_,i)=>15-i).map(bit=><div key={bit}><small>{bit}</small><button className={bit>=12?"px-op-bit":""} aria-label={((word>>bit)&1)+" · Toggle bit "+bit} aria-pressed={Boolean(word & (1<<bit))} onClick={()=>setWord(HEX(word^(1<<bit),4))}><b>{(word>>bit)&1}</b></button></div>)}</div>
      <div className="px-decoded" aria-live="polite"><b>{d.asm}</b><span>{d.error || d.spec?.meaning}</span></div>
      <p className="protocol-note">[15:12] opcode · {d.spec?.fields ?? "[11:0] unused"}{d.spec ? " · reserved mask 0x"+HEX(d.spec.mask,4) : ""}</p>
      <div className="px-separator"/>
      <h2>Execution probe</h2><p className="protocol-note">The selected word occupies address {address}. Other words contain HALT. The probe starts in FETCH with shift = 0xA5, sample = 1, and stable inputs.</p>
      <div className="px-actions"><button disabled={s.phase===4} onClick={()=>setClocks(v=>v+1)}>Step clock</button><button disabled={!clocks} onClick={()=>setClocks(0)}>Reset probe</button><output>Clock {clocks}</output></div>
      <RegisterStrip s={s} radix="hex"/>
    </> : <p role="alert">Enter one to four hexadecimal digits (0–9, A–F).</p>}
    <details><summary>Canonical encoding table</summary><div className="px-scrollbox" tabIndex={0} role="region" aria-label="Scrollable data table"><table><thead><tr><th>Opcode</th><th>Mnemonic</th><th>Operands and reserved bits</th><th>Zero mask</th></tr></thead><tbody>{ISA.map((op,i)=><tr key={op.name}><td>0x{HEX(i,1)}</td><td>{op.name}</td><td>{op.fields}</td><td>{HEX(op.mask,4)}</td></tr>)}<tr><td>D–F</td><td>Reserved</td><td>Fault, disable outputs, and halt</td><td>—</td></tr></tbody></table></div></details>
    <SourceLinks items={[["ISA specification","docs/isa_v2.md"],["Engine RTL","rtl/morph_engine_v2.sv"],["Assembler","compiler/morph_assembler_v2.py"]]}/>
  </section>;
}

type Signal = {key:string;label:string; read:(f:Frame)=>number};
const bitAt=(n:number,b:number)=>(n>>>b)&1;
function signalsFor(p:Program):Signal[] {
  const pin=(label:string,b:number):Signal=>({key:"pin"+b,label,read:f=>(f.state.oe&(1<<b))?bitAt(f.state.out,b):2});
  const s = p.id==="spi" ? [pin("SCLK",2),pin("MOSI",1),pin("CS̅",0)] :
    p.id==="uart" ? [pin("TX",0)] :
    [{key:"scl",label:"SCL · bus",read:(f:Frame)=>f.scl},{key:"sda",label:"SDA · bus",read:(f:Frame)=>f.sda},pin("SDA · pad",1),pin("NACK flag",7)];
  return [...s,{key:"oe",label:"OE active",read:f=>Number(Boolean(f.state.oe))},{key:"sample",label:"SAMPLE",read:f=>f.state.sample},{key:"exec",label:"EXEC",read:f=>Number(f.state.phase===1)}];
}
interface PlotRow {name:string;values:number[]}
function WavePlot({rows,first,last,cursor,onSeek,unit="Cycle"}:{rows:PlotRow[];first:number;last:number;cursor:number;onSeek:(cycle:number)=>void;unit?:string}) {
  const width=900, left=100, right=20, axis=27, gap=42,height=axis+rows.length*gap+16;
  const x=(t:number)=>left+(width-left-right)*(t-first)/Math.max(1,last-first);
  function pick(e:PointerEvent<SVGSVGElement>){
    const rect=e.currentTarget.getBoundingClientRect();
    onSeek(clamp(Math.round(first+(((e.clientX-rect.left)/rect.width*width-left)/(width-left-right))*(last-first)),first,last));
  }
  const ticks=Array.from(new Set(Array.from({length:6},(_,i)=>Math.round(first+(last-first)*i/5))));
  return <div className="px-wave-wrap" tabIndex={0} role="region" aria-label="Waveform plot"><svg viewBox={"0 0 "+width+" "+height} role="img" aria-label={unit+" "+cursor+". "+rows.map(r=>r.name+" "+(["low","high","high impedance","unknown"][r.values[cursor-first]]??"unknown")).join(", ")} onPointerDown={pick}>
    {ticks.map(v=><g key={v}><path d={"M"+x(v)+" 23V"+(height-9)} className="px-grid"/><text x={x(v)} y="16" textAnchor={v===last?"end":"middle"}>{v}</text></g>)}
    {rows.map(({name,values},r)=>{
      const mid=axis+r*gap+21, y=(v:number)=>v===1?mid-8:v===0?mid+8:mid;
      let path="M"+x(first)+" "+y(values[0]),prev=values[0];
      for(let j=1;j<values.length;j++) if(values[j]!==prev){prev=values[j];path+="H"+x(first+j)+"V"+y(prev);}
      path+="H"+x(last);
      const segments:{start:number;end:number;v:number}[]=[];
      for(let j=0;j<values.length;j++) {
        if(values[j]<2)continue;
        const start=j,v=values[j];while(j+1<values.length && values[j+1]===v)j++;
        segments.push({start:first+start,end:Math.min(last,first+j+1),v});
      }
      return <g key={name}><text x="9" y={mid+4}>{name}</text><path className="px-lane" d={"M"+left+" "+(mid+16)+"H"+(width-right)}/><path d={path} className={r%2?"px-trace px-trace-b":"px-trace"}/>{segments.map(seg=><path key={seg.start} className="px-z" d={"M"+x(seg.start)+" "+mid+"H"+x(seg.end)}/>)}</g>;
    })}
    <path className="px-cursor" d={"M"+x(cursor)+" 22V"+(height-8)}/><path className="px-cursor-cap" d={"M"+(x(cursor)-4)+" 22h8l-4 5z"}/>
  </svg></div>;
}
const csv=(p:Program,frames:Frame[])=>{
  const lines=["cycle,input,model_out,model_oe,rtl_out,rtl_oe,pc,ir,state,sample,shift,wait_count,fault,timed_out",...frames.map((f,i)=>[i+1,f.stimulus,f.state.out,f.state.oe,p.tracePath?f.observedOut:"",p.tracePath?f.observedOE:"",f.state.pc,f.state.ir,PHASES[f.state.phase],f.state.sample,f.state.shift,f.state.wait,+f.state.fault,+f.state.timedOut].join(","))];
  const url=URL.createObjectURL(new Blob([lines.join("\n")+"\n"],{type:"text/csv"}));
  const a=document.createElement("a");a.href=url;a.download="morph-v2-"+p.id+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
};
const programNotes:Record<string,string>={
  spi:"The firmware shifts 0xA5 onto MOSI. Inspect the rising SCLK edges while chip select is active.",
  ack:"The simulated slave pulls SDA low during the acknowledgement bit. The address-probe program takes its ACK branch and generates STOP.",
  nack:"With SDA high during acknowledgement, the program drives pin 7 to report NACK. The engine fault register remains clear.",
  uart:"The transmit program drives a start bit, eight data bits and a stop interval. This run uses the pinned firmware and reference-model checks.",
};
function LabRun({p,timelineProgress}:{p:Program;timelineProgress?:number}) {
  const frames=useMemo(()=>execute(p),[p]);
  const signals=useMemo(()=>signalsFor(p),[p]);
  const [selected,setSelected]=useState(signals.slice(0,4).map(s=>s.key));
  const [localCycle,setCycle]=useState(1),[playing,setPlaying]=useState(false),[rate,setRate]=useState(1);
  const [zoom,setZoom]=useState(1),[windowStart,setWindowStart]=useState(1),[radix,setRadix]=useState("hex");
  const external=timelineProgress!==undefined;
  const cycle=external?1+Math.round(clamp(timelineProgress,0,1)*(frames.length-1)):localCycle;
  const frame=frames[cycle-1],span=Math.max(2,Math.ceil(frames.length/zoom));
  const start=clamp(cycle<windowStart?cycle:cycle>windowStart+span-1?cycle-span+1:windowStart,1,frames.length-span+1);
  const end=Math.min(frames.length,start+span-1);
  function seek(v:number){ setPlaying(false);setCycle(clamp(v,1,frames.length));}
  useEffect(()=>{
    if (!playing || external) return;
    const anchor=performance.now(), from=localCycle;
    const timer=window.setInterval(()=>{
      const next=clamp(from+Math.floor((performance.now()-anchor)*rate*0.03),1,frames.length);
      setCycle(next); if(next===frames.length)setPlaying(false);
    },24);
    return ()=>window.clearInterval(timer);
    // Captures the playback anchor once per transport or speed change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[playing,rate,frames.length,external]);
  const matching=useMemo(()=>p.tracePath?frames.filter(f=>f.state.out===f.observedOut&&f.state.oe===f.observedOE).length:0,[frames,p]);
  const rows=useMemo(()=>signals.filter(s=>selected.includes(s.key)).map(s=>({name:s.label,values:frames.slice(start-1,end).map(s.read)})),[signals,frames,start,end,selected]);
  function stepInst(){
    // A sampled EXEC state will commit its word on the following clock.
    for(let idx=cycle-1;idx<frames.length-1;idx++) if(frames[idx].state.phase===1){seek(idx+2); return;}
    seek(frames.length);
  }
  function pan(v:number){setWindowStart(v);seek(clamp(cycle,v,v+span-1));}
  const hasTrace=Boolean(p.tracePath);
  return <>
    <p className="px-lede">{programNotes[p.id]}</p>
    <div className="px-scope-head"><span>Digital channels</span><span>{p.samples.toLocaleString("en-US")} clocks · window {start}–{end}</span></div>
    <WavePlot rows={rows} first={start} last={end} cursor={cycle} onSeek={n=>{if(!external)seek(n);}}/>
    <div className="px-legend"><span><i/> Logic level</span><span><i className="px-dotted"/> High impedance</span>{p.id==="ack"||p.id==="nack"?<span>SCL/SDA bus lanes use the recorded pull-up fixture.</span>:null}</div>
    <div className="px-actions"><button disabled={external} onClick={()=>{if(cycle===frames.length)setCycle(1);setPlaying(!playing);}}>{playing?"Pause":cycle===frames.length?"Restart":"Play"}</button><button disabled={external||cycle>=frames.length} onClick={()=>seek(cycle+1)}>Step clock</button><button disabled={external||cycle>=frames.length} onClick={stepInst}>Step instruction</button><button onClick={()=>csv(p,frames)}>Export CSV</button></div>
    <label className="px-slider"><span>Timing cursor <b>{cycle}</b></span><input type="range" aria-label="Timing cursor" min={1} max={frames.length} value={cycle} disabled={external} onChange={e=>seek(Number(e.target.value))}/></label>
    <div className="px-controls px-small"><label>Playback speed<select value={rate} onChange={e=>setRate(Number(e.target.value))}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}× · {v*30} clocks/s</option>)}</select></label><label>Timebase<select value={zoom} onChange={e=>{setZoom(Number(e.target.value));setWindowStart(cycle);}}>{[1,2,4,8,16].map(v=><option key={v} value={v}>{v}× zoom</option>)}</select></label><label>Register format<select value={radix} onChange={e=>setRadix(e.target.value)}><option value="hex">Hexadecimal</option><option value="bin">Binary</option></select></label></div>
    {zoom>1 && <label className="px-slider"><span>Pan window <b>{start}–{end}</b></span><input aria-label="Pan window" type="range" disabled={external} min={1} max={frames.length-span+1} value={start} onChange={e=>pan(Number(e.target.value))}/></label>}
    <fieldset className="px-signals"><legend>Visible signals</legend>{signals.map(s=><label key={s.key}><input type="checkbox" checked={selected.includes(s.key)} disabled={selected.length===1 && selected[0]===s.key} onChange={e=>setSelected(e.target.checked?[...selected,s.key]:selected.filter(k=>k!==s.key))}/>{s.label}</label>)}</fieldset>
    <h2>Architectural state</h2><p className="protocol-note">Post-clock browser model · IR decodes to <code>{decode(frame.state.ir,frame.state.pc).asm}</code>. PC addresses the next fetch while the engine is in FETCH.</p>
    <RegisterStrip s={frame.state} radix={radix}/>
    {hasTrace && <div className="px-comparison"><div><strong>{matching.toLocaleString("en-US")} / {frames.length.toLocaleString("en-US")} cycles agree</strong><p>Both eight-bit pin output and output-enable buses are compared on every recorded clock. The archived cocotb trace identifies RTL {p.traceRtl.slice(0,12)}. The browser implements the M6 engine {fixtures.rtlHash.slice(0,12)}.</p></div><table><caption>At clock {cycle}</caption><thead><tr><th>Signal</th><th>Model</th><th>Recorded RTL</th></tr></thead><tbody><tr><th>OUT</th><td>{format(frame.state.out,radix)}</td><td>{format(frame.observedOut,radix)}</td></tr><tr><th>OE</th><td>{format(frame.state.oe,radix)}</td><td>{format(frame.observedOE,radix)}</td></tr></tbody></table></div>}
    {!hasTrace && <p className="protocol-note">Model execution · every displayed state was regression-checked against the pinned Python reference. An RTL recording is available for the SPI and I²C examples.</p>}
    <details><summary>Firmware and instruction pointer</summary><div className="px-scrollbox px-program" tabIndex={0} role="region" aria-label="Program memory"><table><thead><tr><th>Address</th><th>Word</th><th>Assembly</th></tr></thead><tbody>{p.words.map((w,i)=><tr key={i} className={i===frame.state.pc?"px-active":""} aria-current={i===frame.state.pc?"step":undefined}><td>{HEX(i)}{i===frame.state.pc?" · PC":""}</td><td>{HEX(w,4)}</td><td>{decode(w,i).asm}</td></tr>)}</tbody></table></div></details>
    <SourceLinks items={[[ "Firmware",p.sourcePath],["Program words",p.sourcePath.replace(".morph",".hex")],["Python reference","sim/morph_isa_model_v2.py"],...(hasTrace?[["Recorded samples",p.tracePath],["Trace contract",report]] as [string,string][]:[])]}/>
  </>;
}
function Laboratory({timelineProgress}:{timelineProgress?:number}){
  const [id,setId]=useState("spi"); const program=fixtures.programs.find(p=>p.id===id)!;
  return <section className="px-tool" aria-label="Protocol laboratory"><div className="px-title"><div><div className="px-kicker">Protocol execution</div><h1>Protocol laboratory</h1></div><label className="px-pick">Example program<select value={id} onChange={e=>setId(e.target.value)}>{fixtures.programs.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label></div><LabRun key={id} p={program} timelineProgress={timelineProgress}/></section>;
}

function Replay({timelineProgress}:{timelineProgress?:number}) {
  const {replay,frame}=fixtures, events=replay.ir.events, verified=replay.report.verification;
  const firstTick=(frame.slots[0][3]<<8)|frame.slots[0][2], last=events[events.length-1].cycle;
  const [slot,setSlot]=useState(0), [stage,setStage]=useState(0),[playing,setPlaying]=useState(false);
  const selected=timelineProgress===undefined?slot:Math.round(clamp(timelineProgress,0,1)*(events.length-1));
  const event=events[selected], record=frame.slots[selected], observed=verified.observed[selected];
  const words=replay.hex.trim().split(/\s+/).map(s=>parseInt(s,16));
  const currentWord=words.findIndex((w,i)=>w>>>12===1 && words.slice(0,i).filter(n=>n>>>12===1).length===selected);
  useEffect(()=>{
    if(!playing||timelineProgress!==undefined)return;
    if(selected===events.length-1){setPlaying(false);return;}
    const t=setTimeout(()=>setSlot(v=>v+1),850);return ()=>clearTimeout(t);
  },[playing,selected,events.length,timelineProgress]);
  const rows:PlotRow[]=replay.ir.pins.flatMap(pin=>{
    const levels=Array.from({length:last+1},(_,t)=>{
      let idx=0;while(idx+1<events.length && events[idx+1].cycle<=t)idx++;
      return bitAt(frame.slots[idx][0],pin);
    });
    let level=2;
    const played=Array.from({length:last+1},(_,t)=>{
      const e=verified.observed.find(v=>v.pin===pin && v.cycle===t);
      if(e)level=e.value;
      return level;
    });
    return [{name:"IN · "+pin,values:levels},{name:"REPLAY · "+pin,values:played}];
  });
  const choose=(v:number)=>{setPlaying(false);setSlot(v);};
  return <section className="px-tool" aria-label="Capture and replay explorer">
    <div className="px-title"><div><div className="px-kicker">MORPH X</div><h1>Capture and replay</h1></div><span className="px-tag">Two-pin fixture</span></div>
    <p className="px-lede">Follow eight changes from packed capture slots through host compilation into V2 firmware. Align both timelines at the first selected edge.</p>
    <div className="px-stage" aria-label="Pipeline stage">{["Capture · hardware","Translate · host","Execute · hardware"].map((s,i)=><button aria-pressed={stage===i} key={s} onClick={()=>setStage(i)}>{s}</button>)}</div>
    <div className="px-stage-body">
      {stage===0 && <><h2>Read slot {selected}</h2><code className="px-big-code">0x{HEX(record[3])}{HEX(record[2])} {HEX(record[1])} {HEX(record[0])}</code><p>At tick {(record[3]<<8)|record[2]}, the changed mask is 0x{HEX(record[1])} and synchronized levels are 0x{HEX(record[0])}. Host readback exposes these four bytes one page at a time. Capture pauses during readback.</p></>}
      {stage===1 && <><h2>Normalize the timestamp</h2><code className="px-big-code">{firstTick+event.cycle} − {firstTick} = {event.cycle} cycles</code><p>The host compiler selects pin {event.pin} and level {event.value}. Its typed event records relative cycle {event.cycle}. A single DRIVE changes one selected pin. The scheduler rejects simultaneous changes and gaps of one or three clocks.</p></>}
      {stage===2 && <><h2>Replay event {selected+1}</h2><code className="px-big-code">{decode(words[currentWord],currentWord).asm} · 0x{HEX(words[currentWord],4)}</code><p>The host loads the generated program. In the reference model the word at address 0x{HEX(currentWord)} drives pin {observed.pin} to {observed.value} at relative clock {observed.cycle}. Separate RELEASE instructions finish the transaction.</p></>}
    </div>
    <div className="px-scope-head"><span>Input fixture / model replay</span><span>Relative clocks</span></div>
    <WavePlot rows={rows} first={0} last={last} cursor={event.cycle} onSeek={n=>{if(timelineProgress===undefined)choose(events.reduce((best,e,i)=>Math.abs(e.cycle-n)<Math.abs(events[best].cycle-n)?i:best,0));}}/>
    <p className="protocol-note">The input lanes show synchronized levels from the supplied fixture. Replay lanes show model-driven levels. The dotted midline marks a released pin before its first DRIVE.</p>
    <div className="px-actions"><button disabled={timelineProgress!==undefined} onClick={()=>{if(selected===events.length-1)setSlot(0);setPlaying(v=>!v);}}>{playing?"Pause":selected===events.length-1?"Restart":"Play events"}</button><button disabled={!selected||timelineProgress!==undefined} onClick={()=>choose(selected-1)}>Previous event</button><button disabled={selected===events.length-1||timelineProgress!==undefined} onClick={()=>choose(selected+1)}>Next event</button><output>Event {selected+1} / {events.length}</output></div>
    <label className="px-slider"><span>Capture event <b>{selected+1}</b></span><input type="range" aria-label="Capture event" min={1} max={events.length} value={selected+1} disabled={timelineProgress!==undefined} onChange={e=>choose(Number(e.target.value)-1)}/></label>
    <details><summary>Compiler output and comparison</summary><div className="px-replay-data"><pre>{replay.assembly}</pre><div className="px-scrollbox" tabIndex={0} role="region" aria-label="Scrollable data table"><table><caption>Relative DRIVE transitions</caption><thead><tr><th>Pin</th><th>Level</th><th>Requested</th><th>Observed model</th></tr></thead><tbody>{events.map((e,i)=><tr key={e.cycle} className={i===selected?"px-active":""}><td>{e.pin}</td><td>{e.value}</td><td>{e.cycle}</td><td>{verified.observed[i].cycle}</td></tr>)}</tbody></table></div></div></details>
    <p className="protocol-note">{words.length} generated words · {events.length} matching relative DRIVE events · model halted at cycle {verified.halt_model_cycle} with both pins released. The repository differential test exercises this fixture against Verilator.</p>
    <SourceLinks items={[["Capture fixture",fixtures.framePath],["Capture RTL","tinytapeout-template-v2/src/morph_x_trace_capture.sv"],["Host compiler","compiler/morph_x_multireplay.py"],["RTL differential test","sim/test_morph_x_multireplay_rtl.py"]]}/>
  </section>;
}
export default function ProtocolExplorer({view,timelineProgress}:{view:"isa"|"lab"|"replay";timelineProgress?:number}){
  if(view==="isa")return <Isa/>;
  if(view==="replay")return <Replay timelineProgress={timelineProgress}/>;
  return <Laboratory timelineProgress={timelineProgress}/>;
}

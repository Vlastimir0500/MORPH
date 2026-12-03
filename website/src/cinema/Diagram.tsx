import {lazy,Suspense} from 'react'
import fixtures from '../protocol/fixtures.json'
const FilmPhysical=lazy(()=>import('../physical/FilmPhysical'))
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const ink='#e0d8c9',gold='#c5a572',lav='#b5aed7'
function Line({d,p,color=gold}:{d:string;p:number;color?:string}){return <path d={d} pathLength="1" fill="none" stroke={color} strokeWidth="2" strokeDasharray="1" strokeDashoffset={1-clamp(p)}/>}
function Box({x,y,w,label,sub,p}:{x:number;y:number;w:number;label:string;sub?:string;p:number}){return <g opacity={clamp(p*4)}><path d={`M${x} ${y}h${w}v66h-${w}Z`} fill="#141417" stroke={gold} pathLength="1" strokeDasharray="1" strokeDashoffset={1-clamp(p)}/><g opacity={clamp((p-.22)*2)}><text x={x+w/2} y={y+29} textAnchor="middle" fill={ink} fontSize="17">{label}</text><text x={x+w/2} y={y+50} textAnchor="middle" fontSize="12" fill={lav}>{sub}</text></g></g>}
function Engineer({p,penY=0}:{p:number;penY?:number}){
 const t=clamp(p*6), reach=clamp(p*4-.4), x=-68*(1-t), arm=-22+reach*23+penY
 return <g transform={`translate(${x} 14) scale(.94)`} opacity={t} stroke="#c2bbb2" strokeWidth="1.65" fill="#19191c" strokeLinecap="round" strokeLinejoin="round">
 <g transform={`rotate(${-3+reach*4} 109 172)`}><path d="M67 125q-11-11-7-35q1-25 21-37q17-9 41-1q20 8 19 27l-4 12 2 13 9 11q1 4-9 6l-2 15-7 11-14 4-2 14-29 4-7-28z"/>
 <path fill="#373538" d="M61 117q-14-3-12-14l6-7q-5-7 4-16q-1-12 13-17q2-10 14-9q8-10 20-3q11-4 17 3q21 3 20 22q-12-6-23-8q-5 13-22 13q1 12-11 18l-3 17-9-3z"/>
 <path fill="none" d="M59 90q9-18 29-19m-24 30q4-13 16-19m36-25q12 1 19 10m-61 44q-7-7-9 2q-1 10 11 13m29 4 14 1m-21 10 11 2m13-22 7 1"/>
 <path fill="none" d="m78 107 24-5 8 1m-1-7q11-4 21 0l-2 12q-9 6-15-1zM131 98l6-2"/><path d="M120 101h4" strokeWidth={p>.48&&p<.489?3:1.7}/>
 </g><path d="m81 155 19 16 17-13 14 10q26 7 30 27l-2 26-18 6-2 70H48l4-71-1-34q4-19 30-37z"/>
 <path d="m81 155-1 19 15 14 8-17 7 18 12-21-5-10m-14 13-4 111m-40-68 8 27-5 41m58-80 21-1 1 22-19 1zm3 2 12-1" fill="none"/>
 <path d={`M145 181q15 1 25 14l22 20 35-${12+reach*7} 8 10-41 28q-9 3-15-3l-33-24`}/>
 <g transform={`translate(223 201) rotate(${arm})`}><path d="m0 2 8-6 14-3 8 3-7 4-9 1-1 4 9-1 4 3-13 7-15-1z"/><path d="m16-3 34-15 2 2-34 16z" fill={gold}/></g>
 <path d="m53 289 70 0m-59-7 35 0m-45-83 14 22" fill="none" opacity=".5"/></g>
}
function Clock({p}:{p:number}){let d='M45 182H85';for(let i=0;i<12;i++)d+='v-48h25v48h25';return <g><Line d={d} p={p} color={lav}/><text x="45" y="220" fill={lav} fontSize="14" opacity={clamp(p*3)}>clk</text></g>}
function Opening({p,reduced}:{p:number;reduced:boolean}){if(reduced)p=.96;return <div className="overture"><svg viewBox="0 0 800 340" aria-hidden="true" style={{opacity:1-clamp((p-.68)*5)}}><g transform={`translate(${-85*clamp((p-.31)*3)} 0)`}><Clock p={p*3.1}/>{Array.from({length:10},(_,i)=><Line key={i} d={`M${180+i*16} 134V${106-i*2}l${13+i*3} -${13+i*3}h${138-i*5}l45 45h92`} p={(p-.27-i*.012)*4} color={i%2?gold:lav}/>)}</g></svg><div className="overture-chip" style={{opacity:clamp((p-.59)*4),transform:`perspective(800px) rotateY(${(1-p)*-26}deg) scale(${.91+.09*p})`}}><img src={import.meta.env.BASE_URL+'media/package.webp'} alt="Conceptual MORPH package"/><div><strong>MORPH</strong><span>Modular Open Reprogrammable Protocol Hardware</span></div></div></div>}
function Waves({p}:{p:number}){
 const data=fixtures.programs[0],rows=[['SCLK',2],['MOSI',1],['CS',0]] as const
 return <g>{rows.map(([name,bit],i)=>{const top=88+i*63;let last=top+20, d='M160 '+last;for(const [clock,,,oe] of data.runs){const row=data.runs.find(r=>r[0]===clock)!;const val=(row[2]>>bit)&1;const y=(oe&(1<<bit))?top+(1-val)*27:top+14;d+='H'+(160+clock*1.37)+'V'+y;last=y}return <g key={name}><text x="75" y={top+14} fill={ink} fontSize="18">{name}</text><path d={d+'H718'} stroke={i===1?gold:lav} strokeWidth="2" fill="none"/></g>})}<path d={`M${160+p*557} 53v210`} stroke={ink} strokeDasharray="4 4"/><text x="160" y="301" fill={ink}>SPI mode 0 · historic RTL recording · cycle {Math.round(p*405)+1}</text></g>
}
const triads:Record<string,string[][]>={
 problem:[['Fixed controller','SPI state machine'],['Fixed controller','UART state machine'],['Writable store','temporal program']],
 insight:[['Observed edge','time, pin, level'],['Temporal IR','relative cycles'],['V2 program','drive and wait']],
 architecture:[['Instruction RAM','64 × 16 bits'],['V2 engine','fetch → execute'],['Protocol pins','value and enable']],
 'morph-x':[['On chip','8 capture slots'],['On host','decode + compile'],['On chip','load + execute']],
 verification:[['Simulate','model ↔ RTL'],['Prove','gating and fault'],['Qualify','exact-commit CI']],
 results:[['Capture','8 event entries'],['Replay','single issue'],['Silicon','unmeasured']],
 reproducibility:[['Pin source','f61366b'],['Run checks','simulation + proofs'],['Match artifacts','run 44436083832']]
}
const sourceBase='https://github.com/Vlastimir0500/MORPH/blob/f61366b14cb5677476c5b029c5d621502015c400/'
export default function Diagram({slug,p,cue,local,reduced}:{slug:string;p:number;cue:number;local:number;reduced:boolean}){
 if(slug==='opening')return <Opening p={p} reduced={reduced}/>
 if(slug==='physical-design')return <Suspense fallback={<img className="film-still" src={import.meta.env.BASE_URL+'physical/routing.webp'} alt="M6 routing overview"/>}><FilmPhysical progress={p} layout reduced={reduced}/></Suspense>
 const engineer=['architecture','mathematics','isa'].includes(slug)
 const progress=reduced?1:p, node=triads[slug]||triads.insight
 const refs=['rtl/morph_engine_v2.sv','rtl/morph_engine_v2.sv','tinytapeout-template-v2/src/project.v']
 return <svg className="technical-film" viewBox="0 0 800 340" role="group" aria-label={slug+' teaching diagram, cue '+(cue+1)}>
 <defs><pattern id="ruled" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0v25" fill="none" stroke="#333238" strokeWidth=".6"/></pattern></defs><rect x="0" y="0" width="800" height="340" fill="url(#ruled)"/>
 {engineer&&<Engineer p={reduced?1:p} penY={reduced?0:-4*Math.sin(local*3.14)}/>}
 {slug==='protocols'?<Waves p={p}/>:slug==='mathematics'?<g transform="translate(280 91)">{[['Δt = 2','two adjacent DRIVE words'],['Δt = 2 + 2 = 4','one inserted WAIT 0'],['Δt = 2 + (2 + n)','one inserted WAIT n, n ≥ 1']].map(([eq,desc],i)=><g key={eq} opacity={i<=cue?1:.18}><text x="0" y={i*68} fontSize="31" fill={ink}>{eq}</text><text y={i*68+24} fontSize="14" fill={lav}>{desc}</text></g>)}</g>:slug==='isa'?<g transform="translate(271 88)"><text fill={gold} fontSize="16">DRIVE pin 2, high</text>{'0001001000000001'.split('').map((s,i)=><g key={i}><rect x={i*29} y="32" width="26" height="46" stroke={i<4?lav:gold} fill={i<4?'#292635':'#231f1a'}/><text x={i*29+13} y="62" fill={ink} fontSize="20" textAnchor="middle">{s}</text></g>)}<text y="114" fill={lav}>[15:12] opcode</text><text y="142" fill={gold} opacity={cue>=1?1:.2}>[11:8] pin = 2  ·  [0] value = 1</text><text y="181" fill={ink} opacity={cue>=2?1:.2}>Invalid encoding → fault, pin_oe = 0</text></g>:
 <g transform={engineer?'translate(247 40) scale(.7)':'translate(0 0)'}>{node.map(([label,sub],i)=>{const x=34+i*252, visible=reduced?1:clamp(progress*3.8-i+.17);return <g key={i}>{i>0&&<Line d={`M${x-48} 152h48`} color={lav} p={visible*2}/>}<a href={slug==='architecture'?sourceBase+refs[i]:'#/docs/'+slug}><Box x={x} y={118} w={204} label={label} sub={sub} p={visible}/></a></g>})}<Line d="M640 188v50H132v-50" color={lav} p={slug==='architecture'?(progress-.6)*3:0}/>{slug==='architecture'&&<text x="374" y="263" fill={lav} opacity={clamp((progress-.6)*4)} textAnchor="middle">synchronized input / sampled state</text>}</g>}
 </svg>
}

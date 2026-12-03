import {Component,lazy,Suspense,useEffect,useRef,useState, type ReactNode} from 'react'
import {assemblies,routingImage,type SceneSettings} from './assembly'
import {resources,source,type Manifest} from './data'
const Scene=lazy(()=>import('./Scene'))
class GraphicsBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.fallback:this.props.children}
}
const defaultSettings:SceneSettings={mode:'logic',selection:0,physicalLayer:4,exploded:.36,isolate:false,orthographic:false,wire:false,activity:false,zoom:1,yaw:0,reset:0,scroll:0}
function Diagram({s,select,m}:{s:SceneSettings;select:(n:number)=>void;m:Manifest}) {
  if(s.mode==='routing')return <div className="px-static-layout"><img src={s.isolate?resources+`layer-${s.physicalLayer}.webp`:routingImage} alt={'Routed GDS projection · '+(s.isolate?m.layers[s.physicalLayer].name:'all displayed layers')}/></div>
  return <div className="px-diagram" aria-label="Selectable logical block diagram">
    {assemblies.map((a,i)=>(!s.isolate||s.selection===i)&&<button key={a.signal} onClick={()=>select(i)} aria-pressed={s.selection===i}><small>{a.signal}</small><strong>{a.label}</strong></button>)}
  </div>
}
function hasGraphics(){
  try{const cv=document.createElement('canvas');const gl=cv.getContext('webgl2');if(!gl)return false;gl.getExtension('WEBGL_lose_context')?.loseContext();return true}catch{return false}
}
export default function Architecture({m}:{m:Manifest}){
  const [s,set]=useState<SceneSettings>(defaultSettings),[hover,setHover]=useState<number|null>(null)
  const [supported,setSupported]=useState<boolean|null>(null),[flat,setFlat]=useState(false)
  const [follow,setFollow]=useState(false),area=useRef<HTMLDivElement>(null)
  const [motionOK,setMotionOK]=useState(true)
  const update=(v:Partial<SceneSettings>)=>set(old=>({...old,...v}))
  useEffect(()=>{
    setSupported(hasGraphics())
    const pref=matchMedia('(prefers-reduced-motion: reduce)')
    function apply(){setMotionOK(!pref.matches);if(pref.matches){setFollow(false);set(old=>({...old,activity:false,scroll:0}))}}
    apply();pref.addEventListener('change',apply);return()=>pref.removeEventListener('change',apply)
  },[])
  useEffect(()=>{
    if(!follow||!motionOK)return
    const scroll=()=>{if(!area.current)return;const rect=area.current.getBoundingClientRect()
      const progress=Math.max(0,Math.min(1,(innerHeight*.5-rect.top)/(rect.height+innerHeight*.2)));set(v=>({...v,scroll:progress,exploded:progress}))}
    scroll();window.addEventListener('scroll',scroll,{passive:true});return()=>window.removeEventListener('scroll',scroll)
  },[follow,motionOK])
  const current=assemblies[hover??s.selection],is3D=supported&&!flat,select=(n:number)=>update({selection:n})
  const fallback=<Diagram s={s} select={select} m={m}/>
  return <section aria-label="Selectable ASIC architecture" className="px-architecture">
    <div className="px-instrument" ref={area}>
      <div className="px-panel-title"><span>{s.mode==='logic'?'Logical assembly':'Routed metal stack'}</span><span className="px-readout">{is3D?'3D viewport':'Orthographic diagram'}</span></div>
      <div className="px-architecture-stage">
        {supported===null?<img className="px-stage-poster" src={routingImage} alt="M6 routed layout overview"/>:is3D?
          <GraphicsBoundary fallback={fallback}><Suspense fallback={<img className="px-stage-poster" src={routingImage} alt="M6 routed layout overview"/>}>
          <Scene s={s} select={select} hover={setHover} layer={n=>update({physicalLayer:n})} onFailure={()=>setSupported(false)}/></Suspense></GraphicsBoundary>:fallback}
      </div>
      <div className="px-toolbar px-arch-tools">
        <label>View<select aria-label="View" value={s.mode} onChange={e=>{setHover(null);update({mode:e.target.value as SceneSettings['mode']})}}><option value="logic">Architecture</option><option value="routing">Physical stack</option></select></label>
        {supported&&<button aria-pressed={flat} onClick={()=>setFlat(!flat)}>2D view</button>}
        {is3D&&<>
          <button aria-pressed={s.orthographic} onClick={()=>update({orthographic:!s.orthographic})}>Orthographic</button>
          <button aria-pressed={s.wire} onClick={()=>update({wire:!s.wire})}>Wireframe</button>
          <button aria-label="Rotate left" onClick={()=>update({yaw:s.yaw-.28})}>Rotate −</button>
          <button aria-label="Rotate right" onClick={()=>update({yaw:s.yaw+.28})}>Rotate +</button>
          <button aria-label="Zoom out" disabled={s.zoom<=.55} onClick={()=>update({zoom:Math.max(.55,s.zoom/1.22)})}>−</button>
          <button aria-label="Zoom in" disabled={s.zoom>=2.7} onClick={()=>update({zoom:Math.min(2.7,s.zoom*1.22)})}>+</button></>}
        <button onClick={()=>{setFollow(false);set({...defaultSettings,reset:s.reset+1});setHover(null)}}>Reset view</button>
      </div>
    </div>
    <div className="px-arch-options">
      <label>{s.mode==='logic'?'Component':'Drawing layer'}
        {s.mode==='logic'?<select aria-label="Component" value={s.selection} onChange={e=>{setHover(null);select(+e.target.value)}}>{assemblies.map((a,i)=><option key={a.label} value={i}>{a.label}</option>)}</select>:
          <select aria-label="Drawing layer" value={s.physicalLayer} onChange={e=>update({physicalLayer:+e.target.value})}>{m.layers.slice(0,7).map((a,i)=><option key={a.name} value={i}>{a.name}</option>)}</select>}
      </label><label><input type="checkbox" checked={s.isolate} onChange={()=>update({isolate:!s.isolate})}/>Isolate</label>
      {is3D&&<label>Separation<input type="range" min="0" max="1" step=".01" value={s.exploded} onChange={e=>{setFollow(false);update({exploded:+e.target.value})}}/></label>}
      {is3D&&motionOK&&<label><input type="checkbox" checked={follow} onChange={()=>setFollow(!follow)}/>Follow scroll</label>}
      {s.mode==='logic'&&is3D&&motionOK&&<label><input type="checkbox" checked={s.activity} onChange={()=>update({activity:!s.activity})}/>Trace path</label>}
    </div>
    {s.mode==='logic'?<div className="px-note"><div><span className="px-readout">{current.signal}</span><h3>{current.label}</h3></div><div><p>{current.text}</p><p className="px-relation">{current.relation}</p><a href={source(current.file)} target="_blank" rel="noreferrer">{current.file}</a></div></div>:
    <div className="px-note"><div><span className="px-readout">GDS {m.layers[s.physicalLayer].layer}/{m.layers[s.physicalLayer].datatype}</span><h3>{m.layers[s.physicalLayer].name}</h3></div><div><p>The routed projection retains the extracted planar geometry. Vertical spacing and substrate thickness are illustrative. Isolate this layer to study its extent.</p><a href="#/layout">Inspect database-grid vectors</a></div></div>}
    <p className="px-caption">{s.mode==='logic'?'The logical blocks show architectural relationships. Their positions, paths and heights are illustrative. The underlying texture is a projection of the release GDS.':'Colors distinguish mask layers. Material shading and layer separation aid inspection.'} {is3D?'Drag the assembly to orbit.':''}</p>
  </section>
}



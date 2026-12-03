import {useEffect,useRef,useState} from 'react'
import {instanceBox, loadVectors, mappingLink, resources, runLink, type Box, type LayoutIndex, type Manifest, type Point} from './data'
import {paint,projection,type Camera} from './paint'
import OriginalGds from './OriginalGds'

const limit=(v:number,min:number,max:number)=>Math.max(min,Math.min(v,max))
export default function Layout({m}:{m:Manifest}) {
  const initial=():Camera=>({center:[m.width/2,m.height/2],zoom:1})
  const [camera,setCamera]=useState<Camera>(initial)
  const [size,setSize]=useState([0,0]), [images,setImages]=useState<(HTMLImageElement|null)[]>([])
  const [active,setActive]=useState(m.layers.map(()=>true)),[index,setIndex]=useState<LayoutIndex|null>(null)
  const [density,setDensity]=useState(false),[cells,setCells]=useState(false),[measure,setMeasure]=useState(false)
  const [cursor,setCursor]=useState<Point>(initial().center),[points,setPoints]=useState<Point[]>([])
  const [selection,setSelection]=useState<{name:string;box:Box}|null>(null),[message,setMessage]=useState('')
  const shell=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const drag=useRef<{x:number;y:number;cam:Camera;distance:number}|null>(null)
  const view=projection(m,size[0],size[1],camera)
  const [retry,setRetry]=useState(0)
  const clampCenter=(p:Point):Point=>[limit(p[0],0,m.width),limit(p[1],0,m.height)]
  useEffect(()=>{
    if(!canvas.current)return
    const node=canvas.current
    const obs=new ResizeObserver(([e])=>setSize([e.contentRect.width,e.contentRect.height]))
    obs.observe(node);return()=>obs.disconnect()
  },[])
  useEffect(()=>{
    let live=true
    Promise.all(m.layers.map((_,i)=>new Promise<HTMLImageElement|null>(resolve=>{
      const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null)
      img.src=resources+`layer-${i}.webp`
    }))).then(imgs=>{if(live){setImages(imgs);if(imgs.some(i=>!i))setMessage('A layer preview could not be loaded. Open the original GDS to inspect all layers.')}})
    return()=>{live=false}
  },[m,retry])
  useEffect(()=>{
    let live=true
    if(camera.zoom<4&&!cells)return
    loadVectors().then(i=>{if(live)setIndex(i)}).catch(()=>{if(live)setMessage('Vector detail could not load. The layer overview remains available.')})
    return()=>{live=false}
  },[camera.zoom,cells,retry])
  useEffect(()=>{
    if(canvas.current) paint({canvas:canvas.current,width:size[0],height:size[1],dpr:Math.min(2,devicePixelRatio||1),camera,manifest:m,
      images,active,vectors:index,showCells:cells,density,points,pickedBox:selection?.box??null})
  },[active,camera,cells,density,images,index,m,points,selection,size])
  const zoom=(factor:number,pivot?:Point)=>{
    setCamera(old=>{
      const z=limit(old.zoom*factor,1,256)
      if(z===1)return initial()
      const p=pivot??old.center,ratio=old.zoom/z
      return {zoom:z,center:clampCenter([p[0]+(old.center[0]-p[0])*ratio,p[1]+(old.center[1]-p[1])*ratio])}
    })
  }
  useEffect(()=>{
    const node=canvas.current
    if(!node)return
    const onWheel=(e:WheelEvent)=>{
      if(document.activeElement!==node && !e.ctrlKey)return
      e.preventDefault()
      const rect=node.getBoundingClientRect()
      zoom(Math.exp(limit(-e.deltaY*.002,-1,1)),view.at(e.clientX-rect.left,e.clientY-rect.top))
    }
    node.addEventListener('wheel',onWheel,{passive:false}); return()=>node.removeEventListener('wheel',onWheel)
  })
  const mark=(p:Point)=>{
    if(p[0]<0||p[0]>m.width||p[1]<0||p[1]>m.height)return
    if(measure){setPoints(old=>old.length===1?[old[0],p]:[p]);return}
    if(camera.zoom<6){zoom(Math.max(6,12/camera.zoom),p);setCamera(old=>({...old,center:p}));return}
    if(index) {
      const hit=index.inspect(p)[0]
      setSelection(hit?{name:hit.cell.name,box:instanceBox(hit.cell.boundary??hit.cell.box,hit.ref)}:null)
      setMessage(hit?'':'No cell instance covers this location.')
    }
  }
  const reframe=()=>{setCamera(initial());setSelection(null);setMessage('')}
  function pan(dx:number,dy:number) {
    setCamera(old=>({...old,center:clampCenter([old.center[0]+dx/old.zoom*m.width*.1,old.center[1]+dy/old.zoom*m.height*.1])}))
  }
  const local=(e:React.PointerEvent<HTMLCanvasElement>):Point=>{
    const r=e.currentTarget.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]
  }
  const dist=points.length===2?Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]):null
  const bin=m.density[limit(Math.floor(cursor[1]/m.height*20),0,19)][limit(Math.floor(cursor[0]/m.width*48),0,47)]
  const fullscreen=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await shell.current?.requestFullscreen()}
    catch{setMessage('Fullscreen is unavailable in this browser.')}
  }
  return <section className="px-layout" aria-label="GDS layout explorer">
    <div className="px-instrument" ref={shell}>
      <div className="px-panel-title"><span>Orthographic inspection</span><span className="px-readout">µm · GDSII</span></div>
      <div className="px-layout-grid"><div className="px-drawing">
      <canvas ref={canvas} tabIndex={0} aria-label="Routed GDS. Click to zoom or inspect a cell. Drag to pan. Arrow keys pan, plus and minus zoom, Enter inspects the center, Home fits the layout." onKeyDown={e=>{
        const keys:Record<string,()=>void>={'+':()=>zoom(2),'=':()=>zoom(2),'-':()=>zoom(.5),ArrowLeft:()=>pan(-1,0),ArrowRight:()=>pan(1,0),ArrowDown:()=>pan(0,-1),ArrowUp:()=>pan(0,1),Home:reframe,Enter:()=>mark(camera.center)}
        if(keys[e.key]){e.preventDefault();keys[e.key]()}
      }} onPointerDown={e=>{
        e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId)
        const [x,y]=local(e);drag.current={x,y,cam:camera,distance:0}
      }} onPointerMove={e=>{
        const [x,y]=local(e);setCursor(view.at(x,y))
        if(!drag.current)return
        const d=drag.current,dx=x-d.x,dy=y-d.y;d.distance=Math.max(d.distance,Math.hypot(dx,dy))
        if(d.distance>3)setCamera({zoom:d.cam.zoom,center:clampCenter([d.cam.center[0]-dx/view.scale,d.cam.center[1]+dy/view.scale])})
      }} onPointerUp={e=>{
        const d=drag.current;drag.current=null
        if(d&&d.distance<4){const [x,y]=local(e);mark(view.at(x,y))}
      }} onPointerCancel={()=>{drag.current=null}} />
      <div className="px-toolbar" aria-label="Layout tools">
        <button aria-label="Zoom out" disabled={camera.zoom<=1} onClick={()=>zoom(.5)}>−</button>
        <span className="px-zoom">{camera.zoom.toFixed(camera.zoom<10?1:0)}×</span>
        <button aria-label="Zoom in" disabled={camera.zoom>=256} onClick={()=>zoom(2)}>+</button>
        <button onClick={reframe}>Fit</button><button aria-pressed={measure} onClick={()=>{setMeasure(!measure);setPoints([])}}>Measure</button>
        {document.fullscreenEnabled&&<button onClick={fullscreen}>Fullscreen</button>}
      </div>
      </div><aside className="px-layers"><h3>Display layers</h3>
        {m.layers.map((l,i)=><label key={l.name}><input type="checkbox" checked={active[i]} onChange={()=>setActive(a=>a.map((v,k)=>k===i?!v:v))}/><i style={{background:l.color}}/>{l.name}<small>{l.layer}/{l.datatype}</small></label>)}
        <hr/><label><input type="checkbox" checked={cells} onChange={()=>{setCells(!cells);if(!cells&&camera.zoom<6)zoom(8/camera.zoom)}}/>Cell outlines</label>
        <label><input type="checkbox" checked={density} onChange={()=>setDensity(!density)}/>Cell density</label>
      </aside></div>
      <div className="px-status"><span>X {cursor[0].toFixed(2)} · Y {cursor[1].toFixed(2)} µm</span>
        <span>{camera.zoom<6?'Raster overview':index?'Database-grid vectors':'Loading vector detail…'}</span></div>
    </div>
    <div className="px-hints" aria-live="polite">
      {measure && <p>{dist!==null?`Distance ${dist.toFixed(3)} µm. Select another point to start again.`:points.length?'Select the second endpoint.':'Select two endpoints on the layout. Enter places an endpoint at the center.'}</p>}
      {density&&<p>Density overlay · {bin} standard-cell centers in the cursor bin. The 48 × 20 grid excludes fill and decoupling cells. Brighter bins contain more centers.</p>}
      {selection&&<p>GDS cell <code>{selection.name}</code> · boundary {((selection.box[2]-selection.box[0])/1000).toFixed(3)} × {((selection.box[3]-selection.box[1])/1000).toFixed(3)} µm</p>}
      {message&&<p>{message} <button onClick={()=>{setMessage('');setRetry(n=>n+1)}}>Reload data</button></p>}
    </div>
    <p className="px-caption">Select a point to magnify, then select a cell to inspect its hierarchy name. Drag to pan. Focus the canvas for scroll zoom and keyboard controls. Exact polygon vertices are available from 6×.</p>
    <div className="px-meta-grid"><div><h3>Geometry provenance</h3><p>The original GDS came from the M6 Tiny Tapeout submission bundle. Each visible routing layer uses its PDK layer and datatype. Cell outlines use the local placement boundary. Logic-block placement is unspecified.</p>
      <div className="px-links"><OriginalGds/><a href={mappingLink} target="_blank" rel="noreferrer">PDK layer mapping</a></div></div>
      <dl><div><dt>prBoundary</dt><dd>{m.width} × {m.height} µm</dd></div><div><dt>Cell definitions</dt><dd>{m.cellDefinitions}</dd></div>
        <div><dt>Direct references</dt><dd>{m.instances.toLocaleString('en-US')}</dd></div><div><dt>CI archive</dt><dd><a href={runLink+'/artifacts/14493101485'} target="_blank" rel="noreferrer">tt_submission</a></dd></div></dl></div>
    <details className="px-technical"><summary>Coordinate system and artifact identity</summary><p>Coordinates are micrometers from the lower-left design boundary. Vectors retain the 1 nm GDS database grid, cell reference transforms, four drawing metals and three via cuts. Direct references include via and filler placements. A scale bar and measurement line use the same layout transform.</p><p>Uncompressed GDS SHA-256 <code>{m.gdsSha256}</code></p><a href={resources+'manifest.json'}>Extraction manifest</a></details>
  </section>
}

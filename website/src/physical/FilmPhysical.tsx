import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from 'react'
import {routingImage,type SceneSettings} from './assembly'
const Scene=lazy(()=>import('./Scene'))
const ignore=()=>{}
class FilmBoundary extends Component<{poster:ReactNode;children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.poster:this.props.children}
}
/** A stateless camera and explosion timeline driven by the audio playhead. */
export default function FilmPhysical({progress,layout=false,reduced=false}:{progress:number;layout?:boolean;reduced?:boolean}) {
  const t=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0
  const p=t*t*(3-2*t)
  const [available,setAvailable]=useState(false)
  useEffect(()=>{
    if(reduced)return
    try {const node=document.createElement('canvas'),gl=node.getContext('webgl2')
      setAvailable(!!gl);gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }catch{setAvailable(false)}
  },[reduced])
  const poster=<img src={routingImage} alt="Projection of the qualified M6 GDS metal layers" style={{width:'100%',height:'100%',objectFit:'contain',display:'block'}}/>
  const scene:SceneSettings={mode:layout?'routing':'logic',selection:Math.min(3,Math.floor(p*4)),physicalLayer:4,
    exploded:layout?.68*Math.sin(Math.PI*p):.78*p,isolate:false,orthographic:false,wire:false,
    activity:false,zoom:.9+p*.08,yaw:-.44+p*.75,reset:0,scroll:0}
  return <div role="img" aria-label={layout?'Camera orbit over the M6 routed layers. Vertical spacing is illustrative.':'Conceptual assembly of the MORPH architecture.'}
    style={{width:'100%',height:'100%',minHeight:'12rem',pointerEvents:'none'}}>
    {reduced||!available?poster:<FilmBoundary poster={poster}><Suspense fallback={poster}><Scene s={scene} select={ignore} hover={ignore} layer={ignore} onFailure={()=>setAvailable(false)}/></Suspense></FilmBoundary>}
  </div>
}

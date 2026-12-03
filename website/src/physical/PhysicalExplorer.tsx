import {lazy,Suspense,useEffect,useState} from 'react'
import {loadManifest,runLink,type Manifest} from './data'
import OriginalGds from './OriginalGds'
import './physical.css'
const Architecture=lazy(()=>import('./Architecture'))
const Layout=lazy(()=>import('./Layout'))
export default function PhysicalExplorer({view}:{view:'architecture'|'layout'}){
  const [m,setM]=useState<Manifest|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0)
  useEffect(()=>{let live=true;loadManifest().then(man=>{if(live)setM(man)}).catch(()=>{if(live)setError('Layout metadata could not be loaded.')});return()=>{live=false}},[attempt])
  return <article className="px-page"><header className="px-header"><div className="px-section-label"><i/>{view==='architecture'?'Architecture explorer':'Physical design explorer'}</div>
    <h1>{view==='architecture'?'Inside the fabric.':'The routed layout.'}</h1>
    <p>{view==='architecture'?'Inspect the instruction store, temporal engine, capture buffer and pin interface. Switch to the routed stack to explore their physical implementation as a whole.':'Inspect the metal routes, via cuts and cell boundaries from the qualified M6 submission in design coordinates.'}</p>
    <div className="px-ident"><a href={runLink} target="_blank" rel="noreferrer">M6 · f61366b</a><span>IHP SG13CMOS5L</span><a href={view==='architecture'?'#/layout':'#/architecture'}>{view==='architecture'?'Open GDS explorer':'Open architecture explorer'}</a></div>
    </header>{error?<p role="alert">{error} <button onClick={()=>{setError('');setAttempt(a=>a+1)}}>Retry</button> <OriginalGds/></p>:
    m?<Suspense fallback={<p role="status">Opening inspection view…</p>}>{view==='architecture'?<Architecture m={m}/>:<Layout m={m}/>}</Suspense>:<p role="status">Reading layout metadata…</p>}
  </article>
}

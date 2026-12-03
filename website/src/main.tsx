import React, {lazy, Suspense, useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BookOpen, Box, CircuitBoard, Clapperboard, ExternalLink, FileCode2, Github, Layers3, Menu, Microscope, Network, Play, Search, Tag, Waves, X} from 'lucide-react'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './site.css'

const Reference=lazy(()=>import('./reference/Reference'))
const Protocol=lazy(()=>import('./protocol/ProtocolExplorer'))
const Physical=lazy(()=>import('./physical/PhysicalExplorer'))
const Cinema=lazy(()=>import('./cinema/Cinema'))
export const pin='f61366b14cb5677476c5b029c5d621502015c400'
const repo='https://github.com/Vlastimir0500/MORPH'
const release=repo+'/tree/'+pin
const base=import.meta.env.BASE_URL

function Logo(){return <a className="identity" href="#/" aria-label="MORPH home"><img width="31" height="31" src={base+'mark.svg'} alt=""/><strong>MORPH</strong></a>}
const routes=[['','Overview'],['lab','Protocol lab'],['layout','Physical layout'],['docs','Documentation']]
function Header({page}:{page:string}){
  const [menu,setMenu]=useState(false)
  useEffect(()=>{setMenu(false)},[page])
  return <header className="mast"><div className="mast-inner"><Logo/><span className="brand-suffix">Engineering atlas</span><nav aria-label="Main navigation" className={menu?'head-nav open':'head-nav'}>{routes.map(([url,title])=><a href={'#/'+url} key={url} aria-current={page===url?'page':undefined} onClick={()=>setMenu(false)}>{title}</a>)}</nav><div className="head-extra"><a className="repo-link" aria-label="GitHub repository" href={repo}><Github size={16}/><span>Repository</span><ExternalLink size={12}/></a><button aria-expanded={menu} aria-label={menu?'Close navigation':'Open navigation'} className="nav-toggle" onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button></div></div></header>
}
function Preview({kind}:{kind:'arch'|'wave'|'gds'}){
  if(kind==='gds')return <div className="instrument-plate gds-plate"><img src={base+'physical/routing.webp'} loading="lazy" alt="Routed metal layers in the M6 GDS"/></div>
  if(kind==='wave')return <div className="instrument-plate"><svg viewBox="0 0 380 120" aria-label="Timing diagram illustration" role="img"><g stroke="#39363e" strokeDasharray="2 6">{[40,80,120,160,200,240,280,320,360].map(x=><path key={x} d={`M${x} 10v100`}/>)}</g><g fill="none" strokeWidth="2" strokeLinejoin="round"><path stroke="#b5aed7" d="M0 39H28V21H53V39H78V21H103V39H128V21H153V39H178V21H203V39H228V21H253V39H278V21H303V39H328V21H353V39H380"/><path stroke="#c5a572" d="M0 71H28V53H78V71H128V53H153V71H203V53H253V71H353V53H380"/><path stroke="#8b8995" d="M0 96H15V84H365V96H380"/></g><path stroke="#b5aed7" d="M178 4v110"/><path fill="#b5aed7" d="m173 4 5 8 5-8z"/></svg></div>
  return <div className="instrument-plate"><svg viewBox="0 0 380 120" role="img" aria-label="Conceptual diagram of instruction memory connected to the execution engine"><g fill="none" stroke="#786e59" strokeWidth="1.3">{[0,1,2,3,4,5,6,7].map(i=><path key={i} d={`M0 ${14+i*12}h${69+i*2}l18 18h42M248 ${37+i*7}h${33-i*2}l26 -20h78`}/>)}</g><g stroke="#c5a572" fill="#1d1b19"><rect x="123" y="18" width="125" height="84"/><rect x="130" y="25" width="111" height="70" fill="none"/></g><g fill="none" stroke="#998566">{Array.from({length:11},(_,i)=><path key={i} d={`M${137+i*9} 12v6m0 84v6`}/>)}</g><text x="186" y="64" textAnchor="middle" fontFamily="monospace" fill="#d4c6a7" fontSize="14" letterSpacing="2">V2 ENGINE</text></svg></div>
}
function Home(){return <>
<section className="hero-wrap"><div className="atlas-width hero">
<div className="hero-copy"><div className="eyebrow"><span className="gold-bar"/>Architecture monograph <i>/</i> M6</div>
<h1>The temporal<br/><em>protocol engine.</em></h1>
<p className="hero-sub">MORPH is a reprogrammable digital fabric. Its firmware defines when eight protocol pins drive, sample, wait, and release.</p>
<div className="hero-actions"><a className="btn primary" href="#/cinema"><Play size={16} fill="currentColor"/>Cinematic experience</a><a className="btn secondary" href="#/docs"><BookOpen size={17}/>Read documentation</a></div>
<a className="release-note" href={release}><Tag size={13}/>morph-x-m6-v0.7<span>·</span>f61366b<ExternalLink size={11}/></a>
</div><figure className="hero-plate"><span className="plate-kicker"><span className="cross">+</span> ASIC STUDY</span><div className="grid-field"/><img className="chip-cover" fetchPriority="high" src={base+'media/package.webp'} width="1500" height="1000" alt="Oblique conceptual illustration of an exposed MORPH circuit in a graphite and gold package"/><figcaption><span><span className="cross">+</span> Conceptual package study</span><a href="#/architecture"><Box size={15}/> Inspect architecture</a></figcaption></figure></div></section>
<section className="metric-band" aria-label="Architecture specifications"><div className="atlas-width metrics">{[
['16','bit','Instruction width','docs/isa'],['64','words','Instruction memory','docs/architecture'],['8','pins','Digital interface','docs/architecture'],['20','ns','Clock constraint','docs/physical-design']].map(([num,unit,label,path])=><a href={'#/'+path} key={label}><span className="metric-number">{num}<small>{unit}</small></span><span className="metric-label">{label}</span></a>)}</div></section>
<section className="atlas-width instruments"><div className="sec-heading"><div><div className="eyebrow"><span className="gold-bar"/>Interactive research</div><h2>Explore the hardware</h2></div><a className="minor-link" href="#/docs/verification"><Microscope size={16}/>Verification evidence</a></div>
<div className="instrument-grid">{([['arch','Architecture explorer','Inspect the logical modules and follow their connections to the RTL.','architecture',Box],['wave','Protocol laboratory','Step through firmware alongside recorded pin values and output enables.','lab',Waves],['gds','Physical layout','Inspect the released GDS by layer, cell, and physical coordinate.','layout',Layers3]] as const).map(([kind,title,desc,url,Icon])=><a href={'#/'+url} className="instrument" key={url}><Preview kind={kind}/><div className="instrument-desc"><Icon size={17}/><h3>{title}</h3><p>{desc}</p></div></a>)}</div></section>
<section className="atlas-width further"><h2>Engineering reference</h2><div>{([['Temporal ISA','isa',FileCode2],['Capture and replay','replay',Network],['Methods and limitations','docs/results',CircuitBoard],['Reproduce the release','docs/reproducibility',BookOpen]] as const).map(([title,href,I])=><a href={'#/'+href} key={href}><I size={16}/>{title}</a>)}</div></section></>}
function Footer(){return <footer className="atlas-width site-foot"><Logo/><span>Modular Open Reprogrammable Protocol Hardware</span><a href="#/docs/reproducibility">Release provenance</a></footer>}
function split(){return window.location.hash.replace(/^#\/?/,'').split('/')}
function App(){
 const [[page,slug],go]=useState(split);const main=useRef<HTMLElement>(null)
 const [motion,setMotion]=useState(()=>{try{return localStorage.getItem('morph-motion')??(matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full')}catch{return 'reduced'}})
 useEffect(()=>{document.documentElement.dataset.motion=motion;try{localStorage.setItem('morph-motion',motion)}catch{}},[motion])
 useEffect(()=>{const change=()=>{go(split());window.scrollTo(0,0);main.current?.focus({preventScroll:true})};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[])
 useEffect(()=>{document.title=(slug||page||'Engineering atlas').replaceAll('-',' ')+' · MORPH'},[page,slug])
 let content
 switch(page){
 case '':content=<Home/>;break
 case 'docs':content=<Reference slug={slug}/>;break
 case 'lab':case 'isa':case 'replay':content=<Protocol key={page} view={page}/>;break
 case 'layout':case 'architecture':content=<Physical key={page} view={page}/>;break
 case 'cinema':content=<Cinema slug={slug} reduced={motion==='reduced'}/>;break
 default:content=<section className="atlas-width missing"><h1>Section unavailable</h1><a href="#/docs"><Search size={16}/> Search the engineering reference</a></section>
 }
 return <><a className="skip" href="#main" onClick={e=>{e.preventDefault();main.current?.focus()}}>Skip to content</a><Header page={page}/><main id="main" ref={main} tabIndex={-1}><Suspense fallback={<div className="loading" role="status">Loading instrument…</div>}>{content}</Suspense></main><div className="atlas-width motion-setting"><button type="button" aria-pressed={motion==='reduced'} onClick={()=>setMotion(motion==='full'?'reduced':'full')}><Clapperboard size={14}/>Reduced motion {motion==='reduced'?'on':'off'}</button></div><Footer/></>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>)

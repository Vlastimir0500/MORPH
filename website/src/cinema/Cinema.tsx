import {useEffect,useRef,useState} from 'react'
import {BookOpen, Captions, Check, ChevronLeft, ChevronRight, ExternalLink, Mouse, Pause, Play, SkipForward, Volume2, VolumeX} from 'lucide-react'
import script from './script.json'
import timings from './timings.json'
import Diagram from './Diagram'
import './cinema.css'

const base=import.meta.env.BASE_URL
const source='https://github.com/Vlastimir0500/MORPH/blob/f61366b14cb5677476c5b029c5d621502015c400/'
const format=(s:number)=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const labRoutes:Record<string,string>={architecture:'architecture',isa:'isa',protocols:'lab','morph-x':'replay','physical-design':'layout'}
export function cueAt(t:number,bounds:number[]){return Math.min(bounds.length-2,Math.max(0,bounds.filter(x=>x<=t).length-1))}
export default function Cinema({slug,reduced}:{slug?:string;reduced:boolean}){
 const index=Math.max(0,script.findIndex(s=>s.slug===slug)), chapter=script[index], bounds=timings[index], duration=bounds[bounds.length-1]
 const audio=useRef<HTMLAudioElement>(null), scroller=useRef<HTMLDivElement>(null)
 const [time,setTime]=useState(0),[playing,setPlaying]=useState(false),[spoken,speak]=useState(false),[caption,setCaption]=useState(true),[volume,setVolume]=useState(.8),[speed,setSpeed]=useState(1),[scrollMode,setScrollMode]=useState(false),[error,setError]=useState(''),[transcript,setTranscript]=useState(false)
 const actualRate=speed*(!spoken&&index===0?duration/13:1)
 useEffect(()=>{const a=audio.current;if(!a)return;a.volume=volume;a.muted=!spoken;a.playbackRate=actualRate},[actualRate,spoken,speed,volume,index])
 useEffect(()=>{const a=audio.current;if(!a)return;setError('');setTime(0);setPlaying(false);a.currentTime=0;a.muted=!spoken;a.playbackRate=actualRate;if(!scrollMode&&!reduced){void a.play().catch(()=>setPlaying(false))}return()=>{a.pause()}},[index]) // Input toggles preserve the current playhead.
 useEffect(()=>{if(!playing)return;let id=0;const frame=()=>{setTime(audio.current?.currentTime||0);id=requestAnimationFrame(frame)};id=requestAnimationFrame(frame);return()=>cancelAnimationFrame(id)},[playing])
 useEffect(()=>{if(!scrollMode)return;const onScroll=()=>{const el=scroller.current,a=audio.current;if(!el||!a||a.readyState===0)return;const rect=el.getBoundingClientRect(),travel=Math.max(1,rect.height-Math.min(innerHeight*.72,550));const t=Math.max(0,Math.min(1,-rect.top/travel))*duration;if(Math.abs(a.currentTime-t)>.05)a.currentTime=t;setTime(t)};addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',onScroll);return()=>{removeEventListener('scroll',onScroll);removeEventListener('resize',onScroll)}},[scrollMode,duration])
 const jump=(t:number)=>{setScrollMode(false);const a=audio.current;if(a&&a.readyState){a.currentTime=t;setTime(t)}}
 const toggle=()=>{const a=audio.current;if(!a)return;setScrollMode(false);if(playing)a.pause();else{if(a.ended)a.currentTime=0;void a.play().catch(()=>setError('Playback is unavailable. The transcript and diagrams are available below.'))}}
 const next=()=>{if(index<script.length-1)location.hash='/cinema/'+script[index+1].slug;else location.hash='/docs/reproducibility'}
 const cue=cueAt(time,bounds),fraction=time/duration,local=(time-bounds[cue])/(bounds[cue+1]-bounds[cue])
 return <article className="cinema atlas-width"><div className="film-title"><div><div className="eyebrow"><span className="gold-bar"/>Cinematic experience</div><h1>{chapter.heading}</h1></div><a className="minor-link" href={'#/docs/'+(index?chapter.slug:'problem')}><BookOpen size={16}/>Technical documentation</a></div>
 <div className="film-grid"><div className="film-column"><div ref={scroller} className={scrollMode?'film-scroll active':'film-scroll'}><div className="film-stage" onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key===' '){e.preventDefault();toggle()}if(e.key==='ArrowRight')jump(Math.min(duration,time+2));if(e.key==='ArrowLeft')jump(Math.max(0,time-2))}} tabIndex={0} role="group" aria-label="Film scene. Space plays or pauses. Arrow keys seek.">
 <div className="film-hud"><span>{index?('Chapter '+String(index).padStart(2,'0')):'Opening sequence'}</span>{index===0&&<button onClick={next}>Skip intro <SkipForward size={12}/></button>}</div>
 <div className="film-drawing"><Diagram slug={chapter.slug} p={fraction} cue={cue} local={local} reduced={reduced}/></div>
 {caption&&<div className="film-caption" aria-label="Closed captions">{chapter.cues[cue]}</div>}</div></div>
 <audio key={chapter.slug} ref={audio} preload="metadata" src={base+'media/voice/'+chapter.slug+'.mp3'} muted={!spoken} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);next()}} onError={()=>{setPlaying(false);setError('Audio could not load. Read the transcript or use the chapter list.')}}/>
 <div className="film-transport"><div className="scrub-line"><span>{format(time/(index===0&&!spoken?duration/13:1))}</span><input type="range" step=".01" value={Math.min(time,duration)} min="0" max={duration} aria-label="Seek playback" onChange={e=>jump(Number(e.target.value))}/><span>{format(index===0&&!spoken?13:duration)}</span></div>
 <div className="film-controls"><button aria-label={playing?'Pause playback':'Play playback'} onClick={toggle}>{playing?<Pause size={17}/>:<Play size={17}/>}</button><button aria-pressed={spoken} onClick={()=>speak(!spoken)}>{spoken?<Volume2 size={16}/>:<VolumeX size={16}/>}<span>Narration {spoken?'on':'off'}</span></button><label className="volume"><span className="sr-only">Volume</span><input type="range" min="0" max="1" step=".025" value={volume} aria-label="Volume" onChange={e=>setVolume(Number(e.target.value))}/></label><select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.75,1,1.25,1.5,2].map(x=><option key={x} value={x}>{x}×</option>)}</select><button aria-pressed={caption} aria-label="Closed captions" onClick={()=>setCaption(!caption)}><Captions size={17}/></button><button aria-pressed={scrollMode} onClick={()=>{audio.current?.pause();setScrollMode(!scrollMode)}}><Mouse size={15}/><span>Scroll to seek</span></button></div>
 {scrollMode&&<p className="film-note" role="status">Scroll through the pinned scene to move its playhead.</p>}{error&&<p className="film-note" role="status">{error}</p>}</div>
 <div className="film-supp"><button onClick={()=>setTranscript(!transcript)} aria-expanded={transcript}>Chapter transcript</button>{chapter.source&&<a href={source+chapter.source}>Pinned source <ExternalLink size={12}/></a>}{labRoutes[chapter.slug]&&<a href={'#/'+labRoutes[chapter.slug]}>Open instrument</a>}</div>
 {transcript&&<ol className="transcript">{chapter.cues.map((c,i)=><li key={c}><button onClick={()=>jump(bounds[i])}>{format(bounds[i])}</button><p>{c}</p></li>)}</ol>}
 <div className="film-pager">{index>0&&<a href={'#/cinema/'+script[index-1].slug}><ChevronLeft size={15}/>Previous chapter</a>}<button onClick={next}>{index===script.length-1?'Open reproduction guide':'Next chapter'}<ChevronRight size={15}/></button></div>
 </div><nav className="film-index" aria-label="Film chapters"><h2>Chapter index</h2>{script.map((s,i)=><a key={s.slug} href={'#/cinema/'+s.slug} aria-current={i===index?'page':undefined}><span>{i===0?<Play size={12}/>:String(i).padStart(2,'0')}</span>{s.title}{i===index&&<Check size={12}/>}</a>)}</nav></div>
 </article>
}

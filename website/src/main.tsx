import {StrictMode, useEffect, useState} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import 'katex/dist/katex.min.css'
import './styles.css'
import {Github} from 'lucide-react'
import {Stage, reducedMotion} from './scene/Stage'
import {CHAPTERS} from './scene/choreography'
import {Dock} from './ui/Dock'
import {Hero, Inside, Execution} from './chapters/Opening'
import {Mathematics} from './chapters/Mathematics'
import {Analyzer} from './chapters/Analyzer'
import {Adaptability} from './chapters/Adaptability'
import {Replay} from './chapters/Replay'
import {Verification} from './chapters/Verification'
import {Physical} from './chapters/Physical'
import {Benchmarks} from './chapters/Benchmarks'
import {Footer, Research} from './chapters/Research'
import {REPO} from './data'
import {sim} from './sim/clock'
import {sound} from './audio/sound'
import {SoundControl} from './ui/SoundControl'

function Rail() {
  const [active, setActive] = useState('hero')
  useEffect(() => {
    const io = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) setActive(e.target.id)
    }, {rootMargin: '-45% 0px -50% 0px'})
    CHAPTERS.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])
  // the music follows the chapter, and the replay chapter runs its own program; passing through quickly starts neither
  useEffect(() => {
    const timer = setTimeout(() => { sound.arrive(active); sim.cue(active === 'replay' ? 'replay' : null) }, 220)
    return () => clearTimeout(timer)
  }, [active])
  return <nav className="rail" aria-label="Chapters">
    <ol>{CHAPTERS.map(([id, title], i) => <li key={id}><a href={'#' + id} aria-current={active === id ? 'step' : undefined}>
      <span className="rail-n">{String(i).padStart(2, '0')}</span><span className="rail-t">{title}</span></a></li>)}</ol>
  </nav>
}

function Top() {
  return <header className="top">
    <a href="#hero" className="top-mark" aria-label="MORPH, back to top"><svg viewBox="0 0 32 32" width="22" height="22" aria-hidden><path d="M4 24V8l6 9 6-9 6 9 6-9v16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="miter"/></svg>MORPH</a>
    <span className="top-tag">temporal protocol engine · competition entry</span>
    <SoundControl/>
    <a className="top-link" href={REPO} aria-label="Repository"><Github size={15}/><span>Repository</span></a>
  </header>
}

function App() {
  useEffect(() => {
    if (reducedMotion()) sim.play(false)
    sim.start()
  }, [])
  return <>
    <a className="skip" href="#inside">Skip to content</a>
    <Stage/>
    <Top/>
    <Rail/>
    <main>
      <Hero/>
      <Inside/>
      <Execution/>
      <Mathematics/>
      <Analyzer/>
      <Adaptability/>
      <Replay/>
      <Verification/>
      <Physical/>
      <Benchmarks/>
      <Research/>
    </main>
    <Footer/>
    <Dock/>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>)

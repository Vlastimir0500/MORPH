import {useEffect} from 'react'
import {Pause, Play, RotateCcw, SkipBack, SkipForward, ChevronRight} from 'lucide-react'
import {formatSlowdown, sim, useSim} from '../sim/clock'
import {decode, hex, PHASES} from '../sim/engine'
import {programs} from '../data'
import {shortName} from './Machine'

/** The transport for the one shared simulation every view on the page follows. */
export function Dock() {
  const s = useSim(x => ({
    id: x.program.id, label: x.program.label, cycle: x.cycle, phase: x.trace.phase[x.index], pc: x.trace.pc[x.index], ir: x.trace.ir[x.index],
    out: x.trace.out[x.index] & x.trace.oe[x.index], playing: x.playing, speed: x.speed, rate: x.rate, warping: x.warping, compress: x.compress, slow: x.slowdown,
  }))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return
      if (e.key === ' ' && (['BUTTON', 'SUMMARY', 'A'].includes(el.tagName))) return
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); sim.toggle() }
      else if (e.key === '.') sim.step(1)
      else if (e.key === ',') sim.step(-1)
      else if (e.key === ']') sim.stepInstruction(1)
      else if (e.key === '[') sim.stepInstruction(-1)
      else if (e.key === 'r') sim.reset()
      else if (e.key === '+' || e.key === '=') sim.setSpeed(sim.speed * 2)
      else if (e.key === '-') sim.setSpeed(sim.speed / 2)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const time = (s.cycle * 20) / 1000
  return <aside className="dock" aria-label="Simulation controls">
    <div className="dock-row">
      <div className="dock-prog">
        <select aria-label="Program" value={s.id} onChange={e => sim.setProgram(e.target.value)}>
          {!programs.some(p => p.id === s.id) && <option value={s.id}>{s.label}</option>}
          {programs.map(p => <option key={p.id} value={p.id}>{shortName(p.id)}{p.kind === 'postfreeze' ? ' · post-freeze' : ''}</option>)}
        </select>
      </div>
      <div className="dock-buttons">
        <button onClick={() => sim.reset()} aria-label="Reset to cycle 1" title="Reset (R)"><RotateCcw size={15}/></button>
        <button onClick={() => sim.stepInstruction(-1)} aria-label="Previous instruction" title="Previous instruction ([)"><SkipBack size={15}/></button>
        <button className="primary" onClick={() => sim.toggle()} aria-label={s.playing ? 'Pause' : 'Play'} title="Play / pause (space)">
          {s.playing ? <Pause size={16}/> : <Play size={16}/>}</button>
        <button onClick={() => sim.step(1)} aria-label="Next cycle" title="Next cycle (.)"><ChevronRight size={15}/></button>
        <button onClick={() => sim.stepInstruction(1)} aria-label="Next instruction" title="Next instruction (])"><SkipForward size={15}/></button>
      </div>
      <dl className="dock-state">
        <div className="n"><dt>cycle</dt><dd data-testid="cycle">{s.cycle.toLocaleString('en')}</dd></div>
        <div className="n t"><dt>time</dt><dd>{time < 1000 ? time.toFixed(2) + ' µs' : (time / 1000).toFixed(3) + ' ms'}</dd></div>
        <div className="state"><dt>state</dt><dd className={'st st' + s.phase} data-testid="state">{PHASES[s.phase]}</dd></div>
        <div><dt>pc</dt><dd data-testid="pc">{s.pc.toString().padStart(2, '0')}</dd></div>
        <div className="ir"><dt>instruction</dt><dd data-testid="ir">{hex(s.ir)} <span>{decode(s.ir).asm}</span></dd></div>
        <div><dt>uio</dt><dd data-testid="uio">{hex(s.out, 2)}</dd></div>
      </dl>
      <div className="dock-speed">
        <label><span>speed</span>
          <input type="range" min={-1} max={14} step={0.25} value={Math.log2(s.speed)} aria-label="Simulated cycles per second"
            aria-valuetext={`${Math.round(s.speed)} cycles per second`} onChange={e => sim.setSpeed(2 ** +e.target.value)}/>
        </label>
        <p><b>{s.rate < 10 ? s.rate.toFixed(1) : Math.round(s.rate).toLocaleString('en')}</b> cycles/s, <b>{formatSlowdown(s.slow)}×</b> slower<span> than 50 MHz</span></p>
        <label className="toggle"><input type="checkbox" checked={s.compress} onChange={e => sim.setCompress(e.target.checked)}/>
          <span>compress quiet stretches{s.warping && <em> · now</em>}</span></label>
      </div>
    </div>
  </aside>
}

import {useEffect, useRef, useState} from 'react'
import {ArrowDown} from 'lucide-react'
import {formal, meta, postfreeze, SIGNOFF_RUN, tree} from '../data'
import {focusBlock} from '../scene/Stage'
import {FSM, MemoryMap, Listing, ProgramChoice, StepLedger, Tex} from '../ui/Machine'
import {Timeline} from '../ui/Timeline'
import {useSim} from '../sim/clock'
import {Chapter} from './Chapter'

const hwCycles = postfreeze.reduce((a, p) => a + (p.hwComparedCycles ?? 0), 0)

export function Hero() {
  return <section id="hero" className="chapter hero" aria-labelledby="hero-title">
    <div className="hero-copy">
      <h1 id="hero-title" className="wordmark">MORPH</h1>
      <p className="hero-name">Modular Open Reprogrammable Protocol Hardware</p>
      <p className="hero-lede">A temporal engine for Tiny Tapeout: eight pins, a 64-word program, and a cycle-cost model
        <em> proved</em> on the RTL that was signed off. New protocols are compiled for the frozen chip from datasheet windows, each with a certificate.</p>
      <dl className="hero-facts">
        <div><dt>program memory</dt><dd>64 × 16 bit</dd></div>
        <div><dt>protocol pins</dt><dd>8</dd></div>
        <div><dt>target clock</dt><dd>50 MHz</dd></div>
        <div><dt>timing theorems</dt><dd>T1–T5 proved</dd></div>
        <div><dt>post-freeze protocols</dt><dd>{postfreeze.length}</dd></div>
        <div><dt>netlist ≡ model</dt><dd>{hwCycles.toLocaleString('en')} cycles</dd></div>
      </dl>
      <a className="scroll-cue" href="#inside"><ArrowDown size={15}/> Enter the chip</a>
      <p className="provenance-note">The die is drawn from the GDS and DEF of <a href={SIGNOFF_RUN}>signoff run 44727701671</a>, and its lit
        flip-flops hold the state of the running program. Colours, light, height and the moving data paths are illustrative.
        MORPH has not been fabricated; nothing here is a measurement of silicon.</p>
    </div>
  </section>
}

const BLOCKS: [string, string, string][] = [
  ['program_memory', 'Instruction memory', 'Sixty-four 16-bit words held in flip-flops; there is no SRAM macro. The program is written through the input pins before a run.'],
  ['sequencer', 'Temporal execution engine', 'Program counter, instruction register, one counted loop and the FSM FETCH → EXEC → WAIT_STATE / EDGE_WAIT.'],
  ['timing_engine', 'Timing engine', 'An 8-bit down-counter: WAIT n costs exactly n + 2 cycles (T1).'],
  ['input_synchronizer', 'Input synchronizers', 'Two flip-flops per pin plus the previous level; EDGE resumes exactly 4 cycles after the input changes (T4).'],
  ['datapath', 'Datapath', 'An 8-bit shift register and a 1-bit sample register, used by DRIVE_SHIFT, OD_SHIFT, SAMPLE and SHIFT.'],
  ['gpio_output', 'GPIO outputs', 'Value and enable per pin. Any fault clears every enable; the top level keeps uio_oe at 0 during reset and programming.'],
  ['capture_buffer', 'Trace capture', 'Eight 32-bit records of input changes with 16-bit timestamps, read back over uo_out. Added in MORPH X.'],
]

export function Inside() {
  const ff = meta.flipflops as Record<string, number>
  const list = useRef<HTMLOListElement>(null)
  const [active, setActive] = useState(-1)
  useEffect(() => {
    // the block nearest the middle of the window is the one lit on the die
    const pick = () => {
      const el = list.current
      if (!el) return
      const mid = window.innerHeight / 2, r = el.getBoundingClientRect()
      let best = -1, d = Infinity
      if (r.top < mid + 120 && r.bottom > mid - 60) [...el.children].forEach((li, k) => {
        const q = li.getBoundingClientRect(), e = Math.abs((q.top + q.bottom) / 2 - mid)
        if (e < d) { d = e; best = k }
      })
      setActive(best)
    }
    pick()
    window.addEventListener('scroll', pick, {passive: true}); window.addEventListener('resize', pick)
    return () => { window.removeEventListener('scroll', pick); window.removeEventListener('resize', pick); focusBlock(null) }
  }, [])
  useEffect(() => { focusBlock(active < 0 ? null : BLOCKS[active][0]) }, [active])
  return <section id="inside" className="chapter tall" aria-labelledby="inside-title">
    <div id="inside-layers">
      <header className="chapter-head">
        <p className="chapter-n">01</p>
        <h2 id="inside-title">Inside the chip</h2>
        <p className="lede">The eleven drawn layers of the logic region, lifted apart: wells and diffusion at the bottom, four metal layers of
          routing above. Every polygon is from the GDS. Only the vertical spacing is invented.</p>
      </header>
    </div>
    <div id="inside-blocks">
      <h3 className="serif">1,405 flip-flops, seven jobs</h3>
      <ol className="blocks" ref={list}>
        {BLOCKS.map(([key, name, text], k) => <li key={key} className={k === active ? 'on' : ''}>
          <div className="block-head"><b>{name}</b><span>{(key === 'capture_buffer' ? ff.capture_buffer + ff.capture_control : ff[key]).toLocaleString('en')} flip-flops</span></div>
          <p>{text}</p>
        </li>)}
      </ol>
      <p className="fine">Each lit cell is a placed flip-flop. Counts are from the final DEF, classified by the name of the net on each Q pin: 1,024 hold
        the program, and the sequencer, timing engine and datapath together use 63.</p>
    </div>
  </section>
}

export function Execution() {
  const name = useSim(s => s.program.label)
  return <Chapter id="execution" n={2} title="Temporal execution" tall
    lede="One clock drives this page. The die, the timeline, the state machine, the listing and the ledger show one execution at one simulated cycle. Drag the timeline, or step it with the controls below.">
    <ProgramChoice label="Program to run" all/>
    <div className="stack">
      <div className="panel">
        <h3 className="panel-title">Timeline <span>{name}</span></h3>
        <Timeline/>
        <p className="fine">Top row: instructions, as wide as their cost in cycles. Below: pin levels, and the gaps that the program's timing
          certificate constrains. The dimmed part, right of the line, has not run yet.</p>
      </div>
      <div className="panel">
        <h3 className="panel-title">State machine</h3>
        <FSM/>
      </div>
      <div className="panel">
        <h3 className="panel-title">Program <span>address · word · instruction · cost in cycles</span></h3>
        <div className="prog-split"><Listing rows={11}/><MemoryMap/></div>
      </div>
      <div className="panel">
        <h3 className="panel-title">Where the cycles went <span>T1 and L1, live</span></h3>
        <StepLedger/>
        <Tex block>{'X_{i+1}-X_i=\\begin{cases}n+2 & \\texttt{WAIT}\\ n\\\\ k_i+2 & \\texttt{EDGE}\\\\ 2 & \\text{otherwise}\\end{cases}'}</Tex>
      </div>
    </div>
    <p className="fine">Execution comes from a TypeScript port of the engine that matches the Python reference model in every
      architectural field of every cycle, for all programs on this page and 160 random images (<a href={tree('sim')}>reference model</a>,
      checked in this site's test suite). The reference model in turn matches the RTL in the repository's differential tests at
      commit <code>{meta.commit.slice(0, 7)}</code>, with {formal.assertions.length} formal assertions on the engine's timing.</p>
  </Chapter>
}

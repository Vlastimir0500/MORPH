import {ArrowDown} from 'lucide-react'
import {formal, meta, postfreeze, SIGNOFF_RUN, tree} from '../data'
import {FSM, MemoryMap, Listing, StepLedger, Tex} from '../ui/Machine'
import {Waveform} from '../ui/Waveform'
import {useSim} from '../sim/clock'
import {Chapter} from './Chapter'

const hwCycles = postfreeze.reduce((a, p) => a + (p.hwComparedCycles ?? 0), 0)

export function Hero() {
  return <section id="hero" className="chapter hero" aria-labelledby="hero-title">
    <div className="hero-copy">
      <p className="kicker"><span className="tick"/>Tiny Tapeout · IHP SG13CMOS5L · 8 × 4 tiles · signed off 20 Nov 2026</p>
      <h1 id="hero-title" className="wordmark">MORPH</h1>
      <p className="hero-name">Modular Open Reprogrammable Protocol Hardware</p>
      <p className="hero-lede">A programmable temporal engine: eight pins, a 64-word program, and a cycle-cost model that is
        <em> proved</em> on the RTL that was signed off. New protocols are compiled for the frozen chip from datasheet windows, each with a certificate.</p>
      <dl className="hero-facts">
        <div><dt>program memory</dt><dd>64 × 16 bit</dd></div>
        <div><dt>protocol pins</dt><dd>8</dd></div>
        <div><dt>target clock</dt><dd>50 MHz</dd></div>
        <div><dt>timing theorems</dt><dd>{formal.theorems > 0 ? 'T1–T5' : '—'} proved</dd></div>
        <div><dt>post-freeze protocols</dt><dd>{postfreeze.length}</dd></div>
        <div><dt>netlist ≡ model</dt><dd>{hwCycles.toLocaleString('en')} cycles</dd></div>
      </dl>
      <p className="provenance-note">The die on this page is drawn from the GDS and DEF of <a href={SIGNOFF_RUN}>signoff run 44727701671</a>.
        Colours, the spacing between layers and the moving data paths are illustrative. MORPH has not been fabricated; nothing here is a measurement of silicon.</p>
      <a className="scroll-cue" href="#inside"><ArrowDown size={15}/> Enter the chip</a>
    </div>
  </section>
}

const BLOCKS: [string, string, string][] = [
  ['program_memory', 'Instruction memory', 'Sixty-four 16-bit words held in flip-flops; there is no SRAM macro. The program is written through the input pins before a run.'],
  ['sequencer', 'Temporal execution engine', 'Program counter, instruction register, one counted loop and the FSM FETCH → EXEC → WAIT_STATE / EDGE_WAIT.'],
  ['timing_engine', 'Timing engine', 'An 8-bit down-counter: WAIT n costs exactly n + 2 cycles (T1).'],
  ['input_synchronizer', 'Input synchronizers · event detector', 'Two flip-flops per pin plus the previous level; EDGE resumes exactly 4 cycles after the input changes (T4).'],
  ['datapath', 'Datapath', 'An 8-bit shift register and a 1-bit sample register, used by DRIVE_SHIFT, OD_SHIFT, SAMPLE and SHIFT.'],
  ['gpio_output', 'GPIO datapath', 'Value and enable per pin. Any fault clears every enable; the top level keeps uio_oe at 0 during reset and programming.'],
  ['capture_buffer', 'Trace capture (MORPH X)', 'Eight 32-bit records of input changes with 16-bit timestamps, read back over uo_out.'],
]

export function Inside() {
  const ff = meta.flipflops as Record<string, number>
  return <Chapter id="inside" n={1} title="Inside the chip" tall
    lede="The eleven drawn layers of the logic region, lifted apart: wells and diffusion at the bottom, four metal layers of routing above. Every polygon is from the GDS. Only the vertical spacing is invented.">
    <ul className="blocks">
      {BLOCKS.map(([key, name, text]) => <li key={key}>
        <div className="block-head"><b>{name}</b><span>{(key === 'capture_buffer' ? ff.capture_buffer + ff.capture_control : ff[key]).toLocaleString('en')} flip-flops</span></div>
        <p>{text}</p>
      </li>)}
    </ul>
    <p className="fine">Flip-flop counts are from the final DEF, classified by the name of the net on each Q pin.
      Of 1,405 flip-flops, 1,024 hold the program. The sequencer, timing engine and datapath together use 63.</p>
  </Chapter>
}

export function Execution() {
  const name = useSim(s => s.program.label)
  return <Chapter id="execution" n={2} title="Temporal execution" tall
    lede="One clock drives everything on this page. The die, the listing, the state machine, the step ledger and the waveform show the same reference-model execution at the same simulated cycle.">
    <div className="exec-grid">
      <div className="panel">
        <h3 className="panel-title">State machine <span>{name}</span></h3>
        <FSM/>
        <p className="fine">FETCH loads the word at the program counter; EXEC performs it. WAIT n parks in WAIT_STATE for n cycles;
          EDGE parks in EDGE_WAIT until the synchronized input changes or the timeout faults.</p>
      </div>
      <div className="panel">
        <h3 className="panel-title">Step ledger <span>T1 and L1, live</span></h3>
        <StepLedger/>
        <Tex block>{'X_{i+1}-X_i=\\begin{cases}n+2 & \\texttt{WAIT}\\ n\\\\ k_i+2 & \\texttt{EDGE}\\\\ 2 & \\text{otherwise}\\end{cases}'}</Tex>
      </div>
      <div className="panel span2">
        <h3 className="panel-title">Program <span>disassembled from the loaded image · cost in cycles</span></h3>
        <div className="prog-split"><Listing rows={10}/><MemoryMap/></div>
      </div>
      <div className="panel span2">
        <h3 className="panel-title">Pins <span>right edge = current cycle</span></h3>
        <Waveform height={130}/>
      </div>
    </div>
    <p className="fine">Execution comes from a TypeScript port of the engine that matches the Python reference model in every
      architectural field of every cycle, for all programs on this page and 160 random images (<a href={tree('sim')}>reference model</a>,
      checked in this site's test suite). The reference model in turn matches the RTL in the repository's differential tests at commit <code>{meta.commit.slice(0, 7)}</code>.</p>
  </Chapter>
}

import {blob, postfreeze} from '../data'
import {sim, useSim} from '../sim/clock'
import {hex} from '../sim/engine'
import {Listing, MemoryMap} from '../ui/Machine'
import {Waveform} from '../ui/Waveform'
import {Chapter} from './Chapter'

const ABOUT: Record<string, {what: string; note?: string}> = {
  ws2812b_2led: {what: 'One-wire LED protocol: every bit starts high; a 0 is high for 400 ns and a 1 for 800 ns. Two LEDs, six GRB bytes.', note: 'LED supplies at 5 V may need a level shifter.'},
  dmx512_5ch: {what: 'Stage-lighting frame: break, mark-after-break, start code and five 8-bit slots at 250 kbit/s, 4 µs per bit. Uses all 64 words.',
    note: 'Logic-level signal only. A DMX512 bus needs an external RS-485 transceiver; MORPH does not provide one.'},
  onewire_read_rom: {what: 'Open-drain bus with pull-up: reset, presence detection, the READ ROM command 0x33 written bit by bit, then a ROM byte read back by sampling.', note: 'Needs an external pull-up. The device here is the repository’s reactive slave model; its low periods are shown in violet.'},
  manchester_exact_1mbps: {what: 'IEEE 802.3 Manchester at 1 Mb/s: a transition in the middle of every bit. Every half-bit is exactly 25 cycles.'},
  manchester_compact_1mbps: {what: 'The same code from a loop over nibbles: four bytes in fewer words, at the price of 24- or 26-cycle half-bits.'},
}

export function Adaptability() {
  const s = useSim(x => ({id: x.program.id.replace(/~custom$/, ''), custom: x.program.kind === 'custom'}))
  const p = postfreeze.find(x => x.id === s.id) ?? postfreeze[0]
  const active = postfreeze.some(x => x.id === s.id)
  const c = p.certificate!
  return <Chapter id="adaptability" n={5} title="Post-freeze adaptability" tall
    lede="The netlist was signed off on 20 November 2026. These five protocols were written afterwards. Switching between them changes nothing on the die except the 1,024 program-memory flip-flops — lit on the chip as the words of the loaded image.">
    <div className="seg big" role="tablist" aria-label="Post-freeze protocol">
      {postfreeze.map(x => <button key={x.id} role="tab" aria-selected={active && x.id === s.id} className={active && x.id === s.id ? 'on' : ''}
        onClick={() => sim.setProgram(x.id)}>{x.short}</button>)}
    </div>
    {!active && <p className="fine">The shared simulation is running another program. Choose a protocol to load it.</p>}
    <div className="adapt-grid">
      <div className="panel">
        <h3 className="panel-title">{p.label}<span>{p.words.length} words · {c.paths} path{c.paths > 1 ? 's' : ''}</span></h3>
        <p>{ABOUT[p.id].what}</p>
        {ABOUT[p.id].note && <p className={p.id === 'dmx512_5ch' ? 'callout warn' : 'callout'}>{ABOUT[p.id].note}</p>}
        <dl className="kv">
          <div><dt>decoded</dt><dd>{p.decoded!.bytes.map(b => '0x' + hex(b, 2)).join(' ')} <span>{p.decoded!.meaning}</span></dd></div>
          {p.slave && <div><dt>slave model</dt><dd>received 0x{hex(p.slave.received[0], 2)}, {p.slave.presencePulses} presence pulse, ROM byte 0x{hex(p.slave.rom[0], 2)}, no violations</dd></div>}
          <div><dt>certificate</dt><dd>{c.status} · {c.solver.replace('_', ' ').toLowerCase()} · max error {c.maxError} cycle{c.maxError === 1 ? '' : 's'}</dd></div>
          <div><dt>RTL ≡ netlist ≡ model</dt><dd>{(p.hwComparedCycles ?? 0).toLocaleString('en')} cycles, pin for pin</dd></div>
          <div><dt>source</dt><dd>{c.source}</dd></div>
        </dl>
        <table className="checks compact">
          <thead><tr><th>window</th><th>required</th><th>achieved</th></tr></thead>
          <tbody>{c.checks.map((k, i) => <tr key={i}><td><code>{k.constraint}</code></td>
            <td>{(k.window[0] * 20).toLocaleString('en')}–{(k.window[1] * 20).toLocaleString('en')} ns</td>
            <td><b>{(k.gap_range[0] * 20).toLocaleString('en')} ns</b>{k.target !== null && k.gap_range[0] !== k.target && <span> ({k.gap_range[0] - k.target > 0 ? '+' : ''}{k.gap_range[0] - k.target})</span>}</td></tr>)}</tbody>
        </table>
        <p className="fine">Windows are the spec in nanoseconds rounded inwards to cycles; achieved values are measured by the checker. <a href={blob(c.path)}>Certificate</a> · <a href={blob(p.sourcePath)}>image</a></p>
      </div>
      <div className="panel">
        <h3 className="panel-title">Firmware<span>{s.custom ? 'your parameters' : 'certified image'}</span></h3>
        <Listing rows={11}/>
        <MemoryMap compact/>
      </div>
      <div className="panel span2">
        <h3 className="panel-title">Waveform <span>{p.slaveLow ? 'DQ line: master low in cyan, slave low in violet' : 'uio[0], from the shared simulation'}</span></h3>
        <Waveform height={120}/>
      </div>
    </div>
  </Chapter>
}

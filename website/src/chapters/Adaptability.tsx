import {blob, postfreeze} from '../data'
import {sim, useSim} from '../sim/clock'
import {hex} from '../sim/engine'
import {baseId, Listing, MemoryMap, ProgramChoice, usePostfreeze} from '../ui/Machine'
import {Timeline} from '../ui/Timeline'
import {Chapter} from './Chapter'

const ABOUT: Record<string, {what: string; note?: string}> = {
  ws2812b_2led: {what: 'One-wire LED protocol: every bit starts high; a 0 is high for 400 ns and a 1 for 800 ns. Two LEDs, six colour bytes.', note: 'LED supplies at 5 V may need a level shifter.'},
  dmx512_5ch: {what: 'Stage-lighting frame: break, mark-after-break, start code and five 8-bit slots at 250 kbit/s, 4 µs per bit. Uses all 64 words.',
    note: 'Logic-level signal only. A DMX512 bus needs an external RS-485 transceiver; MORPH does not provide one.'},
  onewire_read_rom: {what: 'Open-drain bus with pull-up: reset, presence detection, the READ ROM command 0x33 written bit by bit, then a ROM byte read back by sampling.', note: 'Needs an external pull-up. The device here is the repository’s reactive slave model; its low periods are shown in violet.'},
  manchester_exact_1mbps: {what: 'IEEE 802.3 Manchester at 1 Mb/s: a transition in the middle of every bit. Every half-bit is exactly 25 cycles.'},
  manchester_compact_1mbps: {what: 'The same code from a loop over nibbles: four bytes in fewer words, at the price of 24- or 26-cycle half-bits.'},
}

export function Adaptability() {
  const s = useSim(x => ({id: baseId(x.program.id), custom: x.program.kind === 'custom', label: x.program.label, words: x.program.words.length}))
  const p = usePostfreeze()
  const active = postfreeze.some(x => x.id === s.id)
  const c = p.certificate!
  return <Chapter id="adaptability" n={5} title="New protocols, same chip" tall
    lede="The netlist was signed off on 20 November 2026. These five protocols were written afterwards. Switching between them changes nothing on the die except the 1,024 program-memory flip-flops, lit here as the words of the loaded image.">
    <ProgramChoice label="Post-freeze protocol" big/>
    <p className="callout status-line">{active ? <>Running on the chip now: {s.custom ? 'your parameters' : 'the certified image'}.</>
      : <>The chip is running another program. <button className="link" onClick={() => sim.setProgram(p.id)}>Load {p.short}</button></>}</p>
    <div className="stack">
      <div className="panel">
        <h3 className="panel-title">{active ? p.label : s.label}<span>{s.words} of 64 words</span></h3>
        <p className="small">{active ? ABOUT[p.id].what : 'This program is not one of the five post-freeze protocols. The timeline and the firmware below belong to it.'}</p>
        {active && ABOUT[p.id].note && <p className={p.id === 'dmx512_5ch' ? 'callout warn' : 'callout'}>{ABOUT[p.id].note}</p>}
        <Timeline/>
      </div>
      <div className="panel">
        <h3 className="panel-title">Firmware<span>{!active ? s.label : s.custom ? 'your parameters' : 'certified image'}</span></h3>
        <div className="prog-split"><Listing rows={9} label="Firmware listing"/><MemoryMap/></div>
      </div>
      <div className="panel">
        <h3 className="panel-title">Required and achieved: {p.short}<span>{c.source}</span></h3>
        <table className="checks">
          <thead><tr><th>window</th><th>required, ns</th><th>achieved, ns</th><th>off target</th></tr></thead>
          <tbody>{c.checks.map((k, i) => <tr key={i}><td><code>{k.constraint}</code></td>
            <td>{(k.window[0] * 20).toLocaleString('en')}–{(k.window[1] * 20).toLocaleString('en')}</td>
            <td><b>{(k.gap_range[0] * 20).toLocaleString('en')}</b></td>
            <td>{k.target === null ? 'no target' : k.gap_range[0] === k.target ? '0' : `${k.gap_range[0] > k.target ? '+' : '−'}${Math.abs(k.gap_range[0] - k.target)} cycles`}</td></tr>)}</tbody>
        </table>
        <dl className="kv">
          <div><dt>decoded</dt><dd>{p.decoded!.bytes.map(b => '0x' + hex(b, 2)).join(' ')} <span>{p.decoded!.meaning}</span></dd></div>
          {p.slave && <div><dt>slave model</dt><dd>received 0x{hex(p.slave.received[0], 2)}, {p.slave.presencePulses} presence pulse, ROM byte 0x{hex(p.slave.rom[0], 2)}, no violations</dd></div>}
          <div><dt>hardware</dt><dd>RTL and frozen netlist identical to the model for {(p.hwComparedCycles ?? 0).toLocaleString('en')} cycles, pin for pin</dd></div>
        </dl>
        <p className="fine">Windows are the specification in nanoseconds, rounded inwards to cycles; achieved values are measured by the checker. <a href={blob(c.path)}>Certificate</a> · <a href={blob(p.sourcePath)}>image</a></p>
      </div>
    </div>
  </Chapter>
}

import katex from 'katex'
import {useEffect, useMemo, useRef} from 'react'
import {useSim, sim} from '../sim/clock'
import {decode, hex, PHASES} from '../sim/engine'
import {costOf} from '../sim/trace'

export function Tex({children, block = false}: {children: string; block?: boolean}) {
  const html = useMemo(() => katex.renderToString(children, {displayMode: block, throwOnError: false, strict: 'ignore'}), [children, block])
  return block ? <div className="tex-block" dangerouslySetInnerHTML={{__html: html}}/> : <span dangerouslySetInnerHTML={{__html: html}}/>
}

/** 64-word program memory; the word at the program counter is lit. */
export function MemoryMap({compact = false}: {compact?: boolean}) {
  const {words, pc, phase} = useSim(s => ({words: s.program.words, pc: s.trace.pc[s.index], phase: s.trace.phase[s.index]}))
  return <div className={compact ? 'memmap compact' : 'memmap'} role="img" aria-label={`Program memory: ${words.length} of 64 words used; the program counter is at word ${pc}`}>
    {Array.from({length: 64}, (_, a) => {
      const used = a < words.length
      return <div key={a} className={'mem' + (used ? ' used' : '') + (a === pc ? (phase <= 1 ? ' fetch' : ' hold') : '')}>
        {!compact && <><i>{a.toString().padStart(2, '0')}</i><span>{used ? hex(words[a]) : '····'}</span></>}
      </div>
    })}
  </div>
}

/** Disassembly of the loaded image with the program counter. */
export function Listing({rows = 13}: {rows?: number}) {
  const {words, pc, id} = useSim(s => ({words: s.program.words, pc: s.trace.pc[s.index], id: s.program.id}))
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-a="${pc}"]`)
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2 + 12
  }, [pc, id])
  return <ol className="listing" ref={box} style={{maxHeight: rows * 24}} aria-label="Program listing">
    {words.map((w, a) => {
      const d = decode(w, a)
      return <li key={a} data-a={a} className={a === pc ? 'on' : ''}>
        <i>{a.toString().padStart(2, '0')}</i><code>{hex(w)}</code><span>{d.asm}</span><b>{costOf(w)}</b>
      </li>
    })}
  </ol>
}

const STATE_POS: [number, number][] = [[70, 70], [230, 70], [390, 30], [390, 110], [230, 150]]

/** The engine's state machine, from the RTL: FETCH → EXEC → (WAIT_STATE | EDGE_WAIT) → FETCH, and HALT. */
export function FSM() {
  const {phase, prev} = useSim(s => ({phase: s.trace.phase[s.index], prev: s.trace.phase[Math.max(0, s.index - 1)]}))
  const edges: [number, number, string][] = [[0, 1, 'M95 70H205'], [1, 0, 'M205 82Q150 112 95 82'], [1, 2, 'M255 60L365 36'],
    [2, 0, 'M365 28Q220 -10 80 48'], [1, 3, 'M255 80L365 104'], [3, 0, 'M365 118Q210 175 78 92'], [1, 4, 'M230 95V125'], [3, 4, 'M340 120L288 142']]
  return <svg className="fsm" viewBox="0 0 470 180" role="img" aria-label={`Engine state machine, current state ${PHASES[phase]}`}>
    <defs><marker id="fa" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="currentColor"/></marker></defs>
    {edges.map(([a, b, d], k) => <path key={k} d={d} className={'fsm-edge' + (prev === a && phase === b && a !== b ? ' live' : '')} markerEnd="url(#fa)"/>)}
    {PHASES.map((name, k) => <g key={name} className={'fsm-node' + (phase === k ? ' on' : '')} transform={`translate(${STATE_POS[k][0]},${STATE_POS[k][1]})`}>
      <rect x={-56} y={-16} width={112} height={32} rx={3}/>
      <text textAnchor="middle" dy="4">{name}</text>
    </g>)}
  </svg>
}

/** Live view of T1 / L1: the cycle of each execution step as a running sum of costs. */
export function StepLedger() {
  const v = useSim(s => {
    const t = s.trace, i = s.index
    const k = t.stepsDone[i]
    const ex = t.execCycles
    const rows: {m: number; cycle: number; asm: string; cost: number | null}[] = []
    for (let m = Math.max(0, k - 5); m < k; m++) {
      const c = ex[m]
      rows.push({m, cycle: c, asm: decode(t.ir[c - 1]).asm, cost: m + 1 < ex.length && ex[m + 1] - 1 <= i ? ex[m + 1] - c : null})
    }
    return {rows, k, phase: t.phase[i], wait: t.wait[i], cycle: s.cycle}
  })
  const last = v.rows[v.rows.length - 1]
  return <div className="ledger">
    <table>
      <thead><tr><th>step m</th><th>instruction</th><th>X<sub>m</sub></th><th>cost c<sub>m</sub></th></tr></thead>
      <tbody>{v.rows.map(r => <tr key={r.m}><td>{r.m}</td><td><code>{r.asm}</code></td><td>{r.cycle}</td><td>{r.cost ?? <span className="pending">running</span>}</td></tr>)}</tbody>
    </table>
    <p className="ledger-sum">
      {last ? <>X<sub>{last.m}</sub> = 2 + Σ c<sub>i</sub> = <b>{last.cycle}</b>; now at cycle <b>{v.cycle}</b>
        {v.phase === 2 && <> · wait counter <b>{v.wait}</b></>}</> : <>reset · first step at cycle 2</>}
    </p>
  </div>
}

export function ProgramPicker({ids, label = 'Program'}: {ids: string[]; label?: string}) {
  const id = useSim(s => s.program.id)
  return <div className="picker" role="tablist" aria-label={label}>
    {ids.map(p => <button key={p} role="tab" aria-selected={p === id} className={p === id ? 'on' : ''}
      onClick={() => sim.setProgram(p)}>{shortName(p)}</button>)}
  </div>
}
export const shortName = (id: string) => ({
  ws2812b_2led: 'WS2812B', dmx512_5ch: 'DMX512', onewire_read_rom: '1-Wire', manchester_exact_1mbps: 'Manchester · exact',
  manchester_compact_1mbps: 'Manchester · compact', uart_tx_a5: 'UART TX', spi_mode0_a5: 'SPI mode 0', replay: 'Replay',
} as Record<string, string>)[id] ?? id

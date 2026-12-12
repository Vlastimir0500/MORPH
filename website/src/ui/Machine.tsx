import katex from 'katex'
import {useEffect, useMemo, useRef} from 'react'
import {postfreeze, programs, type Program} from '../data'
import {useSim, sim} from '../sim/clock'
import {watch} from './watch'
import {decode, hex, PHASES} from '../sim/engine'
import {currentStep, gapsOf, stepCost, stepProgress} from '../sim/state'
import {costOf, type Trace} from '../sim/trace'

export function Tex({children, block = false}: {children: string; block?: boolean}) {
  const html = useMemo(() => katex.renderToString(children, {displayMode: block, throwOnError: false, strict: 'ignore'}), [children, block])
  return block ? <div className="tex-block" tabIndex={0} role="group" aria-label="Formula" dangerouslySetInnerHTML={{__html: html}}/> : <span dangerouslySetInnerHTML={{__html: html}}/>
}

export const baseId = (id: string) => id.replace(/~.*$/, '')
export const shortName = (id: string) => ({
  ws2812b_2led: 'WS2812B', dmx512_5ch: 'DMX512', onewire_read_rom: '1-Wire', manchester_exact_1mbps: 'Manchester · exact',
  manchester_compact_1mbps: 'Manchester · compact', uart_tx_a5: 'UART TX', spi_mode0_a5: 'SPI mode 0', replay: 'Replay',
} as Record<string, string>)[id] ?? id

/** A set of mutually exclusive choices. */
export function Choice<T extends string | number>({label, value, options, onChange, big = false}:
  {label: string; value: T | null; options: [T, string][]; onChange: (v: T) => void; big?: boolean}) {
  return <div className={'seg' + (big ? ' big' : '')} role="group" aria-label={label}>
    {options.map(([v, name]) => <button key={v} aria-pressed={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{name}</button>)}
  </div>
}

/** Program choice, always the shared simulation's program. */
export function ProgramChoice({label, all = false, big = false}: {label: string; all?: boolean; big?: boolean}) {
  const id = useSim(s => baseId(s.program.id))
  const list = all ? programs.filter(p => p.kind !== 'replay') : postfreeze
  return <Choice label={label} big={big} value={id} options={list.map(p => [p.id, shortName(p.id)])} onChange={v => sim.setProgram(v)}/>
}
/** The post-freeze protocol the page is about: the running one, or the last one that ran. */
export function usePostfreeze(): Program {
  const last = useRef(postfreeze[0])
  const id = useSim(s => baseId(s.program.id))
  const p = postfreeze.find(x => x.id === id)
  if (p) last.current = p
  return last.current
}

/** 64-word program memory; the word at the program counter is lit. */
export function MemoryMap({compact = false}: {compact?: boolean}) {
  const {words, pc, fetch} = useSim(s => ({words: s.program.words, pc: s.trace.pc[s.index], fetch: s.trace.phase[s.index] <= 1}))
  return <div className={compact ? 'memmap compact' : 'memmap'} role="img" aria-label={`Program memory: ${words.length} of 64 words used; the program counter is at word ${pc}`}>
    {Array.from({length: 64}, (_, a) => {
      const used = a < words.length
      return <div key={a} className={'mem' + (used ? ' used' : '') + (a === pc ? (fetch ? ' fetch' : ' hold') : '')}>
        {!compact && <><i>{a.toString().padStart(2, '0')}</i><span>{used ? hex(words[a]) : '—'}</span></>}
      </div>
    })}
  </div>
}

const ROW = 26
/** Disassembly of the loaded image.  The bar in the current row is the elapsed part of the step. */
export function Listing({rows = 13, label = 'Program listing'}: {rows?: number; label?: string}) {
  const {words, pc} = useSim(s => ({words: s.program.words, pc: s.trace.pc[s.index]}))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    const y = pc * ROW, top = el.scrollTop, h = el.clientHeight
    if (y < top + ROW || y > top + h - 2 * ROW) el.scrollTop = Math.round((y - h / 2) / ROW) * ROW
  }, [pc, words])
  useEffect(() => {
    const seen = watch(box.current!)
    const off = sim.onFrame(s => {
      if (seen.visible) box.current?.querySelector<HTMLElement>('li.on')?.style.setProperty('--p', stepProgress(s).toFixed(3))
    })
    return () => { off(); seen.stop() }
  }, [])
  return <div className="listing" ref={box} style={{height: rows * ROW}} tabIndex={0} role="region" aria-label={label}>
    <ol>{words.map((w, a) => {
      const d = decode(w, a)
      return <li key={a} data-a={a} className={a === pc ? 'on' : ''} aria-current={a === pc ? 'step' : undefined}>
        <i>{a.toString().padStart(2, '0')}</i><code>{hex(w)}</code><span>{d.asm}</span><b>{costOf(w)}</b>
      </li>
    })}</ol>
  </div>
}

const STATE_POS: [number, number][] = [[74, 92], [250, 92], [426, 42], [426, 142], [250, 176]]
const EDGES: [number, number, string][] = [
  [0, 1, 'M132 86H192'], [1, 0, 'M192 98H132'], [1, 2, 'M308 82L368 56'], [2, 0, 'M368 34Q200 6 92 74'],
  [1, 3, 'M308 102L368 128'], [3, 0, 'M368 150Q220 158 96 110'], [1, 4, 'M250 110V158'], [3, 4, 'M368 158L308 172']]

/** The engine's state machine, from the RTL: FETCH → EXEC → (WAIT_STATE | EDGE_WAIT) → FETCH, and HALT. */
export function FSM() {
  const {phase, prev, wait} = useSim(s => {
    const t = s.trace, i = s.index
    let j = i
    while (j > 0 && i - j < 260 && t.phase[j - 1] === t.phase[i]) j--
    return {phase: t.phase[i], prev: j > 0 ? t.phase[j - 1] : -1, wait: t.wait[i]}
  })
  const token = useRef<SVGCircleElement>(null)
  const paths = useRef<(SVGPathElement | null)[]>([])
  useEffect(() => {
    let from = -1, to = -1, u = 1, length = 0
    const box = watch(token.current!.ownerSVGElement!)
    const off = sim.onFrame((s, dt) => {
      if (!box.visible) return
      const t = s.trace, i = s.index, p = t.phase[i], q = i > 0 ? t.phase[i - 1] : p
      const el = () => paths.current[EDGES.findIndex(e => e[0] === from && e[1] === to)]
      if (q !== p && (q !== from || p !== to)) { from = q; to = p; u = 0; length = el()?.getTotalLength() ?? 0 }
      else if (u === 1) return // the token has arrived and is hidden
      u = Math.min(1, u + dt * Math.max(3.5, s.rate))
      const c = token.current
      if (!c) return
      const path = el()
      if (!path) { c.setAttribute('opacity', '0'); u = 1; return }
      const pt = path.getPointAtLength(length * u)
      c.setAttribute('cx', pt.x.toFixed(1)); c.setAttribute('cy', pt.y.toFixed(1)); c.setAttribute('opacity', u < 1 ? '1' : '0')
    })
    return () => { off(); box.stop() }
  }, [])
  return <svg className="fsm" viewBox="0 0 500 204" role="img" aria-label={`Engine state machine, current state ${PHASES[phase]}`}>
    <defs><marker id="fa" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#8b97a7"/></marker></defs>
    {EDGES.map(([a, b, d], k) => <path key={k} d={d} ref={el => { paths.current[k] = el }} className={'fsm-edge' + (prev === a && phase === b ? ' live' : '')} markerEnd="url(#fa)"/>)}
    {PHASES.map((name, k) => <g key={name} className={'fsm-node' + (phase === k ? ' on' : '')} transform={`translate(${STATE_POS[k][0]},${STATE_POS[k][1]})`}>
      <rect x={-58} y={-18} width={116} height={36} rx={2}/>
      <text textAnchor="middle" dy="4.5">{name}</text>
    </g>)}
    {phase === 2 && <text x={426} y={78} textAnchor="middle" className="fsm-count">{wait} left</text>}
    <circle ref={token} r={5} className="fsm-token" opacity="0"/>
  </svg>
}

/** Cumulative cost by kind at each step: how X_m splits into 2-cycle steps, WAIT and EDGE. */
const split = new WeakMap<Trace, {unit: Int32Array; wait: Int32Array}>()
function costSplit(t: Trace) {
  let c = split.get(t)
  if (!c) {
    const n = t.execCycles.length
    c = {unit: new Int32Array(n + 1), wait: new Int32Array(n + 1)}
    for (let m = 0; m + 1 < n; m++) {
      const cost = t.execCycles[m + 1] - t.execCycles[m], w = t.ir[t.execCycles[m] - 1] >> 12 === 3
      c.unit[m + 1] = c.unit[m] + (w ? 0 : cost); c.wait[m + 1] = c.wait[m] + (w ? cost : 0)
    }
    split.set(t, c)
  }
  return c
}

/** Live view of T1 / L1: the cycle of each execution step as a running sum of costs. */
export function StepLedger() {
  const {t, m, cycle, wait} = useSim(s => {
    const t = s.trace, i = s.index
    return {t, m: currentStep(t, i), cycle: s.cycle, wait: t.phase[i] === 2 ? t.wait[i] : -1}
  })
  const rows = []
  for (let k = Math.max(0, m - 4); k <= m; k++) rows.push({k, x: t.execCycles[k], asm: decode(t.ir[t.execCycles[k] - 1]).asm, cost: k < m ? stepCost(t, k) : null})
  const c = costSplit(t), X = m >= 0 ? t.execCycles[m] : 0, u = m >= 0 ? c.unit[m] : 0, w = m >= 0 ? c.wait[m] : 0
  return <div className="ledger">
    <table>
      <thead><tr><th>step m</th><th>instruction</th><th>X<sub>m</sub></th><th>cost c<sub>m</sub></th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.k}><td>{r.k}</td><td><code>{r.asm}</code></td><td>{r.x}</td>
        <td>{r.cost ?? <span className="pending">{wait >= 0 ? `${wait} left` : 'running'}</span>}</td></tr>)}</tbody>
    </table>
    {m >= 0 ? <p className="ledger-sum">X<sub>{m}</sub> = 2 + <span className="u">{u}</span> + <span className="w">{w}</span> = <b>{X}</b> · now at cycle <b>{cycle}</b></p>
      : <p className="ledger-sum">reset · the first step is at cycle 2</p>}
    <div className="split" role="img" aria-label={`Of ${X} cycles, ${u} are two-cycle steps and ${w} are WAIT steps`}>
      <i className="u" style={{width: X ? u / X * 100 + '%' : 0}}/><i className="w" style={{width: X ? w / X * 100 + '%' : 0}}/>
    </div>
    <p className="fine split-key"><span className="u">two-cycle steps</span><span className="w">WAIT n, at n + 2</span></p>
  </div>
}

/**
 * The certificate's windows, filled by the running program: the dot of a
 * constraint is the gap being measured now, and rests on the last finished
 * gap.  Which pairs of steps count is taken from the certificate checker.
 */
export function LiveWindows() {
  const p = useSim(s => s.program)
  const box = useRef<HTMLDivElement>(null)
  const G = p.measure?.constraints
  useEffect(() => {
    if (!G) return
    const seen = watch(box.current!)
    const off = sim.onFrame(s => {
      const el = box.current
      if (!el || !seen.visible || s.program !== p) return
      const gaps = gapsOf(s)
      G.forEach((q, k) => {
        const row = el.children[k] as HTMLElement | undefined
        if (!row) return
        let live: number | null = null, last: number | null = null, n = 0, total = 0
        for (const g of gaps) {
          if (g.constraint !== k) continue
          total++
          if (s.t >= g.to) { last = g.to - g.from; n++ } else if (s.t >= g.from) live = s.t - g.from
        }
        const v = live ?? last, ok = v !== null && Math.floor(v) >= q.low && v <= q.high
        const state = live !== null ? 'live' : v === null ? 'idle' : ok ? 'ok' : 'bad'
        if (row.dataset.state !== state) row.dataset.state = state
        const dot = row.querySelector<HTMLElement>('.dot')!
        const left = Math.min(100, (v ?? 0) / scaleOf(q) * 100).toFixed(2) + '%'
        if (dot.style.left !== left) dot.style.left = left
        const text = v === null ? '—' : `${Math.floor(v).toLocaleString('en')}`
        const out = row.querySelector('.gapv b')!
        if (out.textContent !== text) out.textContent = text
        const cnt = row.querySelector('.gapn')!, c = `${n} / ${total}`
        if (cnt.textContent !== c) cnt.textContent = c
      })
    })
    return () => { off(); seen.stop() }
  }, [p, G])
  if (!G) return <div className="sweep-rows"><p className="callout">{p.label} has no certificate. Choose one of the five post-freeze protocols to see its windows.</p></div>
  return <div className="sweep-rows" ref={box}>
    {G.map(q => {
      const X = (v: number) => Math.min(100, v / scaleOf(q) * 100)
      return <div className="sweep-row" key={q.id} data-state="idle">
        <code>{q.id}</code>
        <div className="track">
          <span className="band" style={{left: X(q.low) + '%', width: X(q.high) - X(q.low) + '%'}}/>
          {q.target !== null && <span className="target" style={{left: X(q.target) + '%'}}/>}
          <span className="dot"/>
        </div>
        <span className="gapv"><b>—</b> in [{q.low.toLocaleString('en')}, {q.high.toLocaleString('en')}]</span><span className="gapn">0 / 0</span>
      </div>
    })}
  </div>
}
const scaleOf = (q: {low: number; high: number; target: number | null}) => Math.min(q.high * 1.2, Math.max(q.low, q.target ?? 0) * 1.7)

/** T1, T2 and T5 evaluated on the running trace: one instance, not the proof. */
export function RuntimeMonitor() {
  const {t, m, i, phase} = useSim(s => ({t: s.trace, m: currentStep(s.trace, s.index), i: s.index, phase: s.trace.phase[s.index]}))
  const r = useMemo(() => {
    let bad = 0
    for (let k = 0; k < m; k++) {
      const w = t.ir[t.execCycles[k] - 1], op = w >> 12, c = stepCost(t, k)!
      if (op === 3 ? c !== (w & 255) + 2 : op === 4 ? c < 3 : c !== 2) bad++
    }
    let min = 0, prev = -1, n = 0
    for (const [k] of t.events) {
      if (k > i) break
      if (prev >= 0) { const g = k - prev; if (!min || g < min) min = g; n++; if (g === 1 || g === 3) bad++ }
      prev = k
    }
    return {bad, min, n}
  }, [t, m, i])
  return <div className="monitor">
    <div className="states" role="img" aria-label={`States of the last 26 cycles; now ${PHASES[phase]}`}>
      {Array.from({length: 26}, (_, k) => { const j = i - 25 + k; return <i key={k} className={j < 1 ? 'none' : 's' + t.phase[j]}/> })}
      <span className="k8"/>
    </div>
    <p className="fine">The last 26 cycles of the running program. Induction asks: if the assertions hold in any 8 consecutive states (bracket), do they hold in the next?</p>
    <dl className="kv tight">
      <div><dt>T1 · step cost</dt><dd>{Math.max(0, m).toLocaleString('en')} steps checked{r.bad ? ` · ${r.bad} violations` : ', all as stated'}</dd></div>
      <div><dt>T2 · gap lattice</dt><dd>{r.n ? <>{r.n.toLocaleString('en')} output gaps, smallest {r.min} cycles</> : 'waiting for the second output change'}</dd></div>
      <div><dt>T5 · progress</dt><dd>{phase === 2 ? 'in WAIT_STATE, bounded by 256' : phase === 3 ? 'in EDGE_WAIT' : phase === 4 ? 'halted' : 'between waits'}</dd></div>
    </dl>
  </div>
}

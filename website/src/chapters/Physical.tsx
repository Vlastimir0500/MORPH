import {useEffect, useRef, useState} from 'react'
import {Minus, Plus, Maximize} from 'lucide-react'
import {layers, signoff, SIGNOFF_RUN} from '../data'
import {LAYER_COLORS, LAYER_NAMES, LAYER_ORDER} from '../scene/layers'
import {Chapter} from './Chapter'

const base = import.meta.env.BASE_URL
type View = 'logic' | 'die' | 'detail'
const FUNCS: [string, string][] = [['program_memory', '#2fd9f5'], ['capture_buffer', '#8d63ff'], ['sequencer', '#ffffff'],
  ['timing_engine', '#c9b6ff'], ['datapath', '#ffffff'], ['input_synchronizer', '#9fb0c4'], ['gpio_output', '#3ee6ff'], ['capture_control', '#8d63ff']]

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D p0; uniform sampler2D p1; uniform sampler2D p2; uniform sampler2D p3;
uniform vec3 colors[11]; uniform float on[11]; uniform vec2 shift; uniform float sep;
uniform vec2 center; uniform float zoom; uniform vec2 aspect;
in vec2 v; out vec4 o;
float mask(int i, vec2 uv){
  if (uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return 0.0;
  vec3 a = texture(p0,uv).rgb, b = texture(p1,uv).rgb, c = texture(p2,uv).rgb, d = texture(p3,uv).rgb;
  float m[11] = float[11](a.r,a.g,a.b,b.r,b.g,b.b,c.r,c.g,c.b,d.r,d.g);
  return m[i];
}
void main(){
  vec3 col = vec3(0.016,0.02,0.028);
  for (int i=0;i<11;i++){
    if (on[i] < 0.5) continue;
    vec2 off = shift * sep * float(i);
    vec2 uv = center + (v - 0.5 - off) * aspect / zoom;
    float m = mask(i, vec2(uv.x, 1.0-uv.y));
    float a = (i==5||i==7||i==9||i==3) ? 0.95 : 0.72;
    col = mix(col, colors[i], m * a);
  }
  o = vec4(col,1.0);
}`
const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }`

function hexRgb(h: string) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] }

function Explorer() {
  const gl = useRef<HTMLCanvasElement>(null)
  const over = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<View>('logic')
  const [on, setOn] = useState<boolean[]>(LAYER_ORDER.map(n => n !== 'nwell'))
  const [sep, setSep] = useState(0)
  const [cells, setCells] = useState(false)
  const [clock, setClock] = useState(false)
  const [ok, setOk] = useState(true)
  const state = useRef({center: [0.5, 0.5], zoom: 1})
  const api = useRef<{draw: () => void} | null>(null)

  useEffect(() => {
    const c = gl.current!
    const ctx = c.getContext('webgl2', {antialias: false})
    if (!ctx) { setOk(false); return }
    const g = ctx
    const sh = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); return s }
    const prog = g.createProgram()!
    g.attachShader(prog, sh(g.VERTEX_SHADER, VERT)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(prog)
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) { setOk(false); return }
    g.useProgram(prog)
    const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf)
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW)
    const loc = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0)
    const files = layers.views[view].files
    const texs = files.map((f, i) => {
      const t = g.createTexture()!
      g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t)
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1, 1, 0, g.RGB, g.UNSIGNED_BYTE, new Uint8Array(3))
      const img = new Image(); img.decoding = 'async'
      img.onload = () => {
        g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t)
        g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, img)
        g.generateMipmap(g.TEXTURE_2D)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
        draw()
      }
      img.src = base + f.file
      g.uniform1i(g.getUniformLocation(prog, 'p' + i), i)
      return t
    })
    g.uniform3fv(g.getUniformLocation(prog, 'colors'), LAYER_ORDER.flatMap(n => hexRgb(LAYER_COLORS[n])))
    const U = (n: string) => g.getUniformLocation(prog, n)
    const draw = () => {
      if (g.isContextLost() || !c.isConnected) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      g.viewport(0, 0, c.width, c.height)
      const [pw, ph] = layers.views[view].px
      const fit = Math.min(W / pw, H / ph)
      g.uniform2f(U('aspect'), W / (pw * fit), H / (ph * fit))
      g.uniform2f(U('center'), state.current.center[0], state.current.center[1])
      g.uniform1f(U('zoom'), state.current.zoom)
      g.uniform1fv(U('on'), (api.current as unknown as {on: boolean[]})?.on?.map(Number) ?? on.map(Number))
      g.uniform2f(U('shift'), 0.012, 0.018)
      g.uniform1f(U('sep'), (api.current as unknown as {sep: number})?.sep ?? 0)
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4)
      drawOverlay()
    }
    const drawOverlay = () => {
      const o = over.current
      if (!o) return
      const ctx2 = o.getContext('2d')!
      const W = o.clientWidth, H = o.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1)
      if (o.width !== Math.round(W * dpr)) { o.width = Math.round(W * dpr); o.height = Math.round(H * dpr) }
      ctx2.setTransform(dpr, 0, 0, dpr, 0, 0); ctx2.clearRect(0, 0, W, H)
      const a = api.current as unknown as {cells: boolean; clock: boolean; phys?: {cells: number[][]; kinds: string[]; clockEdges: number[][]}}
      if (!a?.phys || (!a.cells && !a.clock)) return
      const [x0, y0, x1, y1] = layers.views[view].boxUm as number[]
      const [pw, ph] = layers.views[view].px
      const fit = Math.min(W / pw, H / ph)
      const {center, zoom} = state.current
      const toScreen = (x: number, y: number) => {
        const u = (x - x0) / (x1 - x0), w = 1 - (y - y0) / (y1 - y0)
        return [W / 2 + (u - center[0]) * pw * fit * zoom, H / 2 + (w - (1 - center[1])) * ph * fit * zoom]
      }
      const umPx = (pw * fit * zoom) / (x1 - x0)
      if (a.cells) {
        const colors = Object.fromEntries(FUNCS)
        for (const [x, y, w, k] of a.phys.cells) {
          const col = colors[a.phys.kinds[k]]
          if (!col) continue
          const [sx, sy] = toScreen(x, y + 3.78)
          ctx2.fillStyle = col; ctx2.globalAlpha = 0.85
          ctx2.fillRect(sx, sy, Math.max(1, w * umPx), Math.max(1, 3.78 * umPx))
        }
      }
      if (a.clock) {
        ctx2.globalAlpha = 0.8; ctx2.strokeStyle = '#ffffff'; ctx2.lineWidth = 1
        ctx2.beginPath()
        for (const [ax, ay, bx, by] of a.phys.clockEdges) { const p = toScreen(ax, ay), q = toScreen(bx, by); ctx2.moveTo(p[0], p[1]); ctx2.lineTo(q[0], q[1]) }
        ctx2.stroke()
      }
      ctx2.globalAlpha = 1
    }
    api.current = Object.assign(api.current ?? {}, {draw})
    const ro = new ResizeObserver(draw); ro.observe(c)
    // pan and zoom
    let drag: {x: number; y: number; c: number[]} | null = null
    const pts = new Map<number, {x: number; y: number}>()
    let pinch = 0
    const zoomAt = (f: number) => { state.current.zoom = Math.min(view === 'detail' ? 8 : 40, Math.max(0.8, state.current.zoom * f)); draw() }
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); drag = {x: e.clientX, y: e.clientY, c: [...state.current.center]} }
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return
      pts.set(e.pointerId, {x: e.clientX, y: e.clientY})
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) zoomAt(d / pinch); pinch = d; return
      }
      if (!drag) return
      const [pw, ph] = layers.views[view].px
      const fit = Math.min(c.clientWidth / pw, c.clientHeight / ph)
      state.current.center = [drag.c[0] - (e.clientX - drag.x) / (pw * fit * state.current.zoom), drag.c[1] + (e.clientY - drag.y) / (ph * fit * state.current.zoom)]
      draw()
    }
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; drag = null }
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && Math.abs(e.deltaY) < 4) return; e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015)) }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    c.addEventListener('wheel', wheel, {passive: false})
    ;(api.current as unknown as {zoomAt: (f: number) => void}).zoomAt = zoomAt
    import('../data/physical.json').then(m => { (api.current as unknown as {phys: unknown}).phys = m.default; draw() })
    return () => {
      ro.disconnect(); texs.forEach(t => g.deleteTexture(t))
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel)
    }
  }, [view])

  useEffect(() => {
    Object.assign(api.current ?? (api.current = {draw: () => {}}), {on, sep, cells, clock})
    api.current.draw()
  }, [on, sep, cells, clock])

  const zoom = (f: number) => (api.current as unknown as {zoomAt?: (f: number) => void})?.zoomAt?.(f)
  const resetView = () => { state.current = {center: [0.5, 0.5], zoom: 1}; api.current?.draw() }
  if (!ok) return <img className="explorer-fallback" src={base + 'fallback/die-composite.webp'} alt="Whole die rendered from the signed-off GDS in false colour"/>
  return <div className="explorer">
    <div className="explorer-view">
      <canvas ref={gl} className="explorer-gl" aria-label={`Layout explorer, ${view} view; drag to pan, pinch or ctrl + wheel to zoom`} role="img"/>
      <canvas ref={over} className="explorer-over" aria-hidden/>
      <div className="explorer-zoom">
        <button onClick={() => zoom(1.5)} aria-label="Zoom in"><Plus size={14}/></button>
        <button onClick={() => zoom(1 / 1.5)} aria-label="Zoom out"><Minus size={14}/></button>
        <button onClick={resetView} aria-label="Reset view"><Maximize size={14}/></button>
      </div>
      <p className="explorer-caption">{view === 'die' ? 'whole die 1724.16 × 710.64 µm' : view === 'logic' ? 'logic region 560 × 531 µm' : 'detail 60 × 30 µm near the sequencer'} · GDS masks, false colour</p>
    </div>
    <div className="explorer-side">
      <div className="seg" role="tablist" aria-label="Region">
        {(['logic', 'die', 'detail'] as View[]).map(v => <button key={v} role="tab" aria-selected={v === view} className={v === view ? 'on' : ''}
          onClick={() => { state.current = {center: [0.5, 0.5], zoom: 1}; setView(v) }}>{v === 'logic' ? 'Logic region' : v === 'die' ? 'Whole die' : 'Cell detail'}</button>)}
      </div>
      <fieldset className="layer-list"><legend>GDS layers</legend>
        {LAYER_ORDER.map((n, i) => <label key={n}><input type="checkbox" checked={on[i]} onChange={e => setOn(on.map((x, k) => k === i ? e.target.checked : x))}/>
          <span className="sw" style={{background: LAYER_COLORS[n]}}/>{LAYER_NAMES[n]}</label>)}
      </fieldset>
      <label className="slider"><span>layer separation</span>
        <input type="range" min={0} max={1} step={0.01} value={sep} onChange={e => setSep(+e.target.value)} aria-label="Layer separation"/></label>
      <fieldset className="layer-list"><legend>From the DEF</legend>
        <label><input type="checkbox" checked={cells} onChange={e => setCells(e.target.checked)}/>flip-flops by function</label>
        <label><input type="checkbox" checked={clock} onChange={e => setClock(e.target.checked)}/>clock tree (616 buffers)</label>
      </fieldset>
      {cells && <ul className="legend">{FUNCS.slice(0, 7).map(([k, c]) => <li key={k}><span className="sw" style={{background: c}}/>{k.replace('_', ' ')}</li>)}</ul>}
    </div>
  </div>
}

export function Physical() {
  const s = signoff
  return <Chapter id="physical" n={8} title="Physical implementation" wide
    lede="The layout that was signed off, at the resolution of its masks. Every pixel below is a polygon of the GDS; overlays are read from the final DEF.">
    <Explorer/>
    <div className="metrics">
      {[['process', s.process], ['area', `${s.tiles} tiles · ${s.die[0]} × ${s.die[1]} µm`], ['cells', `${s.cells.toLocaleString('en')} standard cells · ${s.flipflops.toLocaleString('en')} flip-flops`],
        ['utilization', `${s.stdcellArea.toLocaleString('en')} µm² · ${s.utilization} %`], ['setup WNS', `${s.setupWns.join(' / ')} ns (slow / typ / fast)`],
        ['hold WNS', `${s.holdWns} ns (fast corner)`], ['Fmax estimate', `${s.fmax.join(' / ')} MHz`], ['power', `${s.powerMw} mW at 50 MHz (estimate)`],
        ['DRC · LVS · antenna', `${s.drc} · ${s.lvs} · ${s.antenna} (${s.diodes} diodes)`], ['routed wire', `${s.wireMm} mm`], ['clock tree', `${s.ctsBuffers} buffers`],
        ['GDS sha256', s.gds.slice(0, 16) + '…']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </div>
    <p className="fine">Source: <a href={SIGNOFF_RUN}>run {s.run}</a>, commit <code>{s.commit.slice(0, 7)}</code>, {s.date}. Timing, Fmax and power are tool
      results, not measurements. Masks: KLayout renders of the GDS, packed three layers per texture (<code>scripts/export/build_layers.py</code>, GDS sha256 <code>{layers.gdsSha256.slice(0, 8)}…</code>).</p>
  </Chapter>
}

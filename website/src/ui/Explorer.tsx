import {useEffect, useRef, useState} from 'react'
import {Minus, Plus, Maximize} from 'lucide-react'
import {layers} from '../data'
import {LAYER_COLORS, LAYER_NAMES, LAYER_ORDER} from '../scene/layers'
import {sim, type Sim} from '../sim/clock'
import {captureWords, registerValues} from '../sim/state'
import {Choice} from './Machine'

const base = import.meta.env.BASE_URL
type View = 'logic' | 'die' | 'detail'
const FUNCS: [string, string][] = [['program_memory', '#2fd9f5'], ['capture_buffer', '#8d63ff'], ['sequencer', '#ffffff'],
  ['timing_engine', '#c9b6ff'], ['datapath', '#ffffff'], ['input_synchronizer', '#f2b552'], ['gpio_output', '#3ee6ff'], ['capture_control', '#8d63ff']]
const CAPTION: Record<View, string> = {die: 'whole die, 1724 × 711 µm', logic: 'logic region, 560 × 531 µm', detail: 'detail near the sequencer, 60 × 30 µm'}

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }`
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D p0; uniform sampler2D p1; uniform sampler2D p2; uniform sampler2D p3;
uniform vec3 colors[11]; uniform float on[11]; uniform vec2 shift; uniform float sep; uniform float dim;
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
    vec2 uv = center + (v - 0.5 - shift * sep * float(i)) * aspect / zoom;
    float a = (i==5||i==7||i==9||i==3) ? 0.95 : 0.72;
    col = mix(col, colors[i], mask(i, vec2(uv.x, 1.0-uv.y)) * a);
  }
  o = vec4(col * dim, 1.0);
}`
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] }

interface Options {on: boolean[]; sep: number; cells: boolean; clock: boolean; live: boolean}
interface Phys {cells: number[][]; kinds: string[]; clockEdges: number[][]}

/** The GDS masks with pan and zoom; overlays come from the DEF and from the running program. */
export function Explorer() {
  const gl = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<View>('logic')
  const [opts, setOpts] = useState<Options>({on: LAYER_ORDER.map(n => n !== 'nwell'), sep: 0, cells: false, clock: false, live: true})
  const [ok, setOk] = useState(true)
  const cam = useRef({x: 0.5, y: 0.5, zoom: 1}), live = useRef(opts)
  const api = useRef<{draw: () => void; zoom: (f: number) => void; pan: (x: number, y: number) => void} | null>(null)

  useEffect(() => {
    const c = gl.current!, o = over.current!
    const g = c.getContext('webgl2', {antialias: false})
    if (!g) { setOk(false); return }
    let gone = false
    const shader = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); return s }
    const prog = g.createProgram()!
    g.attachShader(prog, shader(g.VERTEX_SHADER, VERT)); g.attachShader(prog, shader(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(prog)
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) { setOk(false); return }
    g.useProgram(prog)
    const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf)
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW)
    const loc = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0)
    const at = Object.fromEntries(['aspect', 'center', 'zoom', 'on', 'shift', 'sep', 'dim', 'colors'].map(n => [n, g.getUniformLocation(prog, n)]))
    g.uniform3fv(at.colors, LAYER_ORDER.flatMap(n => rgb(LAYER_COLORS[n])))
    const V = layers.views[view], [pw, ph] = V.px, [x0, y0, x1, y1] = V.boxUm as number[]
    const maxZoom = view === 'detail' ? 8 : 40
    if (view !== 'die') { // fill the frame; the control registers are at the top edge of the logic
      const W = c.clientWidth, H = c.clientHeight, f = Math.min(W / pw, H / ph), z = Math.max(W / pw, H / ph) / f
      cam.current = {x: 0.5, y: view === 'logic' ? 1 - H / (2 * ph * f * z) : 0.5, zoom: z}
    }
    const texs = V.files.map((f, i) => {
      const t = g.createTexture()!
      g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t)
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1, 1, 0, g.RGB, g.UNSIGNED_BYTE, new Uint8Array(3))
      g.uniform1i(g.getUniformLocation(prog, 'p' + i), i)
      const img = new Image(); img.decoding = 'async'
      img.onload = () => {
        if (gone || g.isContextLost()) return
        g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t)
        g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, img)
        g.generateMipmap(g.TEXTURE_2D)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
        draw()
      }
      img.src = base + f.file
      return t
    })

    let phys: Phys | null = null, regs: Record<string, number[][]> | null = null
    const fit = () => Math.min(c.clientWidth / pw, c.clientHeight / ph)
    const draw = () => {
      if (gone || g.isContextLost()) return
      const dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight, q = live.current
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      g.viewport(0, 0, c.width, c.height)
      g.uniform2f(at.aspect, W / (pw * fit()), H / (ph * fit()))
      g.uniform2f(at.center, cam.current.x, cam.current.y); g.uniform1f(at.zoom, cam.current.zoom)
      g.uniform1fv(at.on, q.on.map(Number)); g.uniform2f(at.shift, 0.012, 0.018); g.uniform1f(at.sep, q.sep)
      g.uniform1f(at.dim, q.live || q.cells || q.clock ? 0.42 : 1)
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4)
      overlay(sim)
    }
    const overlay = (s: Sim) => {
      const ctx = o.getContext('2d')!, W = o.clientWidth, H = o.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), q = live.current
      if (o.width !== Math.round(W * dpr) || o.height !== Math.round(H * dpr)) { o.width = Math.round(W * dpr); o.height = Math.round(H * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H)
      const z = fit() * cam.current.zoom, um = pw * z / (x1 - x0)
      const sx = (x: number) => W / 2 + ((x - x0) / (x1 - x0) - cam.current.x) * pw * z
      const sy = (y: number) => H / 2 + (cam.current.y - (y - y0) / (y1 - y0)) * ph * z
      const cell = (x: number, y: number, w: number) => ctx.fillRect(sx(x), sy(y + 3.78), Math.max(1.2, w * um), Math.max(1.2, 3.78 * um))
      if (q.cells && phys) {
        const colours = Object.fromEntries(FUNCS)
        ctx.globalAlpha = q.live ? 0.3 : 0.85
        for (const [x, y, w, k] of phys.cells) { const col = colours[phys.kinds[k]]; if (col) { ctx.fillStyle = col; cell(x, y, w) } }
      }
      if (q.clock && phys) {
        ctx.globalAlpha = 0.7; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath()
        for (const [ax, ay, bx, by] of phys.clockEdges) { ctx.moveTo(sx(ax), sy(ay)); ctx.lineTo(sx(bx), sy(by)) }
        ctx.stroke()
      }
      if (q.live && regs) {
        // the positions are cell centres; a bit is drawn when it is 1
        const R = regs, bit = (key: string, b: number) => { const [x, y] = R[key][b]; cell(x - 6.48, y - 1.89, 12.96) }
        const t = s.trace, i = s.index, pc = t.pc[i]
        for (let a = 0; a < 64; a++) {
          const w = s.program.words[a] ?? 0
          ctx.globalAlpha = a === pc ? 1 : 0.5; ctx.fillStyle = a === pc ? '#ffffff' : '#2fd9f5'
          for (let b = 0; b < 16; b++) if ((w >> b) & 1) bit('prog_mem', a * 16 + b)
        }
        ctx.globalAlpha = 1
        for (const [key, v, width] of registerValues(s)) {
          ctx.fillStyle = key === 'wait_count' ? '#b79cff' : key.startsWith('pin_o') ? '#3ee6ff' : key.startsWith('pin_') ? '#f2b552' : '#ffffff'
          for (let b = 0; b < width; b++) if ((v >> b) & 1) bit(key, b)
        }
        ctx.fillStyle = '#b79cff'
        captureWords(s).forEach((w, k) => { for (let b = 0; b < 32; b++) if ((w >>> b) & 1) bit('trace_events', k * 32 + b) })
      }
      ctx.globalAlpha = 1
    }
    let visible = false, last = -1, program = ''
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) draw() })
    io.observe(c)
    const off = sim.onFrame(s => {
      if (!visible || !live.current.live || (s.index === last && s.program.id === program)) return
      last = s.index; program = s.program.id
      overlay(s)
    })
    const zoom = (f: number) => { cam.current.zoom = Math.min(maxZoom, Math.max(0.8, cam.current.zoom * f)); draw() }
    const pan = (dx: number, dy: number) => {
      const k = fit() * cam.current.zoom
      cam.current.x = Math.min(1.1, Math.max(-0.1, cam.current.x - dx / (pw * k))); cam.current.y = Math.min(1.1, Math.max(-0.1, cam.current.y + dy / (ph * k)))
      draw()
    }
    api.current = {draw, zoom, pan}
    const ro = new ResizeObserver(draw); ro.observe(c)
    const pts = new Map<number, {x: number; y: number}>()
    const spread = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}) }
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const before = pts.size === 2 ? spread() : 0, dx = e.clientX - p.x, dy = e.clientY - p.y
      p.x = e.clientX; p.y = e.clientY
      if (before) zoom(spread() / before); else pan(dx, dy)
    }
    const up = (e: PointerEvent) => { pts.delete(e.pointerId) }
    // a plain wheel scrolls the page; with ctrl or cmd (and trackpad pinch) it zooms
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.004)) } }
    const key = (e: KeyboardEvent) => {
      const s = 60
      if (e.key === 'ArrowLeft') pan(s, 0); else if (e.key === 'ArrowRight') pan(-s, 0)
      else if (e.key === 'ArrowUp') pan(0, s); else if (e.key === 'ArrowDown') pan(0, -s)
      else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else return
      e.preventDefault(); e.stopPropagation()
    }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up); c.addEventListener('wheel', wheel, {passive: false}); c.addEventListener('keydown', key)
    Promise.all([import('../data/physical.json'), import('../data/registers.json')]).then(([p, r]) => {
      phys = p.default as unknown as Phys; regs = r.default.registers as unknown as Record<string, number[][]>; draw()
    })
    return () => {
      gone = true; off(); ro.disconnect(); io.disconnect(); texs.forEach(t => g.deleteTexture(t)); g.deleteBuffer(buf); g.deleteProgram(prog)
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel); c.removeEventListener('keydown', key)
    }
  }, [view])
  useEffect(() => { live.current = opts; api.current?.draw() }, [opts])

  const set = (o: Partial<Options>) => setOpts(q => ({...q, ...o}))
  const home = () => { cam.current = {x: 0.5, y: 0.5, zoom: 1}; api.current?.draw() }
  if (!ok) return <figure className="explorer-fallback"><img src={base + 'fallback/die-composite.webp'} alt="Whole die rendered from the signed-off GDS in false colour"/>
    <figcaption className="fine">The interactive explorer needs WebGL 2. This is the whole die, rendered from the same GDS masks.</figcaption></figure>
  return <div className="explorer">
    <div className="explorer-view">
      <canvas ref={gl} className="explorer-gl" tabIndex={0} role="img"
        aria-label={`Layout explorer, ${CAPTION[view]}. Drag or use the arrow keys to pan; plus and minus, pinch, or control and wheel to zoom.`}/>
      <canvas ref={over} className="explorer-over" aria-hidden/>
      <div className="explorer-zoom">
        <button onClick={() => api.current?.zoom(1.5)} aria-label="Zoom in"><Plus size={14}/></button>
        <button onClick={() => api.current?.zoom(1 / 1.5)} aria-label="Zoom out"><Minus size={14}/></button>
        <button onClick={home} aria-label="Reset view"><Maximize size={14}/></button>
      </div>
      <p className="explorer-caption">{CAPTION[view]} · GDS masks, false colour</p>
    </div>
    <div className="explorer-side">
      <Choice label="Region" value={view} options={[['logic', 'Logic'], ['die', 'Die'], ['detail', 'Cells']]}
        onChange={(v: View) => { cam.current = {x: 0.5, y: 0.5, zoom: 1}; setView(v) }}/>
      <fieldset className="layer-list"><legend>On top of the masks</legend>
        <label><input type="checkbox" checked={opts.live} onChange={e => set({live: e.target.checked})}/>bits that are 1 now</label>
        <label><input type="checkbox" checked={opts.cells} onChange={e => set({cells: e.target.checked})}/>flip-flops by function</label>
        <label><input type="checkbox" checked={opts.clock} onChange={e => set({clock: e.target.checked})}/>clock tree, 616 buffers</label>
      </fieldset>
      {opts.cells && <ul className="legend">{FUNCS.slice(0, 7).map(([k, c]) => <li key={k}><span className="sw" style={{background: c}}/>{k.replace('_', ' ')}</li>)}</ul>}
      <fieldset className="layer-list"><legend>GDS layers</legend>
        {LAYER_ORDER.map((n, i) => <label key={n}><input type="checkbox" checked={opts.on[i]} onChange={e => set({on: opts.on.map((x, k) => k === i ? e.target.checked : x)})}/>
          <span className="sw" style={{background: LAYER_COLORS[n]}}/>{LAYER_NAMES[n]}</label>)}
      </fieldset>
      <label className="slider"><span>pull the layers apart</span>
        <input type="range" min={0} max={1} step={0.01} value={opts.sep} onChange={e => set({sep: +e.target.value})} aria-label="Layer separation"/></label>
    </div>
  </div>
}

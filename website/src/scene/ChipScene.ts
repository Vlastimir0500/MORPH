import * as THREE from 'three'
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js'
import {windowOf, type Sim} from '../sim/clock'
import {captureWords, registerValues} from '../sim/state'
import {layers} from '../data'
import {LAYER_COLORS, LAYER_ORDER} from './layers'
import {initialPose, type Pose} from './choreography'

/*
 * Everything placed in this scene is read from the signed-off layout of
 * commit 1290ce4 (signoff run 44727701671):
 *   - die and layer sheets: GDS masks (KLayout), recoloured per layer;
 *   - clock tree: CTS edges; register bits: placement of the flip-flop that
 *     drives each architectural register bit, at its cell footprint.
 * Values come from the shared simulation.  Invented: colours, lighting, the
 * height of a lit bit, the vertical separation of the layers, the arcs that
 * show data moving between registers, and the waveform leaving the pads.
 */

export interface Physical {pins: (string | number)[][]; clockEdges: number[][]}
export interface Registers {registers: Record<string, number[][]>}

const DIE_W = 1724.16, DIE_H = 710.64, S = 0.01
const CELL_W = 12.96 * S, CELL_H = 3.78 * S
const world = (x: number, y: number, h = 0) => new THREE.Vector3((x - DIE_W / 2) * S, h, -(y - DIE_H / 2) * S)

/** functional block, colour, registers; the order is the focus index */
export const GROUPS: [string, string, string[]][] = [
  ['program_memory', '#23b4d8', ['prog_mem']],
  ['sequencer', '#ffffff', ['ir', 'pc', 'state', 'loop_active', 'loop_pc', 'loop_remaining', 'loop_target']],
  ['timing_engine', '#9b74ff', ['wait_count']],
  ['input_synchronizer', '#ffc46b', ['pin_sync_1', 'pin_sync_2', 'pin_prev']],
  ['datapath', '#eaf2fa', ['shift_reg', 'sample_reg']],
  ['gpio_output', '#3ee6ff', ['pin_out', 'pin_oe']],
  ['capture_buffer', '#9b74ff', ['trace_events', 'trace_event_count', 'trace_overflow', 'trace_primed', 'trace_ticks']],
]

const sheetVert = /* glsl */`
varying vec2 vUv; varying vec3 vPos;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`

const layerFrag = /* glsl */`
uniform sampler2D map; uniform int channel; uniform vec3 color; uniform float opacity; uniform float lift;
varying vec2 vUv;
void main(){
  vec3 t = texture2D(map, vUv).rgb;
  float m = channel==0 ? t.r : channel==1 ? t.g : t.b;
  float a = smoothstep(0.12, 0.75, m) * opacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(color * (0.34 + 0.5*lift), a);
}`

/** The die surface: the masks set base colour and gloss; light and thin-film tint are illustrative. */
const dieFrag = /* glsl */`
uniform sampler2D p0; uniform sampler2D p1; uniform sampler2D p2; uniform sampler2D p3; uniform float opacity; uniform float focus;
varying vec2 vUv; varying vec3 vPos;
vec3 film(float x){ return 0.5 + 0.5*cos(6.28318*(x + vec3(0.02,0.36,0.62))); }
void main(){
  vec3 a=texture2D(p0,vUv).rgb, b=texture2D(p1,vUv).rgb, c=texture2D(p2,vUv).rgb, d=texture2D(p3,vUv).rgb;
  vec3 V = normalize(cameraPosition - vPos), N = vec3(0.0,1.0,0.0);
  float metal = c.r*0.35 + c.b*0.45 + d.g*0.9 + b.g*0.2;
  vec3 col = vec3(0.0022,0.0030,0.0050);
  col = mix(col, vec3(0.006,0.018,0.024), a.g*0.8);
  col = mix(col, vec3(0.026,0.012,0.066), a.b*0.6);
  col = mix(col, vec3(0.005,0.030,0.044), b.g*0.6);
  col = mix(col, vec3(0.008,0.066,0.094), c.r*0.5);
  col = mix(col, vec3(0.034,0.019,0.104), c.b*0.5);
  col = mix(col, vec3(0.052,0.060,0.078), d.g*0.8);
  float nv = max(dot(N,V), 0.0), fres = pow(1.0-nv, 3.0);
  vec3 tint = film(nv*1.7 + vUv.x*0.35 + metal*0.18);
  // two wide lights reflected in the wafer surface
  vec3 R = reflect(-V, N);
  float s1 = pow(max(dot(R, normalize(vec3(-0.62,0.62,-0.50))),0.0), 22.0);
  float s2 = pow(max(dot(R, normalize(vec3(0.75,0.45,-0.35))),0.0), 14.0);
  col += (0.12 + metal) * (s1*vec3(0.20,0.34,0.40) + s2*vec3(0.20,0.13,0.36)) * mix(vec3(1.0), tint*1.6, 0.6);
  col += tint * fres * (0.035 + 0.05*metal);
  col *= 1.0 - 0.2*focus;
  gl_FragColor = vec4(col, opacity);
}`

const bitVert = /* glsl */`
attribute vec3 iPos; attribute vec3 iColor; attribute float iGlow; attribute float iGroup;
uniform float focusGroup; uniform float focus; uniform float activity;
varying vec3 vColor; varying float vGlow; varying float vTop; varying float vDim;
void main(){
  float on = 1.0 - step(0.5, abs(iGroup - focusGroup));
  vDim = mix(1.0, mix(0.10, 1.0, on), focus);
  vGlow = max(iGlow * activity, on * focus * (0.55 + 0.45*iGlow));
  vColor = iColor; vTop = position.y + 0.5;
  float h = 0.012 + 0.11*vGlow*vDim;
  vec3 p = position * vec3(${CELL_W.toFixed(4)}, h, ${CELL_H.toFixed(4)});
  p.y += 0.5*h;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + iPos, 1.0);
}`
const bitFrag = /* glsl */`
uniform float opacity;
varying vec3 vColor; varying float vGlow; varying float vTop; varying float vDim;
void main(){
  vec3 c = vColor * (0.05 + 0.95*vGlow*vGlow*(0.35 + 0.65*vTop)) * vDim * 1.25;
  gl_FragColor = vec4(c, (0.30 + 0.70*min(1.0,vGlow)) * opacity * (0.25 + 0.75*vDim));
}`

const clockVert = /* glsl */`
attribute float depth; varying float vDepth;
void main(){ vDepth = depth; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const clockFrag = /* glsl */`
uniform float phase; uniform float opacity; uniform float activity; varying float vDepth;
void main(){
  float d = vDepth - phase;
  float pulse = (d > 0.0 ? exp(-d*d*400.0) : exp(d*7.0)) * activity * (1.0 - smoothstep(0.9,1.3,phase));
  gl_FragColor = vec4(mix(vec3(0.10,0.17,0.30), vec3(0.16,0.40,0.62), pulse), (0.05 + 0.30*pulse) * opacity);
}`

const arcFrag = /* glsl */`
uniform vec3 color; uniform float heads[3]; uniform float opacity; varying vec2 vUv;
void main(){
  float g = 0.0;
  for (int i=0;i<3;i++){ float d = heads[i] - vUv.x; if (heads[i] >= 0.0 && d > 0.0) g += exp(-d*7.0) * (1.0 - smoothstep(1.0,1.6,heads[i])); }
  gl_FragColor = vec4(color * (0.5 + 1.4*g), (0.05 + min(1.0,g)) * opacity);
}`

const curtainVert = /* glsl */`
attribute float up; attribute float fade; varying float vUp; varying float vFade;
void main(){ vUp = up; vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const curtainFrag = /* glsl */`
uniform vec3 color; uniform float opacity; varying float vUp; varying float vFade;
void main(){ gl_FragColor = vec4(color * 0.55, (0.10 + 0.38*pow(vUp,3.0)) * vFade * opacity); }`

const floorFrag = /* glsl */`
uniform float opacity; varying vec2 vUv;
void main(){
  vec2 q = (vUv - 0.5) * vec2(1.0, 1.35); float r = length(q);
  vec3 c = mix(vec3(0.012,0.055,0.075), vec3(0.030,0.014,0.075), smoothstep(-0.3,0.3,q.x));
  gl_FragColor = vec4(c, smoothstep(0.5,0.0,r)*0.85*opacity);
}`

interface Arc {mat: THREE.ShaderMaterial; heads: number[]}
interface Curtain {pos: THREE.BufferAttribute; line: THREE.BufferAttribute; group: THREE.Group; mat: THREE.ShaderMaterial; lineMat: THREE.LineBasicMaterial}
interface Sheet {mesh: THREE.Mesh; mat: THREE.ShaderMaterial; frame: THREE.LineBasicMaterial; base: number}
const N_CURTAIN = 260, MAX_PINS = 3

export class ChipScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300)
  private composer: EffectComposer
  private root = new THREE.Group()
  private sheets: Sheet[] = []
  private dieMat!: THREE.ShaderMaterial
  private bitMat!: THREE.ShaderMaterial
  private clockMat!: THREE.ShaderMaterial
  private floorMat!: THREE.ShaderMaterial
  private solids: [THREE.Material, number][] = []
  private bitGeo!: THREE.InstancedBufferGeometry
  private bitIndex: Record<string, number[]> = {}
  private target!: Float32Array
  private glow!: Float32Array
  private arcs: Record<string, Arc> = {}
  private curtains: Curtain[] = []
  private pads: THREE.MeshBasicMaterial[] = []
  private pinPos = new Map<string, THREE.Vector3>()
  private lastIndex = -1
  private lastProgram = ''
  private time = 0
  private aspect = 1
  private quality = 1
  private samples: number[] = []
  private sampled = 0
  private warmup = 2
  private trials = 4
  private before = 0
  private textures: THREE.Texture[] = []
  private bloom: UnrealBloomPass
  private light = false
  private slow = 0
  private drawn = 0
  private lastDraw = 0
  private stale = true
  private shown: unknown[] = []
  /** 0…1, from the soundtrack: the glow rises with each chord.  It carries no information about the chip. */
  swell = 0
  private focusGroup = 0
  private focusAmount = 0
  readonly anchors: Record<string, THREE.Vector3> = {}
  readonly layerAnchors: THREE.Vector3[] = []
  readonly pose: Pose = initialPose()
  /** functional block named by the page, or null */
  focus: string | null = null
  still = false

  constructor(private canvas: HTMLCanvasElement, phys: Physical, regs: Registers, private base: string) {
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: true, powerPreference: 'high-performance'})
    this.renderer.setClearColor(0x000000, 0)
    const gl = this.renderer.getContext(), id = gl.getExtension('WEBGL_debug_renderer_info')
    this.light = /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(id ? id.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.scene.add(this.root)
    for (const [name, x] of phys.pins) this.pinPos.set(String(name), world(Number(x), DIE_H, 0.02))
    this.scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x05060a, 0.7))
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-6, 12, 8); this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x8b5cf6, 2.2); rim.position.set(9, 3, -10); this.scene.add(rim)

    this.buildBody()
    this.buildSheets()
    this.buildClock(phys.clockEdges)
    this.buildBits(regs)
    this.buildPins()
    this.buildArcs()

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: this.light ? 0 : 4}))
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.62)
    this.composer.addPass(this.bloom)
    if (this.light) { this.bloom.enabled = false; this.quality = 0.5 }
    this.composer.addPass(new OutputPass())
  }

  // ------------------------------------------------------------------ build
  private tex(file: string) {
    const t = new THREE.TextureLoader().load(this.base + file, () => { this.stale = true })
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = this.light ? 1 : Math.min(16, this.renderer.capabilities.getMaxAnisotropy())
    this.textures.push(t)
    return t
  }

  private buildBody() {
    const h = 0.34, geo = new THREE.BoxGeometry(DIE_W * S, h, DIE_H * S)
    const body = new THREE.MeshStandardMaterial({color: 0x12171f, metalness: 0.85, roughness: 0.34, transparent: true})
    const slab = new THREE.Mesh(geo, body); slab.position.y = -h / 2 - 0.005
    const edge = new THREE.LineBasicMaterial({color: 0x9fb4c8, transparent: true, opacity: 0.5})
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge); edges.position.copy(slab.position)
    this.solids.push([body, 1], [edge, 0.5])
    const files = layers.views.die.files.map(f => this.tex(f.file))
    this.dieMat = new THREE.ShaderMaterial({vertexShader: sheetVert, fragmentShader: dieFrag, transparent: true,
      uniforms: {p0: {value: files[0]}, p1: {value: files[1]}, p2: {value: files[2]}, p3: {value: files[3]}, opacity: {value: 1}, focus: {value: 0}}})
    const die = new THREE.Mesh(new THREE.PlaneGeometry(DIE_W * S, DIE_H * S), this.dieMat)
    die.rotation.x = -Math.PI / 2; die.position.y = 0.001; die.renderOrder = 1
    this.floorMat = new THREE.ShaderMaterial({vertexShader: sheetVert, fragmentShader: floorFrag, transparent: true, depthWrite: false, uniforms: {opacity: {value: 1}}})
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), this.floorMat)
    floor.rotation.x = -Math.PI / 2; floor.position.y = -1.1; floor.renderOrder = -1
    this.root.add(slab, edges, die, floor)
  }

  private buildSheets() {
    const [x0, y0, x1, y1] = layers.views.logic.boxUm as number[]
    const files = layers.views.logic.files.map(f => this.tex(f.file))
    const packs = layers.packs as (string | null)[][]
    const c = world((x0 + x1) / 2, (y0 + y1) / 2)
    const plane = new THREE.PlaneGeometry((x1 - x0) * S, (y1 - y0) * S), outline = new THREE.EdgesGeometry(plane)
    LAYER_ORDER.forEach((name, i) => {
      const p = packs.findIndex(pk => pk.includes(name))
      const mat = new THREE.ShaderMaterial({vertexShader: sheetVert, fragmentShader: layerFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {map: {value: files[p]}, channel: {value: packs[p].indexOf(name)}, color: {value: new THREE.Color(LAYER_COLORS[name])}, opacity: {value: 0}, lift: {value: 0}}})
      const mesh = new THREE.Mesh(plane, mat)
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(c.x, 0, c.z); mesh.renderOrder = 2 + i
      const frame = new THREE.LineBasicMaterial({color: LAYER_COLORS[name], transparent: true, opacity: 0})
      mesh.add(new THREE.LineSegments(outline, frame))
      this.root.add(mesh)
      this.sheets.push({mesh, mat, frame, base: name.startsWith('via') || name === 'cont' ? 0.8 : name === 'nwell' ? 0.3 : 0.5})
      this.layerAnchors.push(new THREE.Vector3())
    })
  }

  private buildClock(edges: number[][]) {
    const key = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`
    const children = new Map<string, number[]>(), ends = new Set<string>()
    edges.forEach(([a, b, c, d], i) => {
      const k = key(a, b), list = children.get(k)
      if (list) list.push(i); else children.set(k, [i])
      ends.add(key(c, d))
    })
    const depth = new Float32Array(edges.length).fill(-1)
    const queue: [string, number][] = [...children.keys()].filter(k => !ends.has(k)).map(r => [r, 0])
    let maxD = 1
    for (let q = 0; q < queue.length; q++) {
      const [k, d] = queue[q]
      for (const i of children.get(k) ?? []) {
        if (depth[i] >= 0) continue
        depth[i] = d; maxD = Math.max(maxD, d + 1)
        queue.push([key(edges[i][2], edges[i][3]), d + 1])
      }
    }
    const pos = new Float32Array(edges.length * 6), dep = new Float32Array(edges.length * 2)
    edges.forEach(([a, b, c, d], i) => {
      const p = world(a, b, 0.015), q = world(c, d, 0.015)
      pos.set([p.x, p.y, p.z, q.x, q.y, q.z], i * 6)
      dep.set([Math.max(0, depth[i]) / maxD, (Math.max(0, depth[i]) + 1) / maxD], i * 2)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('depth', new THREE.BufferAttribute(dep, 1))
    this.clockMat = new THREE.ShaderMaterial({vertexShader: clockVert, fragmentShader: clockFrag, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: {phase: {value: 0}, opacity: {value: 1}, activity: {value: 1}}})
    const lines = new THREE.LineSegments(g, this.clockMat); lines.renderOrder = 20
    this.root.add(lines)
  }

  private buildBits(regs: Registers) {
    const pos: number[] = [], col: number[] = [], grp: number[] = []
    GROUPS.forEach(([, colour, keys], gi) => {
      const c = new THREE.Color(colour)
      for (const key of keys) {
        const at = new THREE.Vector3()
        this.bitIndex[key] = regs.registers[key].map(([x, y]) => {
          const p = world(x, y, 0.004); at.add(p)
          pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); grp.push(gi)
          return grp.length - 1
        })
        this.anchors[key] = at.multiplyScalar(1 / regs.registers[key].length)
      }
    })
    const n = grp.length
    this.target = new Float32Array(n); this.glow = new Float32Array(n)
    const box = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry()
    g.index = box.index; g.setAttribute('position', box.getAttribute('position')); g.instanceCount = n
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(col), 3))
    g.setAttribute('iGroup', new THREE.InstancedBufferAttribute(new Float32Array(grp), 1))
    g.setAttribute('iGlow', new THREE.InstancedBufferAttribute(this.glow, 1).setUsage(THREE.DynamicDrawUsage))
    this.bitGeo = g
    this.bitMat = new THREE.ShaderMaterial({vertexShader: bitVert, fragmentShader: bitFrag, transparent: true,
      uniforms: {opacity: {value: 1}, activity: {value: 1}, focus: {value: 0}, focusGroup: {value: 0}}})
    const mesh = new THREE.Mesh(g, this.bitMat); mesh.frustumCulled = false; mesh.renderOrder = 30
    this.root.add(mesh)
  }

  private pad(pin: number, name = 'uio_out') { return this.pinPos.get(`${name}[${pin}]`) ?? world(80, DIE_H, 0.02) }

  private buildPins() {
    for (let pin = 0; pin < 8; pin++) {
      const mat = new THREE.MeshBasicMaterial({color: 0x3ee6ff, transparent: true, opacity: 0.2})
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.1), mat)
      m.position.copy(this.pad(pin)); this.root.add(m); this.pads.push(mat)
    }
    for (const colour of [0x3ee6ff, 0x9b74ff, 0xeaf2fa].slice(0, MAX_PINS)) {
      const up = new Float32Array(N_CURTAIN * 2), fade = new Float32Array(N_CURTAIN * 2), index: number[] = []
      for (let k = 0; k < N_CURTAIN; k++) {
        up[k * 2 + 1] = 1; fade[k * 2] = fade[k * 2 + 1] = (1 - k / N_CURTAIN) ** 1.3
        if (k) index.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2)
      }
      const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(N_CURTAIN * 6), 3).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('position', pos); g.setAttribute('up', new THREE.BufferAttribute(up, 1)); g.setAttribute('fade', new THREE.BufferAttribute(fade, 1)); g.setIndex(index)
      const mat = new THREE.ShaderMaterial({vertexShader: curtainVert, fragmentShader: curtainFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {color: {value: new THREE.Color(colour)}, opacity: {value: 1}}})
      const line = new THREE.BufferAttribute(new Float32Array(N_CURTAIN * 3), 3).setUsage(THREE.DynamicDrawUsage)
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', line)
      const lineMat = new THREE.LineBasicMaterial({color: colour, transparent: true})
      const group = new THREE.Group(), wall = new THREE.Mesh(g, mat), top = new THREE.Line(lg, lineMat)
      wall.frustumCulled = top.frustumCulled = false
      group.add(wall, top); this.root.add(group)
      this.curtains.push({pos, line, group, mat, lineMat})
    }
  }

  private buildArcs() {
    const A = this.anchors
    const add = (name: string, a: THREE.Vector3, b: THREE.Vector3, h: number, colour: number) => {
      const mid = a.clone().lerp(b, 0.5); mid.y += h
      const geo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone()), 60, 0.009, 6)
      const heads = [-1, -1, -1]
      const mat = new THREE.ShaderMaterial({vertexShader: sheetVert, fragmentShader: arcFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: {color: {value: new THREE.Color(colour)}, heads: {value: heads}, opacity: {value: 1}}})
      const m = new THREE.Mesh(geo, mat); m.renderOrder = 40; this.root.add(m)
      this.arcs[name] = {mat, heads}
    }
    add('fetch', A.prog_mem, A.ir, 1.0, 0x3ee6ff)
    add('wait', A.ir, A.wait_count, 0.5, 0x9b74ff)
    add('data', A.ir, A.shift_reg, 0.45, 0xeaf2fa)
    add('drive', A.ir, A.pin_out, 0.6, 0x3ee6ff)
    add('pad', A.pin_out, this.pad(0), 0.25, 0xeaf2fa)
    add('sense', this.pad(0, 'uio_in'), A.pin_sync_1, 0.25, 0xffc46b)
    add('edge', A.pin_prev, A.ir, 0.5, 0xffc46b)
  }

  // ------------------------------------------------------------- per frame
  resize(w: number, h: number) {
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75) * this.quality
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h)
    this.aspect = w / h
    this.stale = true
  }

  private send(name: string) {
    const heads = this.arcs[name].heads
    let k = heads.findIndex(v => v < 0)
    if (k < 0) k = heads.indexOf(Math.max(...heads))
    heads[k] = 0
  }

  /** The machine state at the current cycle, on the flip-flops that hold it. */
  private sync(s: Sim, dt: number) {
    const t = s.trace, i = s.index, T = this.target, mem = this.bitIndex.prog_mem, words = s.program.words
    const pc = t.pc[i], fetching = t.phase[i] <= 1
    for (let a = 0; a < 64; a++) {
      const w = words[a] ?? 0, here = a === pc
      for (let b = 0; b < 16; b++) T[mem[a * 16 + b]] = (w >> b) & 1 ? (here ? (fetching ? 1.3 : 0.95) : 0.42) : here ? 0.22 : 0
    }
    const put = (key: string, v: number, width: number) => { const idx = this.bitIndex[key]; for (let b = 0; b < width; b++) T[idx[b]] = (v >> b) & 1 }
    for (const [key, v, width] of registerValues(s)) put(key, v, width)
    const cap = captureWords(s), buf = this.bitIndex.trace_events
    for (let k = 0; k < buf.length; k++) { const w = cap[k >> 5]; T[buf[k]] = w === undefined ? 0 : (w >>> (k & 31)) & 1 ? 1 : 0.15 }
    put('trace_event_count', cap.length, 4)
    // a short afterglow keeps single cycles visible; it settles on the exact state
    const fall = this.still ? 1 : 1 - Math.exp(-dt * 9)
    for (let k = 0; k < T.length; k++) this.glow[k] = T[k] >= this.glow[k] ? T[k] : this.glow[k] + (T[k] - this.glow[k]) * fall
    this.bitGeo.getAttribute('iGlow').needsUpdate = true

    if (s.program.id !== this.lastProgram) { this.lastProgram = s.program.id; this.lastIndex = -1 }
    if (!this.still && this.lastIndex >= 0 && i > this.lastIndex) {
      for (let k = Math.max(this.lastIndex + 1, i - 24); k <= i; k++) {
        if (t.phase[k] === 1) {
          this.send('fetch')
          const op = t.ir[k] >> 12
          if (op === 3) this.send('wait')
          else if (op === 5 || op === 10 || op === 2) this.send('data')
          else if (op === 4) this.send('edge')
          else if (op === 1 || op === 7 || op === 11 || op === 12) this.send('drive')
        }
        if (t.out[k] !== t.out[k - 1] || t.oe[k] !== t.oe[k - 1]) this.send('pad')
        if (t.input[k] !== t.input[k - 1]) this.send('sense')
      }
    }
    this.lastIndex = i
    for (const a of Object.values(this.arcs)) for (let k = 0; k < 3; k++) if (a.heads[k] >= 0) { a.heads[k] += dt * 2.2; if (a.heads[k] > 1.7) a.heads[k] = -1 }

    for (let p = 0; p < 8; p++) this.pads[p].opacity = ((t.oe[i] >> p) & 1 ? ((t.out[i] >> p) & 1 ? 1 : 0.45) : 0.12) * this.pose.opacity

    // the recent waveform of each active pin, leaving its pad
    const oneWire = Boolean(s.program.slaveLow), pins = oneWire ? [0] : s.program.pins
    const step = windowOf(s.program) * 0.9 / N_CURTAIN, frac = (s.t % step) / step
    this.curtains.forEach((c, n) => {
      const pin = pins[n]
      c.group.visible = pin !== undefined
      if (pin === undefined) return
      const at = this.pad(pin), P = c.pos.array as Float32Array, L = c.line.array as Float32Array
      const z = at.z - 0.14 - n * 0.5
      for (let k = 0; k < N_CURTAIN; k++) {
        const j = Math.floor(k === 0 ? s.t : s.t - (k + frac) * step)
        const v = j < 1 ? 0 : oneWire ? t.input[j] & 1 : (t.oe[j] >> pin) & 1 ? (t.out[j] >> pin) & 1 : 0.5
        const x = at.x + (k === 0 ? 0 : k + frac) * 0.034, y = 0.03 + v * 0.5
        P[k * 6] = P[k * 6 + 3] = x; P[k * 6 + 1] = 0.02; P[k * 6 + 4] = y; P[k * 6 + 2] = P[k * 6 + 5] = z
        L[k * 3] = x; L[k * 3 + 1] = y; L[k * 3 + 2] = z
      }
      c.pos.needsUpdate = c.line.needsUpdate = true
    })
  }

  /** True if the picture would differ from the one on screen.  Without idle motion it depends only on these values. */
  private changed(s: Sim) {
    const now = [s.program, s.t, s.rate, this.focus, this.still, ...Object.values(this.pose)]
    const same = this.still && !this.stale && now.length === this.shown.length && now.every((v, i) => v === this.shown[i])
    this.shown = now; this.stale = false
    return !same
  }

  frame(s: Sim, dt: number) {
    if (!this.changed(s)) { this.lastDraw = 0; return }
    this.time += dt
    const P = this.pose, rad = Math.PI / 180
    // a slow, bounded drift keeps the light moving over the metal when nothing scrolls
    const az = (P.az + (this.still ? 0 : 2.2 * Math.sin(this.time * 0.21))) * rad
    const el = (P.el + (this.still ? 0 : 0.9 * Math.sin(this.time * 0.17 + 1))) * rad
    const cam = this.camera
    cam.position.set(P.tx + P.dist * Math.sin(az) * Math.cos(el), P.ty + P.dist * Math.sin(el), P.tz + P.dist * Math.cos(az) * Math.cos(el))
    cam.fov = P.fov; cam.near = Math.max(0.1, P.dist * 0.1); cam.far = P.dist * 5
    cam.lookAt(P.tx, P.ty, P.tz)
    // setViewOffset shifts the image so that the chip sits beside the text; it also sets the aspect ratio
    const fw = 1000 * this.aspect
    cam.setViewOffset(fw, 1000, -P.sx * fw, -P.sy * 1000, fw, 1000)

    const g = GROUPS.findIndex(x => x[0] === this.focus)
    if (g >= 0 && g !== this.focusGroup) { this.focusAmount *= 0.4; this.focusGroup = g }
    this.focusAmount += ((g >= 0 ? P.focus : 0) - this.focusAmount) * (this.still ? 1 : 1 - Math.exp(-dt * 6))

    const top = this.sheets.length - 1
    this.sheets.forEach((q, i) => {
      // the upper layers leave first
      const u = Math.max(0, Math.min(1, P.explode * 1.7 - (1 - i / top) * 0.7)), e = u * u * (3 - 2 * u)
      const y = 0.003 + i * 0.0012 + i * 0.56 * e
      q.mesh.position.y = y
      q.mat.uniforms.lift.value = e
      q.mat.uniforms.opacity.value = q.base * P.opacity * (0.42 + 0.58 * e) * (1 - 0.6 * this.focusAmount)
      q.frame.opacity = 0.55 * e * P.opacity
      this.layerAnchors[i].set(q.mesh.position.x + 2.8, y, q.mesh.position.z - 2.65)
    })
    this.dieMat.uniforms.opacity.value = P.opacity; this.dieMat.uniforms.focus.value = this.focusAmount
    this.floorMat.uniforms.opacity.value = P.opacity
    for (const [m, o] of this.solids) m.opacity = o * P.opacity
    const B = this.bitMat.uniforms
    B.opacity.value = P.opacity * (1 - 0.75 * P.explode); B.activity.value = P.activity; B.focus.value = this.focusAmount; B.focusGroup.value = this.focusGroup
    this.clockMat.uniforms.opacity.value = P.opacity * (1 - 0.7 * this.focusAmount)
    this.clockMat.uniforms.activity.value = P.activity
    // one wave down the clock tree per 2^n simulated cycles, n chosen so that a wave lasts at least 0.8 s
    const every = 2 ** Math.max(0, Math.ceil(Math.log2(s.rate * 0.8)))
    this.clockMat.uniforms.phase.value = ((s.t / every) % 1) * 1.3
    const moving = P.activity * P.opacity
    for (const a of Object.values(this.arcs)) a.mat.uniforms.opacity.value = moving * (1 - P.explode) * (1 - this.focusAmount)
    for (const c of this.curtains) c.lineMat.opacity = c.mat.uniforms.opacity.value = moving * (1 - 0.8 * this.focusAmount)

    this.bloom.strength = 0.5 + 0.2 * this.swell
    this.renderer.toneMappingExposure = 1 + 0.07 * this.swell
    this.sync(s, dt)
    this.composer.render()
    const now = performance.now()
    if (this.lastDraw) this.adapt((now - this.lastDraw) / 1000)
    this.lastDraw = now
  }

  /**
   * Frame intervals alone cannot tell a slow GPU from a capped frame rate (a browser's energy saver
   * holds every page at 30).  So a lower resolution is tried, and kept only if frames get faster.
   */
  private adapt(dt: number) {
    if (dt > 5) return // the tab was in the background
    // no usable GPU: a few very long frames in a row are enough to know; the first ones compile shaders
    this.slow = ++this.drawn > 3 && dt > 0.2 ? this.slow + 1 : 0
    if (this.slow >= 3 && !this.light) { this.lighten(); return }
    if (this.light) return
    this.samples.push(dt)
    this.sampled += dt
    if (this.samples.length < 20 || this.sampled < 1.5) return
    const q = this.samples.sort((a, b) => a - b), mid = q[q.length >> 1]
    this.samples = []; this.sampled = 0
    if (this.warmup > 0) { this.warmup--; return } // shader compilation and texture uploads
    if (this.before) {
      const helped = this.quality < 1 ? mid < this.before * 0.85 : mid < 1 / 48
      if (!helped) { this.trials = 0; this.setQuality(this.quality < 1 ? 1 : 0.6) }
      this.before = 0
    } else if (this.trials > 0) {
      if (this.quality === 1 && mid > 1 / 42) { this.before = mid; this.trials--; this.setQuality(0.6) }
      else if (this.quality < 1 && mid < 1 / 57) { this.before = mid; this.trials--; this.setQuality(1) }
    }
  }
  /** For software renderers: no bloom, no multisampling, plain texture filtering, half the resolution. */
  private lighten() {
    this.light = true
    this.bloom.enabled = false
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = 0; t.dispose() }
    // set the filter on the uploaded textures: an update through three.js would upload every mask again
    const gl = this.renderer.getContext(), ext = gl.getExtension('EXT_texture_filter_anisotropic')
    for (const t of this.textures) {
      t.anisotropy = 1
      const id = (this.renderer.properties.get(t) as {__webglTexture?: WebGLTexture}).__webglTexture
      if (!id || !ext) continue
      this.renderer.state.bindTexture(gl.TEXTURE_2D, id)
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 1)
    }
    this.setQuality(0.5)
  }
  private setQuality(q: number) {
    this.quality = q; this.warmup = 1
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight)
  }

  project(v: THREE.Vector3, w: number, h: number) {
    const p = v.clone().project(this.camera)
    return {x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h}
  }

  dispose() {
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose?.()
      const mat = m.material as THREE.ShaderMaterial | undefined
      if (mat?.uniforms) for (const u of Object.values(mat.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose()
      mat?.dispose?.()
    })
    this.composer.dispose()
    this.renderer.dispose()
  }
}

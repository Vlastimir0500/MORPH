import * as THREE from 'three'
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js'
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js'
import type {Sim} from '../sim/clock'
import {layers} from '../data'

/*
 * Everything placed in this scene is read from the signed-off layout of
 * commit 1290ce4 (signoff run 44727701671):
 *   - die and layer sheets: GDS masks (KLayout), recoloured per layer;
 *   - cell points and clock tree: final DEF placement and CTS edges;
 *   - register bits: the flip-flop driving each architectural register bit.
 * Invented: colours, the vertical separation of the layers, the arcs that
 * show data moving between registers, and the pin ribbon.  The page says so.
 */

type V2 = [number, number]
export interface Physical {
  die: number[]; pins: (string | number)[][]; kinds: string[]; cells: number[][]; clockEdges: number[][]
  blocks: Record<string, {count: number; centroid: number[]}>
}
export interface Registers {registers: Record<string, number[][]>}

const DIE_W = 1724.16, DIE_H = 710.64
const S = 0.01
export const world = (x: number, y: number, h = 0) =>
  new THREE.Vector3((x - DIE_W / 2) * S, h, -(y - DIE_H / 2) * S)

import {LAYER_COLORS, LAYER_ORDER} from './layers'
export {LAYER_COLORS, LAYER_NAMES, LAYER_ORDER} from './layers'
const LOGIC_BOX = layers.views.logic.boxUm as number[]

export const REGISTER_GROUPS = [
  // key, label, colour
  ['prog_mem', 'Program memory · 64 × 16 flip-flops', '#3ee6ff'],
  ['ir', 'Instruction register', '#ffffff'],
  ['pc', 'Program counter', '#ffffff'],
  ['state', 'FSM state', '#c9b6ff'],
  ['wait_count', 'Wait counter · timing engine', '#8b5cf6'],
  ['loop_remaining', 'Loop counter', '#8b5cf6'],
  ['shift_reg', 'Shift register', '#f4f7fb'],
  ['sample_reg', 'Sample register', '#f4f7fb'],
  ['pin_out', 'Output data · uio_out', '#3ee6ff'],
  ['pin_oe', 'Output enable', '#9fb0c4'],
  ['pin_sync_1', 'Input synchronizer', '#9fb0c4'],
  ['pin_sync_2', 'Input synchronizer', '#9fb0c4'],
  ['pin_prev', 'Edge detector history', '#9fb0c4'],
  ['trace_events', 'Capture buffer · 8 × 32 bit', '#7f47d9'],
] as const

import type {Pose} from './choreography'
export type {Pose}

const vert = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`

const layerFrag = /* glsl */`
uniform sampler2D map; uniform int channel; uniform vec3 color; uniform float opacity; uniform float lift;
varying vec2 vUv;
void main(){
  vec3 t = texture2D(map, vUv).rgb;
  float m = channel==0 ? t.r : channel==1 ? t.g : t.b;
  if (m < 0.5) discard;
  gl_FragColor = vec4(color * (0.55 + 0.6*lift), opacity * (0.5 + 0.5*lift));
}`

const dieFrag = /* glsl */`
uniform sampler2D p0; uniform sampler2D p1; uniform sampler2D p2; uniform sampler2D p3; uniform float opacity;
varying vec2 vUv;
void main(){
  vec3 a=texture2D(p0,vUv).rgb, b=texture2D(p1,vUv).rgb, c=texture2D(p2,vUv).rgb, d=texture2D(p3,vUv).rgb;
  // linear values: the output pass converts to sRGB, which roughly doubles their brightness
  vec3 col = vec3(0.003,0.004,0.006);
  col = mix(col, vec3(0.010,0.030,0.036), a.g*0.8);
  col = mix(col, vec3(0.045,0.018,0.10), a.b*0.6);
  col = mix(col, vec3(0.008,0.050,0.070), b.g*0.55);
  col = mix(col, vec3(0.014,0.120,0.160), c.r*0.5);
  col = mix(col, vec3(0.060,0.030,0.170), c.b*0.5);
  col = mix(col, vec3(0.130,0.140,0.170), d.g*0.7);
  gl_FragColor = vec4(col, opacity);
}`

const pointVert = /* glsl */`
attribute vec3 color; attribute float glow; attribute float size;
uniform float scale; uniform float activity;
varying vec3 vColor; varying float vGlow;
void main(){
  vColor = color; vGlow = glow * activity;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = min(size * scale * (1.0 + 0.8*vGlow) / -mv.z, 18.0);
  gl_Position = projectionMatrix * mv;
}`
const pointFrag = /* glsl */`
uniform float opacity; uniform float base;
varying vec3 vColor; varying float vGlow;
void main(){
  vec2 q = gl_PointCoord - 0.5; float r = length(q);
  if (r > 0.5) discard;
  float core = smoothstep(0.5, 0.0, r);
  float a = (base + vGlow) * core * opacity;
  gl_FragColor = vec4(vColor * (0.35 + 0.9*vGlow), a);
}`

const clockVert = /* glsl */`
attribute float depth; varying float vDepth;
void main(){ vDepth = depth; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const clockFrag = /* glsl */`
uniform float phase; uniform float opacity; uniform float activity; varying float vDepth;
void main(){
  float d = abs(vDepth - phase);
  float pulse = exp(-d*d*90.0) * activity;
  gl_FragColor = vec4(mix(vec3(0.25,0.3,0.42), vec3(0.75,0.95,1.0), pulse), (0.10 + 0.9*pulse) * opacity);
}`

class Arc {
  curve: THREE.QuadraticBezierCurve3
  constructor(a: THREE.Vector3, b: THREE.Vector3, h: number) {
    const mid = a.clone().lerp(b, 0.5); mid.y += h
    this.curve = new THREE.QuadraticBezierCurve3(a, mid, b)
  }
}

interface Pulse {arc: Arc; born: number; life: number; color: THREE.Color}

export class ChipScene {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200)
  composer: EffectComposer
  bloom: UnrealBloomPass
  root = new THREE.Group()
  stack = new THREE.Group()
  private layerMeshes: THREE.Mesh[] = []
  private dieMat!: THREE.ShaderMaterial
  private pointsMat!: THREE.ShaderMaterial
  private cellMat!: THREE.ShaderMaterial
  private clockMat!: THREE.ShaderMaterial
  private regGeo!: THREE.BufferGeometry
  private regIndex: Record<string, number[]> = {}
  private regPos: Record<string, THREE.Vector3[]> = {}
  private glow!: Float32Array
  private arcs: Record<string, Arc> = {}
  private pulses: Pulse[] = []
  private pulseMesh: THREE.InstancedMesh
  private ribbon: THREE.Line
  private ribbonPts: Float32Array
  private pads: THREE.Mesh[] = []
  private lastIndex = -1
  private lastProgram = ''
  private memImage = new Uint16Array(64)
  private time = 0
  private quality = 1
  private frameTimes: number[] = []
  anchors: Record<string, THREE.Vector3> = {}
  layerAnchors: THREE.Vector3[] = []
  pose: Pose
  capture: number[] | null = null
  visible = true

  constructor(private canvas: HTMLCanvasElement, private phys: Physical, regs: Registers, private base: string) {
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true, powerPreference: 'high-performance'})
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.95
    this.scene.fog = new THREE.FogExp2(0x05070b, 0.018)
    this.scene.add(this.root)
    this.root.add(this.stack)
    this.pose = {cam: {x: 0, y: 9, z: 14}, target: {x: 0, y: 0, z: 0}, fov: 32, explode: 0, spin: 1,
      yaw: 0, opacity: 1, labels: 0, layerLabels: 0, activity: 1, screenX: 0}

    const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x05060a, 0.9); this.scene.add(hemi)
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-6, 12, 8); this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.2); rim.position.set(9, 3, -10); this.scene.add(rim)

    this.buildSubstrate()
    this.buildDie()
    this.buildStack()
    this.buildCells()
    this.buildClock()
    this.buildRegisters(regs)
    this.buildPads()

    const pulseGeo = new THREE.SphereGeometry(0.045, 12, 8)
    this.pulseMesh = new THREE.InstancedMesh(pulseGeo, new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}), 48)
    this.pulseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.pulseMesh.count = 0
    this.root.add(this.pulseMesh)

    this.ribbonPts = new Float32Array(3 * 240)
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.ribbonPts, 3))
    this.ribbon = new THREE.Line(rg, new THREE.LineBasicMaterial({color: 0x3ee6ff, transparent: true, toneMapped: false}))
    this.root.add(this.ribbon)

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.35, 0.7)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
  }

  // ------------------------------------------------------------------ build
  private tex(file: string) {
    const t = new THREE.TextureLoader().load(this.base + file)
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = 8
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    return t
  }

  private buildSubstrate() {
    const geo = new THREE.BoxGeometry(DIE_W * S, 0.32, DIE_H * S)
    const mat = new THREE.MeshStandardMaterial({color: 0x0c1016, metalness: 0.75, roughness: 0.38, transparent: true})
    const slab = new THREE.Mesh(geo, mat); slab.position.y = -0.165
    this.root.add(slab)
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({color: 0x8a96a6, transparent: true, opacity: 0.45}))
    edges.position.copy(slab.position)
    this.root.add(edges)
  }

  private buildDie() {
    const files = layers.views.die.files.map(f => this.tex(f.file))
    this.dieMat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: dieFrag, transparent: true,
      uniforms: {p0: {value: files[0]}, p1: {value: files[1]}, p2: {value: files[2]}, p3: {value: files[3]}, opacity: {value: 1}},
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(DIE_W * S, DIE_H * S), this.dieMat)
    plane.rotation.x = -Math.PI / 2; plane.position.y = 0.002
    this.root.add(plane)
  }

  private buildStack() {
    const [x0, y0, x1, y1] = LOGIC_BOX
    const files = layers.views.logic.files.map(f => this.tex(f.file))
    const packs = layers.packs as (string | null)[][]
    const c = world((x0 + x1) / 2, (y0 + y1) / 2)
    LAYER_ORDER.forEach((name, i) => {
      const p = packs.findIndex(pk => pk.includes(name))
      const ch = packs[p].indexOf(name)
      const mat = new THREE.ShaderMaterial({
        vertexShader: vert, fragmentShader: layerFrag, transparent: true, depthWrite: false,
        blending: THREE.NormalBlending, side: THREE.DoubleSide,
        uniforms: {map: {value: files[p]}, channel: {value: ch}, color: {value: new THREE.Color(LAYER_COLORS[name])},
          opacity: {value: 0}, lift: {value: 0}},
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * S, (y1 - y0) * S), mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(c.x, 0.004 + i * 0.002, c.z)
      mesh.renderOrder = 2 + i
      mesh.userData.base = name.startsWith('via') || name === 'cont' ? 0.75 : name === 'nwell' ? 0.25 : 0.42
      this.stack.add(mesh)
      this.layerMeshes.push(mesh)
      // thin frame shown when the stack is exploded
      const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry((x1 - x0) * S, (y1 - y0) * S)),
        new THREE.LineBasicMaterial({color: LAYER_COLORS[name], transparent: true, opacity: 0}))
      frame.rotation.x = -Math.PI / 2
      mesh.userData.frame = frame
      this.stack.add(frame)
      this.layerAnchors.push(new THREE.Vector3())
    })
  }

  private buildCells() {
    const n = this.phys.cells.length
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), glow = new Float32Array(n), size = new Float32Array(n)
    const palette: Record<string, string> = {
      program_memory: '#1f9fc0', capture_buffer: '#6a46c9', sequencer: '#e6edf5', timing_engine: '#8d63ff',
      datapath: '#e6edf5', input_synchronizer: '#9fb0c4', capture_control: '#6a46c9', gpio_output: '#3ee6ff',
      clock_tree: '#9fb0c4', buffer: '#3a4656', mux: '#2b3a4c', logic: '#33465c', tie: '#20262f', antenna: '#20262f',
    }
    this.phys.cells.forEach(([x, y, w, k], i) => {
      const p = world(x + w / 2, y + 1.9, 0.012)
      pos.set([p.x, p.y, p.z], i * 3)
      const c = new THREE.Color(palette[this.phys.kinds[k]] ?? '#33465c')
      col.set([c.r, c.g, c.b], i * 3)
      size[i] = 10
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('glow', new THREE.BufferAttribute(glow, 1))
    g.setAttribute('size', new THREE.BufferAttribute(size, 1))
    this.cellMat = new THREE.ShaderMaterial({vertexShader: pointVert, fragmentShader: pointFrag, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: {scale: {value: 1}, opacity: {value: 0.55}, base: {value: 0.14}, activity: {value: 1}}})
    const pts = new THREE.Points(g, this.cellMat)
    pts.renderOrder = 1
    this.stack.add(pts)
  }

  private buildClock() {
    const edges = this.phys.clockEdges
    const key = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`
    const children = new Map<string, number[]>()
    const ends = new Set<string>()
    edges.forEach(([a, b, c, d], i) => {
      const k = key(a, b); if (!children.has(k)) children.set(k, []); children.get(k)!.push(i); ends.add(key(c, d))
    })
    const depth = new Float32Array(edges.length).fill(-1)
    const roots = [...children.keys()].filter(k => !ends.has(k))
    const queue: [string, number][] = roots.map(r => [r, 0])
    let maxD = 1
    while (queue.length) {
      const [k, d] = queue.shift()!
      for (const i of children.get(k) ?? []) {
        if (depth[i] >= 0) continue
        depth[i] = d; maxD = Math.max(maxD, d + 1)
        queue.push([key(edges[i][2], edges[i][3]), d + 1])
      }
    }
    const pos = new Float32Array(edges.length * 6), dep = new Float32Array(edges.length * 2)
    edges.forEach(([a, b, c, d], i) => {
      const p = world(a, b, 0.03), q = world(c, d, 0.03)
      pos.set([p.x, p.y, p.z, q.x, q.y, q.z], i * 6)
      const dd = Math.max(0, depth[i])
      dep.set([dd / maxD, (dd + 1) / maxD], i * 2)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('depth', new THREE.BufferAttribute(dep, 1))
    this.clockMat = new THREE.ShaderMaterial({vertexShader: clockVert, fragmentShader: clockFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {phase: {value: 0}, opacity: {value: 1}, activity: {value: 1}}})
    const lines = new THREE.LineSegments(g, this.clockMat)
    lines.renderOrder = 20
    this.stack.add(lines)
  }

  private buildRegisters(regs: Registers) {
    const all: {p: THREE.Vector3; c: THREE.Color; s: number}[] = []
    for (const [key, , color] of REGISTER_GROUPS) {
      const bits = regs.registers[key]
      if (!bits) continue
      this.regIndex[key] = []
      this.regPos[key] = []
      const centroid = new THREE.Vector3()
      bits.forEach(([x, y]) => {
        const p = world(x, y, 0.05)
        this.regIndex[key].push(all.length)
        this.regPos[key].push(p)
        centroid.add(p)
        all.push({p, c: new THREE.Color(color), s: key === 'prog_mem' || key === 'trace_events' ? 12 : 20})
      })
      this.anchors[key] = centroid.multiplyScalar(1 / bits.length)
    }
    const n = all.length
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n)
    this.glow = new Float32Array(n)
    all.forEach((b, i) => { pos.set([b.p.x, b.p.y, b.p.z], i * 3); col.set([b.c.r, b.c.g, b.c.b], i * 3); size[i] = b.s })
    this.regGeo = new THREE.BufferGeometry()
    this.regGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.regGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.regGeo.setAttribute('glow', new THREE.BufferAttribute(this.glow, 1).setUsage(THREE.DynamicDrawUsage))
    this.regGeo.setAttribute('size', new THREE.BufferAttribute(size, 1))
    this.pointsMat = new THREE.ShaderMaterial({vertexShader: pointVert, fragmentShader: pointFrag, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: {scale: {value: 1}, opacity: {value: 1}, base: {value: 0.16}, activity: {value: 1}}})
    const pts = new THREE.Points(this.regGeo, this.pointsMat)
    pts.renderOrder = 30
    this.stack.add(pts)

    const pad = this.padPos(0)
    const A = this.anchors
    const h = 0.9
    this.arcs = {
      fetch: new Arc(A.prog_mem, A.ir, h),
      wait: new Arc(A.ir, A.wait_count, h * 0.6),
      data: new Arc(A.ir, A.shift_reg, h * 0.6),
      drive: new Arc(A.ir, A.pin_out, h * 0.8),
      pad: new Arc(A.pin_out, pad, h * 0.5),
      sense: new Arc(this.padPos(0, 'uio_in'), A.pin_sync_1, h * 0.5),
      edge: new Arc(A.pin_prev, A.ir, h * 0.6),
    }
  }

  padPos(pin: number, name = 'uio_out') {
    const p = this.phys.pins.find(q => q[0] === `${name}[${pin}]`)
    return world(Number(p?.[1] ?? 80), DIE_H, 0.06)
  }

  private buildPads() {
    for (let pin = 0; pin < 8; pin++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.09),
        new THREE.MeshBasicMaterial({color: 0x3ee6ff, transparent: true, opacity: 0.25, toneMapped: false}))
      m.position.copy(this.padPos(pin)); m.position.z -= 0.02
      this.root.add(m); this.pads.push(m)
    }
  }

  // ------------------------------------------------------------- per frame
  private aspect = 1
  resize(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75) * this.quality
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(dpr)
    this.composer.setSize(w, h)
    this.bloom.resolution.set(w / 2, h / 2)
    this.aspect = w / h
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const scale = h * dpr * 0.0042
    this.pointsMat.uniforms.scale.value = scale
    this.cellMat.uniforms.scale.value = scale * 0.55
  }

  private spawn(arc: Arc | undefined, sim: Sim, color: string) {
    if (!arc || this.pulses.length > 40) return
    this.pulses.push({arc, born: this.time, life: Math.max(0.42, Math.min(1.2, 2 / Math.max(sim.rate, 0.1))), color: new THREE.Color(color)})
  }

  /** Map the simulated machine state onto the real register flip-flops. */
  private syncSim(sim: Sim) {
    const t = sim.trace, i = sim.index
    const g = this.glow
    const set = (key: string, value: number, width: number, on = 1, off = 0) => {
      const idx = this.regIndex[key]
      if (!idx) return
      for (let b = 0; b < Math.min(width, idx.length); b++) g[idx[b]] = (value >> b) & 1 ? on : off
    }
    if (sim.program.id !== this.lastProgram) {
      this.lastProgram = sim.program.id
      this.memImage.fill(0)
      sim.program.words.forEach((w, k) => { this.memImage[k] = w })
    }
    // stored program image: every bit of all 64 words, at its flip-flop
    const mem = this.regIndex.prog_mem
    for (let a = 0; a < 64; a++) {
      const w = this.memImage[a]
      for (let b = 0; b < 16; b++) g[mem[a * 16 + b]] = (w >> b) & 1 ? 0.22 : 0.0
    }
    const pc = t.pc[i], phase = t.phase[i]
    const fetching = phase === 0 || phase === 1
    for (let b = 0; b < 16; b++) g[mem[pc * 16 + b]] = (this.memImage[pc] >> b) & 1 ? (fetching ? 1.6 : 0.9) : (fetching ? 0.5 : 0.3)
    set('ir', t.ir[i], 16, 1.1, 0.04)
    set('pc', pc, 6, 1.1, 0.04)
    set('state', 1 << phase, 5, 1.0, 0.05)
    set('wait_count', t.wait[i], 8, 1.3, 0.03)
    set('loop_remaining', t.loopRemaining[i], 6, 1.0, 0.03)
    set('shift_reg', t.shift[i], 8, 1.1, 0.04)
    set('sample_reg', t.sample[i], 1, 1.1, 0.04)
    set('pin_out', t.out[i], 8, 1.5, 0.05)
    set('pin_oe', t.oe[i], 8, 0.9, 0.03)
    const inp = t.input[i], in1 = t.input[Math.max(0, i - 1)], in2 = t.input[Math.max(0, i - 2)]
    set('pin_sync_1', inp, 8, 0.9, 0.03)
    set('pin_sync_2', in1, 8, 0.9, 0.03)
    set('pin_prev', in2, 8, 0.9, 0.03)
    const cap = this.regIndex.trace_events
    if (cap) for (let k = 0; k < cap.length; k++) {
      const word = this.capture?.[k >> 5]
      g[cap[k]] = word === undefined ? 0 : (word >>> (k & 31)) & 1 ? 1.2 : 0.08
    }
    ;(this.regGeo.getAttribute('glow') as THREE.BufferAttribute).needsUpdate = true

    // pulses for events that happened since the last frame (at most a few per frame)
    if (this.lastIndex >= 0 && i > this.lastIndex && i - this.lastIndex < 64) {
      for (let k = this.lastIndex + 1; k <= i; k++) {
        if (t.phase[k] === 1) {
          this.spawn(this.arcs.fetch, sim, '#3ee6ff')
          const op = t.ir[k] >> 12
          if (op === 3) this.spawn(this.arcs.wait, sim, '#8d63ff')
          if (op === 5 || op === 10 || op === 2) this.spawn(this.arcs.data, sim, '#ffffff')
          if (op === 4) this.spawn(this.arcs.edge, sim, '#9fb0c4')
          if (op === 1 || op === 7 || op === 11 || op === 12) this.spawn(this.arcs.drive, sim, '#3ee6ff')
        }
        if (t.out[k] !== t.out[k - 1] || t.oe[k] !== t.oe[k - 1]) this.spawn(this.arcs.pad, sim, '#ffffff')
        if (t.input[k] !== t.input[k - 1]) this.spawn(this.arcs.sense, sim, '#c9b6ff')
      }
    }
    this.lastIndex = i

    // pin pads and the ribbon: the last 240 cycles of uio[0] leaving the pad
    for (let p = 0; p < 8; p++) {
      const on = (t.oe[i] >> p) & 1, v = (t.out[i] >> p) & 1
      ;(this.pads[p].material as THREE.MeshBasicMaterial).opacity = on ? (v ? 1 : 0.45) : 0.12
    }
    const pin = sim.program.pins[0] ?? 0
    const start = this.padPos(pin)
    const span = 240
    const oneWire = Boolean(sim.program.slaveLow)
    for (let k = 0; k < span; k++) {
      const j = Math.max(0, i - k)
      const lvl = oneWire ? t.input[j] & 1 : ((t.oe[j] >> pin) & 1 ? (t.out[j] >> pin) & 1 : 0.5)
      this.ribbonPts.set([start.x, 0.08 + lvl * 0.34, start.z - 0.12 - k * 0.012], k * 3)
    }
    this.ribbon.geometry.attributes.position.needsUpdate = true
  }

  frame(sim: Sim, dt: number) {
    if (!this.visible) return
    this.time += dt
    const P = this.pose
    // camera
    this.camera.position.set(P.cam.x, P.cam.y, P.cam.z)
    this.camera.fov = P.fov
    this.camera.lookAt(P.target.x, P.target.y, P.target.z)
    // screen-space offset: keep the chip beside the text column.  setViewOffset
    // sets aspect = fullWidth / fullHeight, so the full size must carry the canvas aspect.
    const fw = 1000 * this.aspect
    this.camera.setViewOffset(fw, 1000, -P.screenX * fw, 0, fw, 1000)
    // a slow, bounded drift rather than a full turn: the die is 2.4 : 1 and a full turn swings it out of frame
    this.root.rotation.y = P.yaw + P.spin * 0.14 * Math.sin(this.time * 0.16)

    // explode the layer stack
    const gap = 0.62 * P.explode
    this.layerMeshes.forEach((m, i) => {
      const y = 0.004 + i * 0.002 + i * gap
      m.position.y = y
      const frame = m.userData.frame as THREE.LineSegments
      frame.position.set(m.position.x, y, m.position.z)
      ;(frame.material as THREE.LineBasicMaterial).opacity = 0.5 * P.explode * P.opacity
      const mat = m.material as THREE.ShaderMaterial
      mat.uniforms.lift.value = P.explode
      this.layerAnchors[i].set(m.position.x + 2.95, y, m.position.z + 2.7)
    })
    this.dieMat.uniforms.opacity.value = P.opacity
    for (const m of this.layerMeshes) (m.material as THREE.ShaderMaterial).uniforms.opacity.value = m.userData.base * P.opacity
    this.pointsMat.uniforms.opacity.value = P.opacity
    this.pointsMat.uniforms.activity.value = P.activity
    this.cellMat.uniforms.opacity.value = 0.5 * P.opacity
    this.clockMat.uniforms.opacity.value = P.opacity * (0.6 + 0.4 * P.activity)
    this.clockMat.uniforms.activity.value = P.activity
    // one clock-tree wave per simulated cycle, slowed for legibility at high rates
    const cyc = sim.t
    this.clockMat.uniforms.phase.value = sim.rate > 6 ? (this.time * 0.8) % 1.25 : (cyc % 1) * 1.25

    this.syncSim(sim)

    // pulses
    const m4 = new THREE.Matrix4()
    let n = 0
    this.pulses = this.pulses.filter(p => this.time - p.born < p.life)
    for (const p of this.pulses) {
      const u = (this.time - p.born) / p.life
      const pos = p.arc.curve.getPoint(u)
      const s = 1 - Math.abs(u - 0.5) * 0.8
      m4.makeScale(s, s, s).setPosition(pos)
      this.pulseMesh.setMatrixAt(n, m4)
      this.pulseMesh.setColorAt(n, p.color)
      n++
    }
    this.pulseMesh.count = n
    this.pulseMesh.instanceMatrix.needsUpdate = true
    if (this.pulseMesh.instanceColor) this.pulseMesh.instanceColor.needsUpdate = true
    ;(this.ribbon.material as THREE.LineBasicMaterial).opacity = P.activity * P.opacity

    const t0 = performance.now()
    this.composer.render()
    this.adapt(performance.now() - t0, dt)
  }

  /** Lower the resolution when frames are slow; raise it again when there is headroom. */
  private adapt(_cpu: number, dt: number) {
    this.frameTimes.push(dt)
    if (this.frameTimes.length < 90) return
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length
    this.frameTimes = []
    const prev = this.quality
    if (avg > 1 / 40 && this.quality > 0.55) this.quality -= 0.15
    else if (avg < 1 / 58 && this.quality < 1) this.quality = Math.min(1, this.quality + 0.1)
    if (prev !== this.quality) {
      const c = this.canvas
      this.resize(c.clientWidth, c.clientHeight)
      this.bloom.enabled = this.quality > 0.6
    }
  }

  project(v: THREE.Vector3, w: number, h: number) {
    const p = v.clone().applyMatrix4(this.root.matrixWorld).project(this.camera)
    return {x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, behind: p.z > 1}
  }

  dispose() {
    this.renderer.dispose()
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose?.()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.()
    })
  }
}

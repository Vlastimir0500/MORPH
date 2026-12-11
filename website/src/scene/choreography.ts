export interface V3 {x: number; y: number; z: number}
export interface Pose {
  cam: V3; target: V3; fov: number
  explode: number; spin: number; yaw: number; opacity: number; labels: number; layerLabels: number
  activity: number; screenX: number
}

export const CHAPTERS = [
  ['hero', 'MORPH'],
  ['inside', 'Inside the chip'],
  ['execution', 'Temporal execution'],
  ['mathematics', 'Mathematics'],
  ['analyzer', 'Temporal analyzer'],
  ['adaptability', 'Post-freeze protocols'],
  ['replay', 'Capture and replay'],
  ['verification', 'Verification'],
  ['physical', 'Physical layout'],
  ['benchmarks', 'Benchmarks'],
  ['research', 'Research case'],
] as const
export type ChapterId = (typeof CHAPTERS)[number][0]

const v = (x: number, y: number, z: number): V3 => ({x, y, z})
const add = (a: V3, b: V3): V3 => v(a.x + b.x, a.y + b.y, a.z + b.z)
const mix = (a: V3, b: V3, t: number): V3 => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
const LOGIC = v(-5.82, 0, -0.9)

type P = Pose
const base = {fov: 34, explode: 0, spin: 0, yaw: 0, opacity: 1, labels: 0, layerLabels: 0, activity: 1, screenX: 0}

export const POSES: Record<ChapterId, P> = {
  hero: {...base, cam: v(8, 21, 29), target: v(-0.4, -2.4, 0.8), fov: 27, spin: 1, yaw: -0.5, screenX: 0.2},
  inside: {...base, cam: v(5.5, 11, 18), target: add(LOGIC, v(0.12, 2.4, 0)), fov: 32, explode: 1, yaw: 0.22, layerLabels: 1, screenX: 0.14, activity: 0.6},
  execution: {...base, cam: v(-4.6, 9.0, 3.4), target: v(-6.8, 0, -2.0), fov: 38, labels: 1, screenX: 0.16},
  mathematics: {...base, cam: v(-1.5, 11, 9), target: LOGIC, fov: 40, opacity: 0.16, activity: 0.5, screenX: 0},
  analyzer: {...base, cam: v(2, 12, 10), target: v(-2, 0, 0), fov: 40, opacity: 0.1, activity: 0.4, screenX: 0},
  adaptability: {...base, cam: v(-2.6, 6.2, 5.4), target: add(LOGIC, v(0.4, 0, -0.2)), fov: 40, labels: 1, screenX: 0.26},
  replay: {...base, cam: v(-1.4, 5.6, 5.6), target: add(LOGIC, v(1.0, 0, 0.6)), fov: 40, labels: 1, screenX: 0.27, opacity: 0.9},
  verification: {...base, cam: v(0, 14, 12), target: v(0, 0, 0), fov: 40, opacity: 0},
  physical: {...base, cam: v(0, 14, 12), target: v(0, 0, 0), fov: 40, opacity: 0},
  benchmarks: {...base, cam: v(0, 14, 12), target: v(0, 0, 0), fov: 40, opacity: 0},
  research: {...base, cam: v(0, 14, 12), target: v(0, 0, 0), fov: 40, opacity: 0},
}

/** Mobile: chip centred behind the text, a little further away. */
export function adaptForViewport(p: P, narrow: boolean): P {
  if (!narrow) return p
  return {...p, cam: mix(p.target, p.cam, 1.35), screenX: 0, fov: p.fov + 6}
}

const ease = (x: number) => x * x * (3 - 2 * x)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function blend(a: P, b: P, t: number): P {
  return {
    cam: mix(a.cam, b.cam, t), target: mix(a.target, b.target, t), fov: lerp(a.fov, b.fov, t),
    explode: lerp(a.explode, b.explode, t), spin: lerp(a.spin, b.spin, t), yaw: lerp(a.yaw, b.yaw, t),
    opacity: lerp(a.opacity, b.opacity, t), labels: lerp(a.labels, b.labels, t), layerLabels: lerp(a.layerLabels, b.layerLabels, t),
    activity: lerp(a.activity, b.activity, t), screenX: lerp(a.screenX, b.screenX, t),
  }
}

/** Current chapter and progress inside it, from the viewport centre. */
export function scrollPosition(): {index: number; f: number} {
  const mid = window.innerHeight * 0.5
  let index = 0, f = 0
  CHAPTERS.forEach(([id], i) => {
    const el = document.getElementById(id)
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.top <= mid) { index = i; f = Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height))) }
  })
  return {index, f}
}

/** Pose for a scroll position: hold the chapter pose, move to the next in the last 40 %. */
export function poseAt(index: number, f: number, narrow: boolean): P {
  const a = adaptForViewport(POSES[CHAPTERS[index][0]], narrow)
  const next = CHAPTERS[Math.min(CHAPTERS.length - 1, index + 1)][0]
  const b = adaptForViewport(POSES[next], narrow)
  return blend(a, b, ease(Math.min(1, Math.max(0, (f - 0.6) / 0.4))))
}

/** Exponential approach, frame-rate independent. */
export function approach(cur: Pose, target: P, dt: number, rate = 4.5) {
  const k = 1 - Math.exp(-dt * rate)
  const r = blend(cur, target, k)
  Object.assign(cur, r)
}

/** Camera and scene state, every field a number so that all of it can be interpolated. */
export interface Pose {
  tx: number; ty: number; tz: number   // look-at point
  dist: number; az: number; el: number // orbit around it, degrees
  fov: number; sx: number; sy: number  // field of view; shift of the image, fraction of the viewport
  explode: number; opacity: number; labels: number; layers: number; activity: number; focus: number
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

const base: Pose = {tx: 0, ty: 0, tz: 0, dist: 30, az: 0, el: 35, fov: 30, sx: 0, sy: 0,
  explode: 0, opacity: 1, labels: 0, layers: 0, activity: 1, focus: 0}
const LOGIC = {tx: -5.82, tz: -0.9}
const CONTROL = {tx: -7.2, tz: -2.6} // sequencer, timing engine, datapath and GPIO registers sit here
const P = (p: Partial<Pose>): Pose => ({...base, ...p})

/** [element id, progress through it, pose]; the camera passes through every key without stopping. */
const KEYS: [string, number, Pose][] = [
  ['hero', 0.35, P({tx: 0.2, tz: 0.3, dist: 45, az: -30, el: 33, fov: 27, sx: 0.235})],
  ['hero', 0.95, P({tx: -2.2, tz: 0, dist: 34, az: -14, el: 28, fov: 28, sx: 0.24})],
  ['inside-layers', 0.2, P({...LOGIC, ty: 1.2, dist: 19, az: 14, el: 24, fov: 30, sx: 0.2, explode: 0.35, layers: 0.2, activity: 0.5})],
  ['inside-layers', 0.55, P({...LOGIC, ty: 2.6, dist: 24.5, az: 34, el: 19, fov: 30, sx: 0.17, explode: 1, layers: 1, activity: 0.5})],
  ['inside-layers', 0.9, P({...LOGIC, ty: 2.6, dist: 24, az: 52, el: 23, fov: 30, sx: 0.17, explode: 1, layers: 1, activity: 0.5})],
  ['inside-blocks', 0.14, P({...LOGIC, dist: 15, az: 24, el: 56, fov: 30, sx: 0.21, focus: 1, activity: 0.5})],
  ['inside-blocks', 0.95, P({...LOGIC, dist: 13.5, az: -14, el: 50, fov: 30, sx: 0.21, focus: 1, activity: 0.5})],
  ['execution', 0.12, P({...CONTROL, dist: 8.4, az: -12, el: 48, fov: 34, sx: 0.17, labels: 1})],
  ['execution', 0.9, P({...CONTROL, dist: 7.6, az: 20, el: 40, fov: 34, sx: 0.17, labels: 1})],
  ['mathematics', 0.1, P({...LOGIC, dist: 12, az: 30, el: 46, opacity: 0.12, activity: 0.6})],
  ['analyzer', 0.9, P({...LOGIC, dist: 15, az: 4, el: 40, opacity: 0.12, activity: 0.6})],
  ['adaptability', 0.1, P({tx: -5.6, tz: -1.1, dist: 12.4, az: -24, el: 46, fov: 34, sx: 0.23, labels: 0.2})],
  ['adaptability', 0.9, P({tx: -5.7, tz: -1.3, dist: 11, az: 10, el: 38, fov: 34, sx: 0.23, labels: 0.2})],
  ['replay', 0.12, P({tx: -5.6, tz: -2.4, dist: 8.6, az: 26, el: 46, fov: 34, sx: 0.22, labels: 1})],
  ['replay', 0.9, P({tx: -5.9, tz: -2.2, dist: 8, az: 2, el: 40, fov: 34, sx: 0.22, labels: 1})],
  ['verification', 0.12, P({...LOGIC, dist: 12, az: -10, el: 40, opacity: 0})],
  ['verification', 0.98, P({dist: 46, az: -22, el: 48, fov: 28, opacity: 0})],
  ['physical-flight', 0.28, P({dist: 37, az: -9, el: 72, fov: 28, sy: 0.05})],
  ['physical-flight', 0.62, P({tx: -4.4, tz: -0.8, dist: 18, az: 0, el: 84, fov: 28, activity: 0.8})],
  ['physical-flight', 0.95, P({...CONTROL, dist: 6, az: 5, el: 80, fov: 28, opacity: 0.9, activity: 0.8})],
  ['physical-explorer', 0.2, P({...CONTROL, dist: 4, az: 5, el: 84, fov: 28, opacity: 0})],
  ['research', 0.94, P({dist: 52, az: 34, el: 18, fov: 27, opacity: 0})],
  ['finale', 0.5, P({tz: 0.4, dist: 41, az: 24, el: 27, fov: 27, sy: -0.03})],
  ['finale', 1, P({tz: 0.4, dist: 38, az: 14, el: 30, fov: 27, sy: -0.03})],
]

const FIELDS = Object.keys(base) as (keyof Pose)[]

/** Poses are composed for a 1.6 : 1 window.  Narrower ones need more distance; phones a centred image. */
export function fitPose(p: Pose, aspect: number, narrow: boolean): Pose {
  const q = {...p, dist: p.dist * Math.max(1, 1.6 / aspect) ** (narrow ? 0.72 : 1)}
  if (narrow) { q.dist = Math.min(q.dist, 92); q.sx = 0; q.sy = p.sx > 0 ? -0.2 : p.sy; q.labels = 0 }
  return q
}

/** Monotone cubic (Fritsch–Carlson) through the keys: continuous velocity and no overshoot. */
export function interpolate(ys: number[], poses: Pose[], y: number): Pose {
  const n = ys.length
  if (y <= ys[0]) return poses[0]
  if (y >= ys[n - 1]) return poses[n - 1]
  let i = 0
  while (ys[i + 1] < y) i++
  const h = ys[i + 1] - ys[i], u = (y - ys[i]) / h
  const out = {} as Pose
  for (const f of FIELDS) {
    const slope = (k: number) => (poses[k + 1][f] - poses[k][f]) / Math.max(1e-6, ys[k + 1] - ys[k])
    const tangent = (k: number) => {
      if (k === 0 || k === n - 1) return 0
      const a = slope(k - 1), b = slope(k)
      return a * b <= 0 ? 0 : 2 * a * b / (a + b) // harmonic mean
    }
    const a = poses[i][f], b = poses[i + 1][f], u2 = u * u, u3 = u2 * u
    out[f] = a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + h * (tangent(i) * (u3 - 2 * u2 + u) + tangent(i + 1) * (u3 - u2))
  }
  return out
}

/** Pose for the current scroll position, measured at the middle of the viewport. */
export function poseNow(): Pose {
  const w = window.innerWidth, h = window.innerHeight, mid = h / 2
  const rects = new Map<string, DOMRect>()
  const ys: number[] = [], poses: Pose[] = []
  for (const [id, f, p] of KEYS) {
    let r = rects.get(id)
    if (!r) { const el = document.getElementById(id); if (!el) continue; r = el.getBoundingClientRect(); rects.set(id, r) }
    const y = r.top + r.height * f
    ys.push(ys.length ? Math.max(ys[ys.length - 1] + 1, y) : y)
    poses.push(fitPose(p, w / h, w < 900))
  }
  if (!ys.length) return fitPose(KEYS[0][2], w / h, w < 900)
  // the last key must be reachable: the page cannot scroll its end to the middle of the viewport
  const bottom = document.documentElement.scrollHeight - window.scrollY - h / 2
  if (ys.length > 1) ys[ys.length - 1] = Math.max(ys[ys.length - 2] + 1, Math.min(ys[ys.length - 1], bottom))
  return interpolate(ys, poses, mid)
}

/** Move a fraction k of the way to the target. */
export function approach(cur: Pose, target: Pose, k: number) {
  for (const f of FIELDS) cur[f] += (target[f] - cur[f]) * k
}
export const initialPose = (): Pose => ({...KEYS[0][2]})

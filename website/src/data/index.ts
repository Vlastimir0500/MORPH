import programsJson from './programs.json'
import benchJson from './bench.json'
import metaJson from './meta.json'
import formalJson from './formal.json'
import replayJson from './replay.json'
import layersJson from './layers.json'
import qualificationJson from './qualification.json'

export interface Check {
  constraint: string; gap: string; gap_range: number[]; window: number[]
  target: number | null; occurrences: number; passed: boolean
}
export interface Constraint {
  id: string; from: string; to: string | string[]; min_ns: number; max_ns: number; target_ns?: number
}
export interface Certificate {
  path: string; status: string; solver: string; assignment: Record<string, number>
  domains: Record<string, number[]>; parameters: string[]; paths: number
  programSha256: string; templateSha256: string; maxError: number; totalError: number
  source: string; constraints: Constraint[]; checks: Check[]
}
export interface Program {
  id: string; label: string; short: string; kind: string
  source: string; sourcePath: string; words: number[]; wordsSha256: string
  inputs: number[][]; cycles: number; haltedAt: number | null
  reference: {fingerprint: string; events: number[][]; final: number[]}
  hwComparedCycles: number | null; pins: number[]
  /** inputs worth a lane of their own in the timeline */
  inputPins?: number[]
  template?: string; templatePath?: string; certificate?: Certificate
  slots?: Record<string, number[]>
  /** gaps measured by the certificate checker, as [constraint, step m, step n] */
  measure?: {constraints: {id: string; low: number; high: number; target: number | null}[]; gaps: number[][]}
  decoded?: {bytes: number[]; violations: unknown[]; meaning: string}
  slaveLow?: number[][]; slave?: {received: number[]; violations: unknown[]; presencePulses: number; rom: number[]}
}

export const meta = metaJson
export const programs = [...(programsJson.programs as Program[]), replayJson.program as Program]
export const postfreeze = programs.filter(p => p.kind === 'postfreeze')
export const bench = benchJson
export const formal = formalJson
export const replay = replayJson
export const layers = layersJson
/** the CI build whose layout is shown, and the latest fully qualified one */
export const qualification = qualificationJson
export const REPO = 'https://github.com/Vlastimir0500/MORPH'
export const blob = (path: string) => `${REPO}/blob/${meta.commit}/${path}`
export const tree = (path: string) => `${REPO}/tree/${meta.commit}/${path}`
export const SIGNOFF_RUN = `${REPO}/actions/runs/44727701671`

/** Signoff numbers, from the benchmark CSV rows written from the run's metrics. */
export const signoff = {
  process: 'IHP SG13CMOS5L', tiles: '8 × 4', die: [1724.16, 710.64], clockMHz: 50,
  cells: 9409, flipflops: 1405, stdcellArea: 178938, utilization: 14.81,
  setupWns: [6.595, 8.581, 9.671], holdWns: 0.102, fmax: [74.6, 87.6, 96.8],
  powerMw: 8.028, pjPerInstruction: 321.1, drc: 0, lvs: 0, antenna: 0, diodes: 6,
  wireMm: 346.9, ctsBuffers: 616, gds: 'a85915640317aead01dbcda21f2c18d78eb1dd15183448c4cbfebee5ca0581dd',
  commit: '1290ce43340776ee7572a82d46e6abbf18121240', run: 44727701671, date: '2026-11-20',
}

/** Evaluate a certificate gap expression such as "8 + p:th + p:tm" or "58 + 14*p:presence_wait". */
export function evalGap(expr: string, a: Record<string, number>): number | null {
  let total = 0
  for (const raw of expr.split('+')) {
    const term = raw.trim()
    const m = term.match(/^(?:(\d+)\*)?p:([a-z_0-9]+)$/)
    if (m) { total += (m[1] ? +m[1] : 1) * (a[m[2]] ?? 0); continue }
    if (/^-?\d+$/.test(term)) { total += +term; continue }
    return null
  }
  return total
}

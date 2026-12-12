import {useSyncExternalStore} from 'react'
import type {Score} from './score'

const KEY = 'morph-sound'
const FADE_IN = 1.1, FADE_OUT = 0.35 // time constants in seconds: about 3 s up and 1 s down

interface State {on: boolean; volume: number}
function remembered(): Partial<State> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} }
}

/** Switches the soundtrack on and off.  The score itself is loaded when it first plays. */
class Sound {
  private state: State
  private chapter = 'hero'
  private ctx: AudioContext | null = null
  private level!: GainNode
  private fade!: GainNode
  private score: Score | null = null
  private timer = 0
  private resting = 0
  private listeners = new Set<() => void>()
  readonly available = typeof AudioContext !== 'undefined'
  /** The visitor switched the sound off on an earlier visit. */
  readonly declined: boolean

  constructor() {
    const r = remembered()
    this.declined = r.on === false
    this.state = {on: false, volume: typeof r.volume === 'number' && r.volume >= 0 && r.volume <= 1 ? r.volume : 0.2}
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  get = () => this.state
  private set(s: Partial<State>) {
    this.state = {...this.state, ...s}
    for (const f of this.listeners) f()
  }
  private remember() {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)) } catch { /* storage is blocked: the choice lasts for this visit */ }
  }

  /** Call from a click or key press: browsers refuse to start sound otherwise. */
  async start() {
    if (!this.available || this.state.on) return
    this.set({on: true})
    clearTimeout(this.resting)
    try {
      if (!this.ctx) {
        const c = this.ctx = new AudioContext({latencyHint: 'playback', sampleRate: 24_000}) // the score has nothing above 8 kHz
        this.level = c.createGain(); this.level.gain.value = this.state.volume
        this.fade = c.createGain(); this.fade.gain.value = 0
        this.fade.connect(this.level).connect(c.destination)
      }
      const running = this.ctx.resume() // within the click, before anything is awaited
      const {Score} = await import('./score')
      this.score ??= new Score(this.ctx, this.fade, this.chapter)
      await running
    } catch { this.set({on: false}); return }
    if (!this.state.on || !this.score) return
    this.ramp(1, FADE_IN)
    clearInterval(this.timer)
    const fill = () => this.score!.fill(this.ctx!.currentTime + 2)
    fill()
    this.timer = window.setInterval(fill, 400)
  }

  stop() {
    if (!this.state.on) return
    this.set({on: false})
    if (!this.ctx) return
    this.ramp(0, FADE_OUT)
    // silent by then: let the audio thread sleep
    this.resting = window.setTimeout(() => { clearInterval(this.timer); void this.ctx!.suspend() }, FADE_OUT * 6000)
  }

  private ramp(to: number, seconds: number) {
    const g = this.fade.gain, now = this.ctx!.currentTime
    g.cancelScheduledValues(now)
    g.setTargetAtTime(to, now, seconds)
  }

  toggle() {
    if (this.state.on) this.stop(); else void this.start()
    this.remember()
  }
  setVolume(v: number) {
    this.set({volume: v}); this.remember()
    if (this.ctx) this.level.gain.setTargetAtTime(v, this.ctx.currentTime, 0.06)
  }
  arrive(chapter: string) { this.chapter = chapter; this.score?.arrive(chapter) }
  swell() { return this.state.on && this.score ? this.score.swell() : 0 }
}

export const sound = new Sound()
export const useSound = () => useSyncExternalStore(sound.subscribe, sound.get, sound.get)

import {useEffect} from 'react'
import {sound, useSound} from '../audio/sound'

/** Soundtrack switch and volume.  The music starts with the visitor's first click, unless they switched it off before. */
export function SoundControl() {
  const s = useSound()
  useEffect(() => {
    if (!sound.available || sound.declined) return
    const done = () => { window.removeEventListener('click', first); window.removeEventListener('keydown', first) }
    const first = (e: Event) => {
      if (!e.isTrusted || (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ')) return
      done()
      // a first click on the switch has already been handled by it
      if (!(e.target as Element).closest?.('.sound')) void sound.start()
    }
    window.addEventListener('click', first); window.addEventListener('keydown', first)
    return done
  }, [])
  if (!sound.available) return null
  const percent = Math.round(s.volume * 100)
  return <div className={'sound' + (s.on ? ' on' : '')} role="group" aria-label="Soundtrack">
    <button type="button" aria-pressed={s.on} aria-label="Sound" title={s.on ? 'Turn the soundtrack off' : 'Turn the soundtrack on'} onClick={() => sound.toggle()}>
      <span className="sound-bars" aria-hidden><i/><i/><i/><i/></span>
    </button>
    <input type="range" min={0} max={100} step={1} value={percent} aria-label="Volume" aria-valuetext={percent + '%'} title={`Volume ${percent}%`}
      disabled={!s.on} onChange={e => sound.setVolume(+e.target.value / 100)}/>
  </div>
}

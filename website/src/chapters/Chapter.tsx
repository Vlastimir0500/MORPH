import type {ReactNode} from 'react'

export function Chapter({id, n, title, lede, children, tall = false, wide = false}:
  {id: string; n: number; title: string; lede?: ReactNode; children: ReactNode; tall?: boolean; wide?: boolean}) {
  return <section id={id} className={'chapter' + (tall ? ' tall' : '') + (wide ? ' wide' : '')} aria-labelledby={id + '-title'}>
    <header className="chapter-head">
      <p className="chapter-n">{String(n).padStart(2, '0')}</p>
      <h2 id={id + '-title'}>{title}</h2>
      {lede && <p className="lede">{lede}</p>}
    </header>
    <div className="chapter-body">{children}</div>
  </section>
}

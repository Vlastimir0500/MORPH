/**
 * Size and visibility of an element, kept up to date by the browser.  Views that draw on every frame read
 * these: asking the element itself would force a layout each time.
 */
export function watch(el: Element) {
  const r = el.getBoundingClientRect()
  const box = {visible: true, width: Math.round(r.width), height: Math.round(r.height), stop: () => { io.disconnect(); ro.disconnect() }}
  const io = new IntersectionObserver(es => { box.visible = es[es.length - 1].isIntersecting }, {rootMargin: '80px'})
  const ro = new ResizeObserver(([e]) => { box.width = Math.round(e.contentRect.width); box.height = Math.round(e.contentRect.height) })
  io.observe(el); ro.observe(el)
  return box
}

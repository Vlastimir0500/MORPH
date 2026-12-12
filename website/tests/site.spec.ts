import {expect, test as base, type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const CHAPTERS = ['hero', 'inside', 'execution', 'mathematics', 'analyzer', 'adaptability', 'replay', 'verification', 'physical', 'benchmarks', 'research', 'finale']

/** Every test fails on a page error, a console error or warning from the page, or a missing file. */
const test = base.extend<{problems: string[]}>({
  problems: [async ({page}, use) => {
    const problems: string[] = []
    page.on('pageerror', e => problems.push('page error: ' + e.message))
    page.on('console', m => {
      // Chrome itself reports slow read-backs on software renderers; that is not the page's doing
      if (['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels|GroupMarkerNotSet|software WebGL/i.test(m.text())) problems.push(`${m.type()}: ${m.text()}`)
    })
    page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`) })
    await use(problems)
    expect(problems).toEqual([])
  }, {auto: true}],
})

async function open(page: Page, mode: 'webgl' | 'fallback' = 'webgl') {
  await page.goto('./')
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', mode, {timeout: 60_000})
  await page.evaluate(() => document.fonts.ready)
}
/** Bring a point of an element to the middle of the window; at = 0 is its top, 1 its bottom. */
async function go(page: Page, id: string, at = 0) {
  await page.evaluate(([id, at]) => {
    const r = document.getElementById(id as string)!.getBoundingClientRect()
    window.scrollTo({top: scrollY + r.top + r.height * (at as number) - (at ? innerHeight / 2 : 0), behavior: 'instant'})
  }, [id, at])
}
const dock = (page: Page) => page.getByRole('complementary', {name: 'Simulation controls'})
const cycle = async (page: Page) => Number((await page.getByTestId('cycle').innerText()).replaceAll(',', ''))
const choose = (page: Page, id: string) => dock(page).getByLabel('Program', {exact: true}).selectOption(id)

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
  test(`all chapters fit a ${width} × ${height} window`, async ({page}) => {
    await page.setViewportSize({width, height})
    await open(page)
    for (const id of CHAPTERS) {
      for (const at of [0, 0.5]) {
        await go(page, id, at)
        await page.waitForTimeout(60)
      }
      await expect(page.locator(`#${id}`)).toBeVisible()
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    // nothing reaches past the right edge unless it scrolls inside its own box
    const wide = await page.evaluate(w => [...document.querySelectorAll('main *, footer *, .dock *, .top *')].filter(e => {
      const r = e.getBoundingClientRect()
      if (!r.width || r.right <= w + 1) return false
      for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflowX !== 'visible') return false
      return true
    }).map(e => e.outerHTML.slice(0, 80)), width)
    expect(wide).toEqual([])
    const broken = await page.locator('img').evaluateAll(els => els.filter(e => !(e as HTMLImageElement).naturalWidth).length)
    expect(broken).toBe(0)
  })
}

test('the bars at the top and bottom keep inside the window at every speed', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 720})
  await open(page)
  const speed = page.getByRole('slider', {name: 'Simulated cycles per second'})
  for (const v of ['-1', '5', '10.5', '14']) {
    await speed.fill(v)
    expect(await page.evaluate(() => [...document.querySelectorAll('.dock-speed p, .dock-speed label, .dock-buttons, .top > *')]
      .filter(e => e.getBoundingClientRect().right > innerWidth || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.className || e.tagName))).toEqual([])
  }
})

test('the transport steps, resets, plays and follows the keyboard', async ({page}) => {
  await open(page)
  await choose(page, 'ws2812b_2led')
  const d = dock(page)
  await d.getByRole('button', {name: 'Reset to cycle 1'}).click()
  expect(await cycle(page)).toBe(1)
  await d.getByRole('button', {name: 'Next cycle'}).click()
  expect(await cycle(page)).toBe(2)
  await expect(page.getByTestId('state')).toHaveText('EXEC') // T3: the first step executes at cycle 2
  await d.getByRole('button', {name: 'Next instruction'}).click()
  expect(await cycle(page)).toBe(4)
  await d.getByRole('button', {name: 'Previous instruction'}).click()
  expect(await cycle(page)).toBe(2)
  await page.locator('body').press('.')
  expect(await cycle(page)).toBe(3)
  await page.locator('body').press(',')
  expect(await cycle(page)).toBe(2)
  await page.locator('body').press('k')
  await expect(d.getByRole('button', {name: 'Pause'})).toBeVisible()
  await expect.poll(() => cycle(page), {timeout: 20_000}).toBeGreaterThan(10)
  await page.locator('body').press('k')
  await expect(d.getByRole('button', {name: 'Play'})).toBeVisible()
  const held = await cycle(page)
  await page.waitForTimeout(400)
  expect(await cycle(page)).toBe(held)
})

test('die labels, timeline, state machine, listing, memory map and ledger show the same cycle', async ({page}) => {
  await open(page)
  await go(page, 'execution', 0.3)
  const ex = page.locator('#execution')
  for (const id of ['uart_tx_a5', 'spi_mode0_a5', 'dmx512_5ch', 'onewire_read_rom', 'manchester_compact_1mbps']) {
    await choose(page, id)
    for (const keys of [']]]', ']]]]].', ']..']) {
      for (const k of keys) await page.locator('body').press(k)
      const now = await cycle(page), pc = await page.getByTestId('pc').innerText(), state = await page.getByTestId('state').innerText()
      const row = ex.locator('.listing li.on')
      await expect(row).toHaveCount(1)
      await expect(row.locator('i')).toHaveText(pc)
      await expect(ex.locator('.fsm-node.on')).toHaveText(state)
      await expect(ex.locator('.memmap')).toHaveAttribute('aria-label', new RegExp(`at word ${Number(pc)}$`))
      await expect(ex.getByRole('slider', {name: /Execution timeline/})).toHaveAttribute('aria-valuenow', String(now))
      await expect(ex.locator('.ledger-sum')).toContainText(`now at cycle ${now}`)
      await expect(page.locator('[data-anchor=pc] em')).toHaveText(`pc ${Number(pc)} · ${state}`)
      const asm = (await page.getByTestId('ir').innerText()).replace(/^\w{4}\s+/, '')
      await expect(page.locator('[data-anchor=ir] em')).toHaveText(asm)
      // one cycle into a step the register holds the word the listing marks
      if (state !== 'FETCH') await expect(row.locator('span')).toHaveText(asm)
    }
  }
})

test('the timeline can be scrubbed with the pointer and the keyboard', async ({page}) => {
  await open(page)
  await choose(page, 'ws2812b_2led')
  const line = page.locator('#execution').getByRole('slider', {name: /Execution timeline/})
  await line.scrollIntoViewIfNeeded()
  await line.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  expect(await cycle(page)).toBe(2)
  await page.keyboard.press('Shift+ArrowRight')
  expect(await cycle(page)).toBe(12)
  const box = (await line.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.8, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, box.y + 60, {steps: 5})
  await page.mouse.up()
  expect(await cycle(page)).toBeGreaterThan(50)
  await page.keyboard.press('End')
  await expect(page.getByTestId('state')).toHaveText('HALT')
})

test('every certified gap of every post-freeze program rests inside its window', async ({page}) => {
  await open(page)
  const math = page.locator('#mathematics')
  for (const name of ['WS2812B', 'DMX512', '1-Wire', 'Manchester · exact', 'Manchester · compact']) {
    await math.getByRole('button', {name, exact: true}).click()
    await math.getByRole('slider', {name: /Execution timeline/}).press('End')
    const rows = math.locator('.sweep-row')
    const n = await rows.count()
    expect(n).toBeGreaterThan(0)
    for (let k = 0; k < n; k++) {
      await expect(rows.nth(k)).toHaveAttribute('data-state', 'ok')
      const [done, total] = (await rows.nth(k).locator('.gapn').innerText()).split(' / ').map(Number)
      expect(done).toBe(total)
      expect(total).toBeGreaterThan(0)
    }
  }
})

test('mathematics: window calculator, T4 on the chip and the infeasible request', async ({page}) => {
  await open(page)
  const m = page.locator('#mathematics')
  await expect(m.getByText('No whole number of cycles fits')).toBeVisible()
  await m.getByRole('button', {name: 'Manchester 1 Mb/s'}).click()
  await expect(m.getByText(/Achievable gaps in the window: 24, 25, 26/)).toBeVisible()
  await m.getByRole('slider', {name: 'Clock frequency in MHz'}).fill('1')
  await expect(m.getByText('No whole number of cycles fits')).toBeVisible()
  const req = m.getByRole('slider', {name: /10 Mb\/s request/})
  await expect(m.getByText(/^Architectural:/)).toBeVisible()
  await req.fill('40')
  await expect(m.getByText(/^Template-relative:/)).toBeVisible()
  await m.getByRole('button', {name: 'Run this on the chip'}).click()
  await expect(dock(page).getByLabel('Program', {exact: true}).locator('option:checked')).toHaveText(/T4/)
  await expect(m.getByText('has no certificate')).toBeVisible()
})

test('analyzer playground: delays move the gaps, run on the model and return to the certified image', async ({page}) => {
  await open(page)
  const a = page.locator('#analyzer')
  await a.getByRole('button', {name: 'WS2812B', exact: true}).click()
  await expect(a.locator('.pipeline > li')).toHaveCount(7)
  await expect(a.getByRole('status')).toContainText('certified assignment')
  await a.getByRole('slider', {name: 'WAIT parameter th'}).fill('60')
  await expect(a.getByRole('status')).toContainText('At least one window is violated')
  await expect(a.locator('.checks tr.bad')).not.toHaveCount(0)
  await a.getByRole('button', {name: 'Run these delays on the chip'}).click()
  await expect(dock(page).getByLabel('Program', {exact: true}).locator('option:checked')).toHaveText(/your parameters/)
  await expect(page.locator('#execution .listing')).toContainText('WAIT 60')
  await a.getByRole('button', {name: 'Back to the certified image'}).click()
  await expect(a.getByRole('status')).toContainText('certified assignment')
  await expect(page.locator('#execution .listing')).not.toContainText('WAIT 60')
  await a.getByRole('button', {name: '1-Wire'}).click()
  await expect(a.getByRole('button', {name: 'Run these delays on the chip'})).toBeDisabled()
})

test('switching the protocol in one chapter switches it everywhere', async ({page}) => {
  await open(page)
  const c = page.locator('#adaptability')
  await c.getByRole('button', {name: 'DMX512', exact: true}).click()
  await expect(c.getByText(/needs an external RS-485 transceiver/)).toBeVisible()
  await expect(dock(page).getByLabel('Program', {exact: true})).toHaveValue('dmx512_5ch')
  for (const id of ['execution', 'mathematics', 'analyzer']) {
    await expect(page.locator('#' + id).getByRole('button', {name: 'DMX512', exact: true})).toHaveAttribute('aria-pressed', 'true')
  }
  await choose(page, 'uart_tx_a5')
  await expect(c.getByText('The chip is running another program.')).toBeVisible()
  await expect(c.locator('.panel-title').first()).toContainText('UART TX') // the live panels are named after the running program
  await c.getByRole('button', {name: 'Load DMX512'}).click()
  await expect(dock(page).getByLabel('Program', {exact: true})).toHaveValue('dmx512_5ch')
})

test('the replay chapter borrows the chip and gives it back', async ({page}) => {
  await open(page)
  await choose(page, 'spi_mode0_a5')
  for (const k of ']]]]') await page.locator('body').press(k)
  const before = await cycle(page)
  await go(page, 'replay', 0.4)
  await expect(dock(page).getByLabel('Program', {exact: true})).toHaveValue('replay')
  const line = page.locator('#execution').getByRole('slider', {name: /Execution timeline/})
  await line.evaluate(e => e.dispatchEvent(new KeyboardEvent('keydown', {key: 'End', bubbles: true})))
  await expect(page.locator('#replay tbody tr.on')).toHaveCount(3)
  await expect(page.locator('#replay')).toContainText('captured 0, 6, 12; replayed 0, 6, 12 cycles')
  await go(page, 'verification', 0.3)
  await expect(dock(page).getByLabel('Program', {exact: true})).toHaveValue('spi_mode0_a5')
  expect(await cycle(page)).toBe(before)
})

test('verification: each theorem shows its statement, limits and assertions', async ({page}) => {
  await open(page)
  const v = page.locator('#verification')
  for (const t of ['T1 · Step cost', 'T2 · Gap lattice', 'T3 · Reset completeness', 'T4 · Edge latency', 'T5 · Bounded progress']) {
    await v.getByRole('button', {name: t}).click()
    await expect(v.getByRole('button', {name: t})).toHaveAttribute('aria-pressed', 'true')
    await expect(v.locator('.sva').first().locator('.nm').first()).toHaveText(new RegExp('^' + t.slice(0, 2) + '_'))
  }
  await v.getByText(/^Negative controls/).click()
  await expect(v.getByText('wait_cost_off_by_one').last()).toBeVisible()
  await choose(page, 'ws2812b_2led')
  await page.locator('#execution').getByRole('slider', {name: /Execution timeline/}).press('End')
  await expect(v.locator('.monitor')).toContainText('all as stated')
})

test('layout explorer: regions, layers, overlays, zoom and keyboard', async ({page}) => {
  await open(page)
  const x = page.locator('.explorer')
  await x.scrollIntoViewIfNeeded()
  const view = x.getByRole('img', {name: /Layout explorer/})
  const shot = async () => (await x.locator('.explorer-view').screenshot()).toString('base64')
  await page.waitForTimeout(1500)
  const start = await shot()
  for (const [name, label] of [['Die', /whole die/], ['Cells', /60 × 30/], ['Logic', /logic region/]] as const) {
    await x.getByRole('button', {name, exact: true}).click()
    await expect(view).toHaveAttribute('aria-label', label)
  }
  await page.waitForTimeout(800)
  await x.getByRole('button', {name: 'Zoom in'}).click()
  expect(await shot()).not.toBe(start)
  const zoomed = await shot()
  await view.focus()
  await page.keyboard.press('ArrowRight')
  expect(await shot()).not.toBe(zoomed)
  const moved = await shot()
  await x.getByLabel('clock tree, 616 buffers').check()
  await x.getByLabel('flip-flops by function').check()
  await x.getByLabel('Metal3').uncheck()
  await x.getByRole('slider', {name: 'Layer separation'}).fill('0.5')
  expect(await shot()).not.toBe(moved)
  // a plain wheel scrolls the page
  await view.hover()
  const y = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y)
})

test('benchmarks: cells explain themselves and rows load their program', async ({page}) => {
  await open(page)
  const b = page.locator('#benchmarks')
  await b.getByRole('cell', {name: /^DMX512 \(6 slots\) at 100 MHz/}).focus()
  await expect(b.locator('.heat-info')).toContainText('DMX512 (6 slots) at 100 MHz: memory')
  await b.getByRole('button', {name: '1-Wire READ ROM'}).click()
  await expect(dock(page).getByLabel('Program', {exact: true})).toHaveValue('onewire_read_rom')
  await expect(b.getByRole('button', {name: 'Manchester 10 Mb/s exact (1 B)'})).toBeDisabled()
})

test('chapters can be reached by link and the skip link comes first', async ({page}) => {
  await open(page)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', {name: 'Skip to content'})).toBeFocused()
  await page.getByRole('navigation', {name: 'Chapters'}).getByRole('link', {name: /Verification/}).click()
  await expect(page.locator('#verification-title')).toBeInViewport()
  await expect(page.getByRole('navigation', {name: 'Chapters'}).getByRole('link', {name: /Verification/})).toHaveAttribute('aria-current', 'step')
})

test('reduced motion: nothing moves until the visitor asks', async ({page}) => {
  await open(page)
  await expect(dock(page).getByRole('button', {name: 'Play'})).toBeVisible()
  const c = await cycle(page)
  await page.waitForTimeout(700)
  expect(await cycle(page)).toBe(c)
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
  const a = await page.screenshot()
  await page.waitForTimeout(500)
  expect((await page.screenshot()).equals(a)).toBe(true)
})

test('reduced motion: the die is drawn again only when something changed', async ({page}) => {
  await page.addInitScript(() => {
    const w = window as unknown as {draws: number}, gl = WebGL2RenderingContext.prototype
    w.draws = 0
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
      const draw = gl[name] as (...a: unknown[]) => void
      ;(gl as unknown as Record<string, unknown>)[name] = function (...a: unknown[]) { w.draws++; draw.apply(this, a) }
    }
  })
  const draws = () => page.evaluate(() => (window as unknown as {draws: number}).draws)
  await open(page)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  const idle = await draws()
  expect(idle).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  expect(await draws()).toBe(idle)
  await page.locator('body').press(']')
  await expect.poll(draws).toBeGreaterThan(idle)
})

test.describe('with motion allowed', () => {
  test.use({contextOptions: {reducedMotion: 'no-preference'}})
  test('the program runs on its own', async ({page}) => {
    await open(page)
    await expect(dock(page).getByRole('button', {name: 'Pause'})).toBeVisible()
    const c = await cycle(page)
    await expect.poll(() => cycle(page), {timeout: 30_000}).not.toBe(c)
  })
})

test('without WebGL the page keeps its content and the simulation', async ({page}) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as never
  })
  await open(page, 'fallback')
  await expect(page.getByAltText(/Pre-rendered isometric view/)).toBeVisible()
  await page.locator('#physical-explorer').scrollIntoViewIfNeeded()
  await expect(page.getByAltText(/Whole die rendered/)).toBeVisible()
  await choose(page, 'uart_tx_a5')
  await page.locator('body').press(']')
  await page.locator('body').press(']')
  await expect(page.locator('#execution .listing li.on i')).toHaveText(await page.getByTestId('pc').innerText())
})

test('a lost WebGL context falls back to the picture', async ({page}) => {
  await open(page)
  await page.locator('.stage-canvas').evaluate(c => (c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'fallback')
  await page.locator('body').press('.')
  expect(await cycle(page)).toBe(2)
})

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`no accessibility violations found by axe at ${width} px`, async ({page}) => {
    test.setTimeout(240_000)
    await page.setViewportSize({width, height})
    await open(page)
    const r = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
    expect(r.violations.map(v => `${v.id}: ${v.nodes.slice(0, 4).map(n => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([])
  })
}

test('published files carry no personal data, source maps or debugging hooks', async ({page, request}) => {
  const files = new Set<string>()
  page.on('response', r => { if (r.url().includes('/MORPH/')) files.add(r.url()) })
  await open(page)
  await page.locator('#physical-explorer').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1000)
  const text = [await page.content()]
  for (const f of files) if (/\.(js|css|svg|html)$|\/MORPH\/$/.test(f)) text.push(await (await request.get(f)).text())
  expect(text.length).toBeGreaterThan(4)
  const all = text.join('\n')
  expect(all).not.toMatch(/[\w.+-]+@(gmail|outlook|hotmail|yahoo|proton)\./i)
  expect(all).not.toMatch(/\/home\/|C:\\+Users|tt_um_|__morph|sourceMappingURL=/)
  await expect(page.getByRole('contentinfo')).toContainText('MORPH by Vlastimir')
  await expect(page.locator('body')).not.toContainText(/AI assistance|AI-assisted|Claude|ChatGPT|Copilot/i)
})

test.describe('soundtrack', () => {
  /** Measure what reaches the loudspeakers, by tapping whatever the page connects to them. */
  async function listen(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as {taps: AnalyserNode[]}, connect = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode
      w.taps = []
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
        if (a[0] instanceof AudioDestinationNode) {
          const tap = this.context.createAnalyser(); tap.fftSize = 8192
          connect.call(this, tap); w.taps.push(tap)
        }
        return connect.apply(this, a)
      } as typeof AudioNode.prototype.connect
    })
    return {
      level: () => page.evaluate(() => Math.max(0, ...(window as unknown as {taps: AnalyserNode[]}).taps.map(t => {
        const d = new Float32Array(t.fftSize); t.getFloatTimeDomainData(d)
        return Math.sqrt(d.reduce((n, x) => n + x * x, 0) / d.length)
      }))),
      contexts: () => page.evaluate(() => (window as unknown as {taps: AnalyserNode[]}).taps.map(t => t.context.state)),
    }
  }
  const control = (page: Page) => page.getByRole('button', {name: 'Sound', exact: true})

  test('waits for a click, plays on through the chapters, and follows the switch and the volume', async ({page}) => {
    const files: string[] = []
    page.on('request', r => files.push(r.url()))
    const ear = await listen(page)
    await open(page)
    await page.waitForTimeout(800)
    expect(await ear.contexts()).toEqual([])
    expect(files.filter(f => /score/.test(f))).toEqual([])
    await expect(control(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('slider', {name: 'Volume'})).toHaveValue('20')

    await page.locator('#hero h1').click()
    await expect(control(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(ear.level, {timeout: 20_000}).toBeGreaterThan(0.003)
    for (const id of ['execution', 'replay', 'physical', 'research']) {
      await go(page, id, 0.3)
      for (let i = 0; i < 6; i++) { await page.waitForTimeout(250); expect(await ear.level()).toBeGreaterThan(0.001) }
    }
    expect(await ear.contexts()).toEqual(['running']) // one player for the whole visit

    const before = await ear.level()
    await page.getByRole('slider', {name: 'Volume'}).fill('100')
    await expect.poll(ear.level).toBeGreaterThan(before * 2)
    expect(await ear.level()).toBeLessThan(0.5)

    await control(page).click()
    await expect(control(page)).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(ear.contexts, {timeout: 15_000}).toEqual(['suspended'])
    await control(page).click()
    await expect.poll(ear.contexts).toEqual(['running'])
    await expect.poll(ear.level, {timeout: 15_000}).toBeGreaterThan(0.01)
  })

  test('stays off for a visitor who switched it off, and remembers the volume', async ({page}) => {
    const ear = await listen(page)
    await open(page)
    await control(page).click()
    await page.getByRole('slider', {name: 'Volume'}).fill('35')
    await control(page).click()
    await page.reload()
    await expect(page.getByRole('slider', {name: 'Volume'})).toHaveValue('35')
    await page.locator('#hero h1').click()
    await page.waitForTimeout(600)
    await expect(control(page)).toHaveAttribute('aria-pressed', 'false')
    expect(await ear.contexts()).toEqual([])
  })
})

import {expect, test, type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {mkdir, readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {chapters} from '../src/reference/chapters'
import film from '../src/cinema/script.json' with {type:'json'}
import timings from '../src/cinema/timings.json' with {type:'json'}

const viewports = [
  {width: 1440, height: 900}, {width: 1280, height: 720}, {width: 390, height: 844},
]
const views = [
  ['', /temporal.*protocol engine/i], ['lab', 'Protocol laboratory'], ['isa', 'Instruction decoder'],
  ['replay', 'Capture and replay'], ['architecture', 'Inside the fabric.'], ['layout', 'The routed layout.'],
] as const

async function visit(page: Page, slug: string, name: string | RegExp) {
  await page.goto('./#/' + slug)
  await expect(page.getByRole('heading', {level: 1, name})).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

for (const viewport of viewports) {
  test(`Every view renders without missing assets or horizontal overflow at ${viewport.width}px`, async ({page}) => {
    test.setTimeout(240_000)
    await page.setViewportSize(viewport)
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', response => {
      if (response.status() >= 400 && response.url().includes('/MORPH/')) errors.push(response.status() + ' ' + response.url())
    })
    const routes: Array<readonly [string, string | RegExp]> = [
      ...views, ...chapters.map(c => ['docs/' + c.slug, c.title] as const),
      ...film.map(c => ['cinema/' + c.slug, c.heading] as const),
    ]
    const pictures = process.env.MORPH_QA_SCREENSHOTS
    if (pictures) await mkdir(pictures, {recursive: true})
    for (const [slug, title] of routes) {
      await test.step(slug || 'overview', async () => {
        await visit(page, slug, title)
        if (slug === '') await expect(page.locator('.chip-cover')).toHaveJSProperty('complete', true)
        if (slug === 'layout') await expect(page.getByRole('button', {name:'Zoom in'})).toBeVisible()
        if (slug === 'architecture') await expect(page.getByLabel('Component', {exact: true})).toBeVisible()
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
        const missing = await page.locator('main img').evaluateAll(imgs => imgs.filter(el => {
          const img = el as HTMLImageElement
          return img.complete && img.naturalWidth === 0
        }).map(el => (el as HTMLImageElement).src))
        expect(missing).toEqual([])
        if (pictures) await page.screenshot({path:join(pictures, viewport.width + '-' + (slug.replaceAll('/', '-') || 'overview') + '.png')})
      })
    }
    expect(errors).toEqual([])
  })
}

test('Mobile navigation opens the searchable reference and prints all eleven chapters', async ({page}) => {
  await page.setViewportSize(viewports[2])
  await visit(page, '', views[0][1])
  await page.getByRole('button', {name:'Open navigation'}).click()
  await page.getByRole('navigation', {name:'Main navigation'}).getByRole('link', {name:'Documentation'}).click()
  await page.getByRole('button', {name:'Contents and search'}).click()
  await page.getByRole('searchbox').fill('ABC-PDR')
  await page.getByRole('navigation', {name:'Chapters'}).getByRole('link', {name:/Verification/}).click()
  await expect(page.getByRole('heading', {level:1, name:'Verification'})).toBeVisible()
  await page.getByRole('combobox', {name:/Test suite/}).selectOption('precheck_reports')
  await page.getByText('Test identifiers and outcomes', {exact:true}).filter({visible:true}).click()
  await expect(page.getByRole('table', {name:'Individual cases'})).toBeVisible()
  const link = page.locator('.ref-on-screen .ref-permalink').first()
  await link.click()
  expect(new URL(page.url()).hash.split('/')).toHaveLength(4)
  await page.reload()
  const section = page.locator('.ref-on-screen .ref-section').first()
  await expect.poll(() => section.evaluate(el => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(100)
  await page.emulateMedia({media:'print'})
  await expect(page.locator('.ref-print-edition article:visible')).toHaveCount(11)
})

test('A decoded instruction changes state, firmware advances and exports, capture replays a selected edge', async ({page}) => {
  await visit(page, 'isa', 'Instruction decoder')
  await page.getByLabel('Hex word').fill('1201')
  await page.getByRole('button', {name:'Step clock'}).click()
  await expect(page.getByText('Clock 1', {exact:true})).toBeVisible()
  await page.getByRole('button', {name:/Toggle bit 1$/}).click()
  await expect(page.getByLabel('Hex word')).toHaveValue('1203')
  await visit(page, 'lab', 'Protocol laboratory')
  await page.getByRole('button', {name:'Step instruction'}).click()
  const cursor = page.getByRole('slider', {name:'Timing cursor'})
  expect(Number(await cursor.inputValue())).toBeGreaterThan(1)
  await page.getByLabel('Timebase').selectOption('4')
  await expect(page.getByLabel('Pan window')).toBeVisible()
  await page.getByRole('button', {name:'Play', exact:true}).click()
  await page.getByRole('button', {name:'Pause', exact:true}).click()
  await page.getByLabel('Register format').selectOption('bin')
  const download = page.waitForEvent('download')
  await page.getByRole('button', {name:'Export CSV'}).click()
  expect((await download).suggestedFilename()).toMatch(/\.csv$/)
  await visit(page, 'replay', 'Capture and replay')
  await page.getByRole('button', {name:'Next event'}).click()
  await page.getByRole('button', {name:/Translate · host/}).click()
  await expect(page.getByRole('heading', {name:'Normalize the timestamp'})).toBeVisible()
  await page.getByRole('button', {name:/Execute · hardware/}).click()
  await expect(page.getByRole('heading', {name:'Replay event 2'})).toBeVisible()
})

test('Physical instruments inspect selected modules and measure routed geometry', async ({page}) => {
  await visit(page, 'architecture', 'Inside the fabric.')
  await page.getByLabel('Component', {exact:true}).selectOption('2')
  await expect(page.getByRole('heading', {name:'Event capture'})).toBeVisible()
  await page.getByLabel('View', {exact:true}).selectOption('routing')
  await page.getByLabel('Drawing layer').selectOption('1')
  await page.getByRole('link', {name:'Inspect database-grid vectors'}).click()
  await expect(page.getByRole('heading', {name:'The routed layout.'})).toBeVisible()
  await page.getByRole('checkbox').first().uncheck()
  await page.getByRole('button', {name:'Zoom in'}).click()
  await expect(page.getByText('2.0×', {exact:true})).toBeVisible()
  await page.getByRole('button', {name:'Measure'}).click()
  const canvas = page.locator('canvas')
  await canvas.focus()
  await canvas.press('Enter')
  await expect(page.getByText('Select the second endpoint.', {exact:true})).toBeVisible()
  await canvas.press('ArrowRight')
  await canvas.press('Enter')
  await expect(page.getByText(/Select another point to start again/)).toBeVisible()
  const save = page.waitForEvent('download')
  await page.getByRole('button', {name:'Download original GDS'}).click()
  const file = await save
  expect(file.suggestedFilename()).toBe('tt_um_rattandeep_morph_v2.gds')
  const bytes = await readFile((await file.path())!)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe('80b9ca6f67562a7149d9a62934955d684361ec486a490467eb855e8086d6f1b6')
})

test('Audio controls, chapter cues, keyboard seeking and pinned scrolling share a playhead', async ({page}) => {
  await visit(page, '', views[0][1])
  await page.getByRole('link', {name:'Cinematic experience'}).click()
  await expect(page.locator('audio')).toHaveJSProperty('muted', true)
  await page.getByRole('button', {name:'Skip intro'}).click()
  await expect(page.getByRole('heading', {level:1, name:film[1].heading})).toBeVisible()
  const audio = page.locator('audio')
  await expect.poll(() => audio.evaluate((el:HTMLAudioElement) => el.readyState)).toBeGreaterThan(0)
  await page.getByRole('button', {name:'Narration off'}).click()
  await expect(audio).toHaveJSProperty('muted', false)
  await page.getByLabel('Volume', {exact:true}).fill('0.5')
  await expect(audio).toHaveJSProperty('volume', 0.5)
  await page.getByRole('combobox', {name:'Playback speed'}).selectOption('1.5')
  await expect(audio).toHaveJSProperty('playbackRate', 1.5)
  await page.getByRole('button', {name:'Play playback'}).click()
  await expect.poll(() => audio.evaluate((el:HTMLAudioElement)=>el.currentTime)).toBeGreaterThan(0.15)
  await page.getByRole('button', {name:'Pause playback'}).click()
  await expect(audio).toHaveJSProperty('paused', true)
  await page.getByRole('slider', {name:'Seek playback'}).fill(String(timings[1][1]+1))
  await expect(page.locator('.film-caption')).toHaveText(film[1].cues[1])
  await page.getByRole('button', {name:'Closed captions'}).click()
  await expect(page.locator('.film-caption')).toHaveCount(0)
  await page.getByRole('button', {name:'Chapter transcript'}).click()
  await page.locator('.transcript button').last().click()
  const scene = page.getByRole('group', {name:/Film scene/})
  await scene.focus()
  await scene.press('ArrowLeft')
  await expect.poll(() => audio.evaluate((el:HTMLAudioElement)=>el.currentTime)).toBeCloseTo(timings[1][2]-2, 1)
  await page.getByRole('button', {name:'Scroll to seek'}).click()
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.film-scroll')!.getBoundingClientRect().top + scrollY + 300))
  await expect.poll(() => audio.evaluate((el:HTMLAudioElement)=>el.currentTime)).toBeLessThan(timings[1][2]-2)
})

test('Core interfaces meet automated WCAG A and AA checks', async ({page}) => {
  test.setTimeout(300_000)
  const scans: Array<readonly [string, string | RegExp]> = [
    ...views, ['cinema/architecture',film[3].heading],...chapters.map(c=>['docs/'+c.slug,c.title] as const),
  ]
  const violations: string[] = []
  for (const viewport of [viewports[0], viewports[2]]) {
   await page.setViewportSize(viewport)
   for (const [slug,title] of scans) {
    await visit(page, slug, title)
    if (slug === 'layout') await expect(page.getByRole('button',{name:'Fit'})).toBeVisible()
    const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
    for (const v of result.violations) violations.push(`${viewport.width}px · ${slug||'overview'} · ${v.id} · ${v.nodes.slice(0,3).map(n=>n.target.join(' ')).join(', ')}`)
   }
  }
  expect(violations).toEqual([])
})

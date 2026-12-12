import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const COLUMNS = 40
const ROWS = 12
const DEFAULT = 0x01000000

const underlay = (isWorking: boolean) =>
  ({
    plugin: 'matrix-rain',
    surface: 'terminal',
    component: 'Underlay',
    requestId: 'site:underlay',
    props: { columns: COLUMNS, rows: ROWS, isWorking, view: {} },
  }) as const

/** A Raster's `cells` as its [codePoint, foreground, background] words. */
const decode = (cells: string): Uint32Array => {
  const binary = atob(cells)
  const bytes = new Uint8Array(binary.length)

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }

  return new Uint32Array(bytes.buffer)
}

// The film's glyphs: halfwidth katakana, digits and a few signs, each a cell wide.
const SIGNS = new Set(Array.from('0123456789Z:."=*+-<>|', sign => sign.charCodeAt(0)))
const isGlyph = (code: number) => (code >= 0xff66 && code <= 0xff9d) || SIGNS.has(code)

/** Holds a frame to what a Raster takes, and answers how many cells it lights. */
const lit = (cells: string): number => {
  const words = decode(cells)
  expect(words.length).toBe(COLUMNS * ROWS * 3)
  let count = 0

  for (let i = 0; i < words.length; i += 3) {
    const code = words[i] ?? 0
    const foreground = words[i + 1] ?? 0
    // Never a fill: only the terminal's default background, so text stays clear.
    expect(words[i + 2]).toBe(DEFAULT)

    if (code === 0x20) {
      expect(foreground).toBe(DEFAULT)
    } else {
      expect(isGlyph(code)).toBe(true)
      expect(foreground).toBeLessThan(DEFAULT)
      count += 1
    }
  }

  return count
}

/** The engine beneath the mod: what the hooks here answer stands for it. */
const engine = (on: On) => {
  const blits: { requestId: string; key: string; cells: string }[] = []
  const stored = new Map<string, unknown>()

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'matrix-rain' } }))
  on('store.get', (_, e) => ({ value: stored.get(e.key) }))
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)

    return { value: undefined }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('ui.blit', (_, e) => {
    if ('cells' in e) {
      blits.push({ requestId: e.requestId, key: e.key, cells: e.cells })
    }

    return { value: {} }
  })
  // What the engine draws for the layer where the mod passes: nothing.
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  return blits
}

const run = ($: Engine, args: string) =>
  $.command.run({
    command: 'matrix-rain',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 120 },
  })

/** The brightest green of a frame's glyphs, and how many cells it lights. */
const measure = (cells: string) => {
  const words = decode(cells)
  let green = 0
  let count = 0

  for (let i = 0; i < words.length; i += 3) {
    if (words[i] !== 0x20) {
      green = Math.max(green, ((words[i + 1] ?? 0) >> 8) & 0xff)
      count += 1
    }
  }

  return { green, count }
}

test('rain falls while Claude is working', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await run($, 'film')

  const ui = await $.ui.mount(underlay(true))
  const raster = await ui.find({ type: 'Raster', key: 'rain' })
  expect(raster?.props.columns).toBe(COLUMNS)
  expect(raster?.props.rows).toBe(ROWS)
  lit(String(raster?.props.cells))

  // Twenty frames at 80 ms, each repainting the one Raster in place.
  await clock.advance(1600)
  expect(blits.length).toBeGreaterThanOrEqual(15)
  let most = 0

  for (const blit of blits) {
    expect(blit.requestId).toBe('site:underlay')
    expect(blit.key).toBe('rain')
    most = Math.max(most, lit(blit.cells))
  }
  expect(most).toBeGreaterThan(0)
  expect(new Set(blits.map(blit => blit.cells)).size).toBeGreaterThan(1)
  await ui.unmount()
})

test('nothing is drawn while Claude is idle', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(underlay(false))
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await clock.advance(1000)
  expect(blits).toHaveLength(0)
  await ui.unmount()
})

test('the rain fades out and stops once the work ends', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const working = await $.ui.mount(underlay(true))
  await clock.advance(400)
  await working.unmount()

  // Still there as the turn ends, so it can fade.
  const ending = await $.ui.mount(underlay(false))
  expect(await ending.find({ type: 'Raster', key: 'rain' })).toBeDefined()
  await clock.advance(2000)
  await ending.unmount()

  const idle = await $.ui.mount(underlay(false))
  expect(await idle.find({ type: 'Raster' })).toBeUndefined()
  const drawn = blits.length
  await clock.advance(2000)
  expect(blits).toHaveLength(drawn)
  await idle.unmount()
})

test('/matrix-rain off stops it, and on brings it back', async ($, on) => {
  mock.clock(on)
  engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await run($, 'off')).text).toBe('Matrix rain is off.')
  const off = await $.ui.mount(underlay(true))
  expect(await off.find({ type: 'Raster' })).toBeUndefined()
  await off.unmount()

  expect((await run($, 'on')).text).toMatch(/is on/)
  const back = await $.ui.mount(underlay(true))
  expect(await back.find({ type: 'Raster', key: 'rain' })).toBeDefined()
  await back.unmount()

  expect((await run($, 'sideways')).text).toMatch(/Usage/)
})

// Real windows are far larger than the other tests', and a frame's length grows with them.
for (const [columns, rows, drawnColumns, drawnRows] of [
  [240, 70, 240, 70],
  [512, 256, 512, 256],
  [600, 300, 512, 256],
] as const) {
  test(`a ${columns} by ${rows} window draws and repaints`, async ($, on) => {
    const clock = mock.clock(on)
    const blits = engine(on)
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const ui = await $.ui.mount({
      ...underlay(true),
      props: { columns, rows, isWorking: true, view: {} },
    })
    const raster = await ui.find({ type: 'Raster', key: 'rain' })
    expect(raster?.props.columns).toBe(drawnColumns)
    expect(raster?.props.rows).toBe(drawnRows)

    await clock.advance(1600)
    expect(blits.length).toBeGreaterThanOrEqual(15)
    expect(decode(blits.at(-1)?.cells ?? '').length).toBe(drawnColumns * drawnRows * 3)
    await ui.unmount()
  })
}

/** A frame's cells as [code, red, green, blue], row by row. */
const pixels = (cells: string) => {
  const words = decode(cells)

  return Array.from({ length: words.length / 3 }, (_, cell) => {
    const color = words[cell * 3 + 1] ?? 0

    return [words[cell * 3] ?? 0, (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff] as const
  })
}

test('the rain is the film\'s: white heads over green tails that die away below them', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const columns = 120
  const rows = 50
  await run($, 'film')

  const ui = await $.ui.mount({
    ...underlay(true),
    props: { columns, rows, isWorking: true, view: {} },
  })
  await clock.advance(3000)
  await ui.unmount()
  const frame = pixels(blits.at(-1)?.cells ?? '')
  const lit = frame.filter(([code]) => code !== 0x20)
  let heads = 0

  // Green throughout: no glyph has more red or blue than green.
  expect(lit.every(([, red, green, blue]) => green > 0 && red <= green && blue <= green)).toBe(true)

  for (let cell = 0; cell < frame.length; cell++) {
    const [code, red, green] = frame[cell] ?? [0x20, 0, 0, 0]

    // A head is the one glyph with white in it, and what is above it is its tail.
    if (code !== 0x20 && red > 100 && green > 150 && cell >= columns * 4) {
      heads += 1
      const above = [1, 2, 3].map(up => frame[cell - up * columns]?.[2] ?? 0)
      expect(above[0]).toBeGreaterThan(0)
    }
  }
  expect(heads).toBeGreaterThan(columns / 8)
  // Most of what is lit is the dark end of a tail, so the rain does not glare.
  expect(lit.filter(([, , green]) => green < 130).length).toBeGreaterThan(lit.length / 2)
  // Between a quarter and three quarters of the window is lit.
  expect(lit.length).toBeGreaterThan(frame.length * 0.2)
  expect(lit.length).toBeLessThan(frame.length * 0.75)
})

test('a glyph stays where it was written while its stream passes', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(underlay(true))
  await clock.advance(2000)
  await ui.unmount()
  let kept = 0
  let both = 0

  // From one frame to the next, a cell lit in both shows the same glyph, but for the flicker.
  for (let i = 1; i < blits.length; i++) {
    const before = pixels(blits[i - 1]?.cells ?? '')
    const after = pixels(blits[i]?.cells ?? '')

    for (let cell = 0; cell < after.length; cell++) {
      const was = before[cell]?.[0] ?? 0x20
      const is = after[cell]?.[0] ?? 0x20

      if (was !== 0x20 && is !== 0x20) {
        both += 1
        kept += was === is ? 1 : 0
      }
    }
  }
  expect(both).toBeGreaterThan(0)
  expect(kept / both).toBeGreaterThan(0.9)
})

test('/matrix-rain dim is the same rain at half the light', async ($, on) => {
  const clock = mock.clock(on)
  const blits = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // A new session draws dim.
  const first = await $.ui.mount(underlay(true))
  await clock.advance(3000)
  await first.unmount()
  expect(Math.max(...blits.splice(0).map(blit => measure(blit.cells).green))).toBeLessThanOrEqual(128)

  const brightest = async (look: string) => {
    expect((await run($, look)).text).toMatch(new RegExp(look))
    const ui = await $.ui.mount(underlay(true))
    await clock.advance(3000)
    await ui.unmount()

    return Math.max(...blits.splice(0).map(blit => measure(blit.cells).green))
  }

  // The film's greens under a light veil: three quarters of full.
  expect(await brightest('film')).toBe(191)
  expect(await brightest('dim')).toBeLessThanOrEqual(128)
  expect((await run($, 'bold')).text).toMatch(/Usage/)
})

import type { Register, Timer } from 'claude-code'

// The digital rain of The Matrix, drawn under the fullscreen terminal's
// interface while a model turn runs. As on film: glyphs are katakana, digits and
// a few signs; each stays where it was written while a stream's head runs down
// its column, white at the head, bright green just behind it and dying away to
// a dark green; glyphs flicker to others; streams differ in speed and length,
// and some columns stand further back, dimmer and slower. One Raster the size of
// the window is the whole layer; a timer repaints it in place with `$.ui.blit`.
// The terminal shows a cell of it only where the interface is blank.

const COMMAND = 'matrix-rain'
const KEY = 'rain'
const SITE = 'site:underlay'
const TICK_MS = 66
const MAX_COLUMNS = 512
const MAX_ROWS = 256
// A blit is refused while the Raster is not mounted. This many in a row (two
// seconds) and the timer stops; the next drawing starts it again.
const MAX_DENIED = 30

const SPACE = 0x20
// A Raster color with bit 24 alone is the terminal's default: a space on it is
// left unpainted, so the interface shows through. No cell here is ever filled.
const DEFAULT = 0x01000000

// Halfwidth katakana, digits and the film's few signs: each one cell wide, as a
// Raster needs. A terminal's glyphs are the size of its text and no larger.
const GLYPHS: number[] = []
for (let code = 0xff66; code <= 0xff9d; code++) {
  GLYPHS.push(code)
}
for (const sign of '0123456789Z:."=*+-<>|') {
  GLYPHS.push(sign.charCodeAt(0))
}

// How bright a cell is: 15 the head, 14 and 13 the two glyphs behind it, then
// 12 down to 1 along the tail. Each again at every step of the fade that ends
// the rain once the work stops, and for each of the three depths a column has.
const HEAD = 15
const LEVELS = HEAD + 1
const FADE = 8
const DEPTHS = [1, 0.7, 0.48]
// How fast a column's streams fall at each depth, against the nearest.
const PACE = [1, 0.8, 0.6]

type Rgb = readonly [number, number, number]

// The film's phosphor greens, dimmest first; the tail spends most of its length
// in the dark ones, so only a stream's first few glyphs are bright.
const GREENS: Rgb[] = [
  [0, 0, 0],
  [0, 30, 6],
  [0, 42, 8],
  [0, 54, 11],
  [0, 68, 14],
  [0, 84, 18],
  [0, 102, 22],
  [0, 122, 27],
  [0, 144, 33],
  [0, 168, 40],
  [0, 194, 48],
  [0, 224, 56],
  [0, 255, 65],
  [70, 255, 110],
  [150, 255, 170],
  [225, 255, 230],
]

/** A look's colors: `colors[(fade * DEPTHS.length + depth) * LEVELS + level]`. */
const palette = (strength: number, head: Rgb): Uint32Array => {
  const colors = new Uint32Array((FADE + 1) * DEPTHS.length * LEVELS)

  for (let fade = 0; fade <= FADE; fade++) {
    DEPTHS.forEach((depth, at) => {
      const dim = (fade / FADE) * depth * strength

      for (let level = 1; level < LEVELS; level++) {
        const [r, g, b] = level === HEAD ? head : (GREENS[level] ?? head)
        colors[(fade * DEPTHS.length + at) * LEVELS + level] =
          (Math.round(r * dim) << 16) | (Math.round(g * dim) << 8) | Math.round(b * dim)
      }
    })
  }

  return colors
}

// `dim`, what a new session draws, is the rain at half its light and with a
// green head, so the text over it stays easy to read. `film` is the rain as the
// film shows it, seen through a light veil: three quarters of its light.
const LOOKS = {
  film: palette(0.75, [225, 255, 230]),
  dim: palette(0.5, [120, 255, 150]),
}

type LookName = keyof typeof LOOKS

const isLookName = (word: unknown): word is LookName => word === 'film' || word === 'dim'

// Each column has this many streams, each waiting above the window for up to
// this many falls of its height before it comes again.
const STREAMS = 2
const WAIT = 1.2
// How bright the tail is at each 64th of its length: a quick fall from the
// bright green, then a long dark end.
const TAIL = Uint8Array.from({ length: 64 }, (_, i) => 1 + Math.floor((1 - i / 64) ** 2.2 * 11.99))

type Rain = {
  columns: number
  rows: number
  look: LookName
  /** What a Raster takes: [codePoint, foreground, background] for each cell. */
  words: Uint32Array
  bytes: Uint8Array
  /** The glyph written in each cell, shown while a stream lights it. */
  glyphs: Uint16Array
  /** For each cell, while a frame is painted: how bright it is. */
  levels: Uint8Array
  /** For each column: how far back it stands, an index of DEPTHS. */
  depth: Uint8Array
  /** For each stream, `STREAMS` to a column: the row its head is on, above the window while negative. */
  head: Float32Array
  /** For each stream: how many rows it falls in a tick. */
  speed: Float32Array
  /** For each stream: how many glyphs stay lit behind its head. */
  length: Uint16Array
}

const random = (below: number) => Math.floor(Math.random() * below)
const glyph = () => GLYPHS[random(GLYPHS.length)] ?? SPACE
const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, Math.floor(value)))

/** A new stream in place of this one, waiting above the window for a random while. */
const respawn = (rain: Rain, stream: number) => {
  const pace = PACE[rain.depth[Math.floor(stream / STREAMS)] ?? 0] ?? 1
  rain.head[stream] = -Math.random() * rain.rows * WAIT
  rain.speed[stream] = (0.45 + Math.random() * 0.95) * pace
  rain.length[stream] = 6 + random(Math.max(6, rain.rows * 0.7))
}

/** Moves every stream on by a tick and paints the frame into `rain.words`. */
const step = (rain: Rain, fade: number) => {
  const { columns, rows, words, glyphs, levels, depth, head, speed, length } = rain
  const colors = LOOKS[rain.look]
  levels.fill(0)

  for (let x = 0; x < columns; x++) {
    for (let stream = x * STREAMS; stream < (x + 1) * STREAMS; stream++) {
      const before = Math.floor(head[stream] ?? 0)
      let at = (head[stream] ?? 0) + (speed[stream] ?? 1)
      const span = length[stream] ?? 1

      if (Math.floor(at) - span >= rows) {
        respawn(rain, stream)
        at = head[stream] ?? 0
      }
      head[stream] = at
      const bottom = Math.floor(at)

      // The head writes a glyph in each cell it reaches, and that glyph stays.
      for (let y = Math.max(0, before + 1); y <= bottom && y < rows; y++) {
        glyphs[y * columns + x] = glyph()
      }
      const last = Math.min(rows - 1, bottom)

      for (let y = Math.max(0, bottom - span + 1); y <= last; y++) {
        const behind = bottom - y
        const level =
          behind < 3 ? HEAD - behind : (TAIL[Math.floor(((behind - 3) * 64) / span)] ?? 1)
        const cell = y * columns + x

        if (level > (levels[cell] ?? 0)) {
          levels[cell] = level
        }
      }

      // The head's glyph flickers as it falls.
      if (bottom >= 0 && bottom < rows && Math.random() < 0.5) {
        glyphs[bottom * columns + x] = glyph()
      }
    }

    // And now and then a glyph somewhere in the column turns into another.
    if (Math.random() < 0.35) {
      glyphs[random(rows) * columns + x] = glyph()
    }
  }

  for (let cell = 0; cell < levels.length; cell++) {
    const level = levels[cell] ?? 0

    if (level === 0) {
      words[cell * 3] = SPACE
      words[cell * 3 + 1] = DEFAULT
    } else {
      const shades = (fade * DEPTHS.length + (depth[cell % columns] ?? 0)) * LEVELS
      words[cell * 3] = glyphs[cell] ?? SPACE
      words[cell * 3 + 1] = colors[shades + level] ?? DEFAULT
    }
  }
}

const makeRain = (columns: number, rows: number, look: LookName): Rain => {
  const words = new Uint32Array(columns * rows * 3).fill(DEFAULT)
  const rain: Rain = {
    columns,
    rows,
    look,
    words,
    bytes: new Uint8Array(words.buffer),
    glyphs: Uint16Array.from({ length: columns * rows }, glyph),
    levels: new Uint8Array(columns * rows),
    // Half the columns are the nearest, the rest further back.
    depth: Uint8Array.from({ length: columns }, () => [0, 0, 1, 2][random(4)] ?? 0),
    head: new Float32Array(columns * STREAMS),
    speed: new Float32Array(columns * STREAMS),
    length: new Uint16Array(columns * STREAMS),
  }

  // Start mid-fall, as thick as it stays, so the rain is there as the work begins.
  for (let stream = 0; stream < columns * STREAMS; stream++) {
    respawn(rain, stream)
    const waiting = rows * WAIT
    rain.head[stream] = Math.random() * (waiting + rows + (rain.length[stream] ?? 0)) - waiting
  }
  step(rain, FADE)

  return rain
}

/** The frame as a Raster's `cells`: standard padded base64 of the words. */
const encode = (rain: Rain): string => {
  const bytes: Uint8Array & { toBase64?: () => string } = rain.bytes

  if (typeof bytes.toBase64 === 'function') {
    return bytes.toBase64()
  }
  let binary = ''

  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }

  return btoa(binary)
}

export const register: Register = on => {
  // All of this starts over at a reload, where the engine stops the timer too.
  let rain: Rain | undefined
  let timer: Timer | undefined
  let isEnabled = true
  let look: LookName = 'dim'
  let isDraining = false
  let isBlitting = false
  let fade = FADE
  let denied = 0
  let waited = 0

  const stop = () => {
    timer?.cancel()
    timer = undefined
    isDraining = false
  }

  /** A tick of the timer: the next frame's cells, or undefined when none is due. */
  const frame = (): string | undefined => {
    if (rain === undefined || timer === undefined) {
      return undefined
    }

    // One frame at a time; a blit that never answers is given up on.
    if (isBlitting && ++waited < MAX_DENIED) {
      return undefined
    }
    waited = 0

    if (isDraining) {
      fade -= 1

      if (fade <= 0) {
        stop()

        return undefined
      }
    }
    step(rain, fade)
    isBlitting = true

    return encode(rain)
  }

  const settle = (isTaken: boolean) => {
    isBlitting = false
    waited = 0
    denied = isTaken ? 0 : denied + 1

    if (denied >= MAX_DENIED) {
      stop()
    }
  }

  on('session.start', async ($, e, next) => {
    isEnabled = (await $.store.get('isEnabled')) !== false
    const stored = await $.store.get('look')
    look = isLookName(stored) ? stored : 'dim'
    await $.command.register({
      name: COMMAND,
      description: 'Turn the Matrix rain behind the conversation on or off',
      argumentHint: '[on|off|film|dim]',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const word = e.args.trim().toLowerCase()

    if (isLookName(word)) {
      look = word
      isEnabled = true
      await $.store.set('look', look)
    } else if (word === '' || word === 'on' || word === 'off') {
      isEnabled = word === '' ? !isEnabled : word === 'on'
    } else {
      return { text: `Usage: /${COMMAND} [on|off|film|dim]` }
    }
    await $.store.set('isEnabled', isEnabled)
    $.ui.invalidate('ui.render')

    if (!isEnabled) {
      return { text: 'Matrix rain is off.' }
    }

    return {
      text: e.presentation.isFullscreen
        ? `Matrix rain is on (${look}): it falls while Claude is working.`
        : `Matrix rain is on (${look}), but it draws only in the fullscreen terminal layout.`,
    }
  })

  // `isWorking` changing draws the layer again by itself; these make sure of it.
  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      $.ui.invalidate('ui.render')
    }

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) {
      $.ui.invalidate('ui.render')
    }

    return next(e)
  })

  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    if (isEnabled && e.props.isWorking) {
      fade = FADE
      isDraining = false
    } else if (isEnabled && timer !== undefined) {
      // The work has stopped while the rain falls: fade it out, then leave.
      isDraining = true
    } else {
      stop()

      return next(e)
    }
    const columns = clamp(e.props.columns, 1, MAX_COLUMNS)
    const rows = clamp(e.props.rows, 1, MAX_ROWS)

    if (rain?.columns !== columns || rain.rows !== rows || rain.look !== look) {
      rain = makeRain(columns, rows, look)
    }

    if (timer === undefined) {
      denied = 0
      timer = $.clock.every(TICK_MS, () => {
        const cells = frame()

        if (cells !== undefined) {
          // No size named: the cells are the rain's, whose size a resize changes.
          $.ui.blit({ requestId: SITE, key: KEY, cells }).then(
            ({ deny }) => settle(deny === undefined),
            () => settle(false),
          )
        } else if (timer === undefined) {
          // Faded out: draw the layer again, which now leaves it empty.
          $.ui.invalidate('ui.render')
        }
      })
    }
    const { Raster } = $.ui.resolve(e)

    return <Raster key={KEY} columns={columns} rows={rows} cells={encode(rain)} />
  })
}

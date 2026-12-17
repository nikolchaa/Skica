import { alpha, type Color, parseHex, toHex } from '../color'
import { Raster } from '../raster'
import { Sprite } from '../sprite'

/** hwfetch draws two pixel rows per text line, and its digits only reach 9. */
export const MAX_COLORS = 9

export function parseLogo(text: string): Sprite {
  const colors: Color[] = []
  let match: string[] = []
  const rows: string[] = []
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trimEnd()
    if (line.startsWith('colors:')) {
      for (const word of line.slice(7).trim().split(/\s+/).filter(Boolean)) {
        const c = parseHex(word)
        if (c === null) throw new Error(`Line ${n + 1}: \`${word}\` is not a colour`)
        colors.push(c)
      }
    } else if (line.startsWith('match:')) {
      match = line.slice(6).trim().split(/\s+/).filter(Boolean)
    } else if (line || rows.length) {
      for (const ch of line) {
        if (ch !== '.' && ch !== ' ' && !(ch >= '1' && ch <= String(colors.length))) {
          throw new Error(`Line ${n + 1}: \`${ch}\` has no colour`)
        }
      }
      rows.push(line)
    }
  })
  while (rows.length && !/[1-9]/.test(rows[rows.length - 1])) rows.pop()
  if (!rows.length) throw new Error('The logo has no pixels')

  const width = Math.max(...rows.map((r) => r.length))
  const sprite = new Sprite(width, rows.length)
  sprite.palette = colors
  sprite.match = match
  const cel = new Raster(width, rows.length)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const digit = row.charCodeAt(x) - 48
      if (digit >= 1 && digit <= 9) cel.set(x, y, colors[digit - 1])
    }
  })
  sprite.setCel(sprite.layers[0], sprite.frames[0], cel)
  return sprite
}

export interface LogoResult {
  text: string
  colors: Color[]
  warnings: string[]
}

/**
 * Writes a frame as an hwfetch logo. Colours keep the palette's order, since
 * hwfetch uses the first one as its accent; trailing dots and empty edges go.
 */
export function writeLogo(
  pixels: Uint32Array,
  width: number,
  palette: Color[],
  match: string[],
  crop = true,
): LogoResult {
  const height = pixels.length / width
  const warnings: string[] = []
  const opaque = (c: Color) => alpha(c) >= 128
  const used = new Set<Color>()
  let partial = false
  for (const c of pixels) {
    if (!alpha(c)) continue
    if (alpha(c) < 255) partial = true
    if (opaque(c)) used.add((c | 0xff000000) >>> 0)
  }
  if (partial) warnings.push('Partly transparent pixels become solid or empty; terminals have no in-between.')

  const inPalette = palette
    .map((c) => (c | 0xff000000) >>> 0)
    .filter((c, i, all) => used.has(c) && all.indexOf(c) === i)
  const colors = [...inPalette, ...[...used].filter((c) => !inPalette.includes(c))]
  if (colors.length > MAX_COLORS) {
    throw new Error(`hwfetch logos can use ${MAX_COLORS} colours; this frame has ${colors.length}`)
  }
  const digit = new Map(colors.map((c, i) => [c, String(i + 1)]))

  let x0 = 0
  let y0 = 0
  let x1 = width - 1
  let y1 = height - 1
  if (crop) {
    const r = new Raster(
      width,
      height,
      pixels.map((c) => (opaque(c) ? c : 0)),
    ).bounds()
    if (!r) throw new Error('The frame is empty')
    ;[x0, y0, x1, y1] = [r.x, r.y, r.x + r.w - 1, r.y + r.h - 1]
  }

  const rows: string[] = []
  for (let y = y0; y <= y1; y++) {
    let row = ''
    for (let x = x0; x <= x1; x++) {
      const c = pixels[y * width + x]
      row += opaque(c) ? digit.get((c | 0xff000000) >>> 0)! : '.'
    }
    rows.push(row.replace(/\.+$/, ''))
  }
  while (rows.length && !rows[rows.length - 1]) rows.pop()

  const header = [`colors: ${colors.map((c) => toHex(c, false)).join(' ')}`]
  if (match.length) header.push(`match: ${match.join(' ')}`)
  return { text: `${header.join('\n')}\n\n${rows.join('\n')}\n`, colors, warnings }
}

export interface Cell {
  ch: string
  fg: Color | null
  bg: Color | null
}

/** The half-block cells hwfetch prints for a frame. */
export function terminalCells(pixels: Uint32Array, width: number): Cell[][] {
  const height = pixels.length / width
  const at = (x: number, y: number) => {
    const c = y < height ? pixels[y * width + x] : 0
    return alpha(c) >= 128 ? (c | 0xff000000) >>> 0 : null
  }
  const lines: Cell[][] = []
  for (let y = 0; y < height; y += 2) {
    const line: Cell[] = []
    for (let x = 0; x < width; x++) {
      const top = at(x, y)
      const bottom = at(x, y + 1)
      if (top === null && bottom === null) line.push({ ch: ' ', fg: null, bg: null })
      else if (bottom === null) line.push({ ch: '▀', fg: top, bg: null })
      else if (top === null) line.push({ ch: '▄', fg: bottom, bg: null })
      else if (top === bottom) line.push({ ch: '█', fg: top, bg: null })
      else line.push({ ch: '▀', fg: top, bg: bottom })
    }
    lines.push(line)
  }
  return lines
}

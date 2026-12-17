import { type Color } from './color'
import { type Rect, type Raster } from './raster'

/** A box of selected pixels, or with `mask`, only those of its pixels set to 1. */
export interface Selection extends Rect {
  mask?: Uint8Array | null
}

export type Mode = 'replace' | 'add' | 'subtract' | 'intersect'

export function selected(s: Selection, x: number, y: number) {
  if (x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h) return false
  return !s.mask || s.mask[(y - s.y) * s.w + (x - s.x)] === 1
}

/** The selection as a mask the size of the canvas. */
export function fullMask(s: Selection | null, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  if (!s) return out
  for (let y = Math.max(0, s.y); y < Math.min(height, s.y + s.h); y++) {
    for (let x = Math.max(0, s.x); x < Math.min(width, s.x + s.w); x++) {
      if (!s.mask || s.mask[(y - s.y) * s.w + (x - s.x)]) out[y * width + x] = 1
    }
  }
  return out
}

/** The smallest selection holding the set pixels of a canvas-sized mask; null when none are. */
export function fromMask(mask: Uint8Array, width: number, height: number): Selection | null {
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) return null
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const crop = new Uint8Array(w * h)
  let full = true
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = mask[(y0 + y) * width + x0 + x]
      crop[y * w + x] = v
      if (!v) full = false
    }
  }
  return { x: x0, y: y0, w, h, mask: full ? null : crop }
}

export function combine(
  base: Selection | null,
  add: Selection | null,
  mode: Mode,
  width: number,
  height: number,
): Selection | null {
  if (mode === 'replace' || !base)
    return mode === 'subtract' || mode === 'intersect' ? (mode === 'intersect' ? null : base) : add
  const a = fullMask(base, width, height)
  const b = fullMask(add, width, height)
  for (let i = 0; i < a.length; i++) {
    if (mode === 'add') a[i] = a[i] | b[i]
    else if (mode === 'subtract') a[i] = a[i] & (1 - b[i])
    else a[i] = a[i] & b[i]
  }
  return fromMask(a, width, height)
}

/**
 * Pixels connected to `x, y` (or anywhere, when not `contiguous`) whose colour
 * is within `tolerance` of the one there, on every channel.
 */
export function wand(
  pixels: Uint32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  tolerance: number,
  contiguous: boolean,
): Selection | null {
  if (x < 0 || y < 0 || x >= width || y >= height) return null
  const target = pixels[y * width + x]
  const near = (c: Color) => {
    if (tolerance === 0) return c === target || (c >>> 24 === 0 && target >>> 24 === 0)
    for (let shift = 0; shift < 32; shift += 8) {
      if (Math.abs(((c >>> shift) & 0xff) - ((target >>> shift) & 0xff)) > tolerance) return false
    }
    return true
  }
  const mask = new Uint8Array(width * height)
  if (!contiguous) {
    for (let i = 0; i < pixels.length; i++) if (near(pixels[i])) mask[i] = 1
    return fromMask(mask, width, height)
  }
  const stack = [y * width + x]
  mask[y * width + x] = 1
  while (stack.length) {
    const i = stack.pop()!
    const px = i % width
    const py = (i - px) / width
    const visit = (j: number) => {
      if (!mask[j] && near(pixels[j])) {
        mask[j] = 1
        stack.push(j)
      }
    }
    if (px > 0) visit(i - 1)
    if (px < width - 1) visit(i + 1)
    if (py > 0) visit(i - width)
    if (py < height - 1) visit(i + width)
  }
  return fromMask(mask, width, height)
}

/** The selection made of the pixels of `raster` that aren't clear, placed at `x, y`. */
export function fromAlpha(raster: Raster, x: number, y: number): Selection {
  const mask = new Uint8Array(raster.width * raster.height)
  let full = true
  for (let i = 0; i < mask.length; i++) {
    mask[i] = raster.data[i] >>> 24 ? 1 : 0
    if (!mask[i]) full = false
  }
  return { x, y, w: raster.width, h: raster.height, mask: full ? null : mask }
}

/**
 * The edges between selected and unselected pixels, as segments in pixel
 * units, joined where they run on, for the marching ants.
 */
export function outline(s: Selection): [number, number, number, number][] {
  if (!s.mask) {
    const { x, y, w, h } = s
    return [
      [x, y, x + w, y],
      [x + w, y, x + w, y + h],
      [x + w, y + h, x, y + h],
      [x, y + h, x, y],
    ]
  }
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.mask![y * s.w + x] === 1
  const out: [number, number, number, number][] = []
  // Rows of horizontal edges, top and bottom of each run of pixels.
  for (let y = 0; y <= s.h; y++) {
    let start = -1
    let side = 0
    for (let x = 0; x <= s.w; x++) {
      const edge = x < s.w && on(x, y) !== on(x, y - 1) ? (on(x, y) ? 1 : 2) : 0
      if (edge !== side) {
        if (side) out.push([s.x + start, s.y + y, s.x + x, s.y + y])
        start = x
        side = edge
      }
    }
  }
  for (let x = 0; x <= s.w; x++) {
    let start = -1
    let side = 0
    for (let y = 0; y <= s.h; y++) {
      const edge = y < s.h && on(x, y) !== on(x - 1, y) ? (on(x, y) ? 1 : 2) : 0
      if (edge !== side) {
        if (side) out.push([s.x + x, s.y + start, s.x + x, s.y + y])
        start = y
        side = edge
      }
    }
  }
  return out
}

import type { Color } from './color'
import type { Raster, Rect } from './raster'

export type Plot = (x: number, y: number) => void

export function line(x0: number, y0: number, x1: number, y1: number, plot: Plot) {
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    plot(x0, y0)
    if (x0 === x1 && y0 === y1) return
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
}

export function rectangle(x0: number, y0: number, x1: number, y1: number, fill: boolean, plot: Plot) {
  const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0]
  const [t, b] = y0 < y1 ? [y0, y1] : [y1, y0]
  for (let y = t; y <= b; y++) {
    if (fill || y === t || y === b) {
      for (let x = l; x <= r; x++) plot(x, y)
    } else {
      plot(l, y)
      if (r !== l) plot(r, y)
    }
  }
}

/** The ellipse inscribed in a rectangle, so even sizes come out symmetric. */
export function ellipse(x0: number, y0: number, x1: number, y1: number, fill: boolean, plot: Plot) {
  if (x0 > x1) [x0, x1] = [x1, x0]
  if (y0 > y1) [y0, y1] = [y1, y0]
  let a = x1 - x0
  const b = y1 - y0
  let b1 = b & 1
  let dx = 4 * (1 - a) * b * b
  let dy = 4 * (b1 + 1) * a * a
  let err = dx + dy + b1 * a * a
  y0 += (b + 1) >> 1
  y1 = y0 - b1
  a = 8 * a * a
  b1 = 8 * b * b

  const span = (y: number) => {
    if (fill) for (let x = x0; x <= x1; x++) plot(x, y)
    else {
      plot(x0, y)
      plot(x1, y)
    }
  }
  do {
    span(y0)
    if (y1 !== y0) span(y1)
    const e2 = 2 * err
    if (e2 <= dy) {
      y0++
      y1--
      err += dy += a
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++
      x1--
      err += dx += b1
    }
  } while (x0 <= x1)

  // Very flat ellipses stop before reaching their tips.
  while (y0 - y1 <= b) {
    plot(x0 - 1, y0)
    plot(x1 + 1, y0++)
    plot(x0 - 1, y1)
    plot(x1 + 1, y1--)
  }
}

/** Replaces the region of `x, y`'s colour, or that colour everywhere. Returns what changed. */
export function floodFill(
  raster: Raster,
  x: number,
  y: number,
  color: Color,
  contiguous = true,
): Rect | null {
  if (!raster.inside(x, y)) return null
  const { width, height, data } = raster
  const target = data[y * width + x]
  if (target === color) return null

  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  const mark = (px: number, py: number) => {
    if (px < x0) x0 = px
    if (px > x1) x1 = px
    if (py < y0) y0 = py
    if (py > y1) y1 = py
  }

  if (!contiguous) {
    for (let i = 0; i < data.length; i++) {
      if (data[i] === target) {
        data[i] = color
        mark(i % width, (i / width) | 0)
      }
    }
  } else {
    const stack = [x, y]
    while (stack.length) {
      const sy = stack.pop()!
      let sx = stack.pop()!
      while (sx > 0 && data[sy * width + sx - 1] === target) sx--
      let above = false
      let below = false
      for (; sx < width && data[sy * width + sx] === target; sx++) {
        data[sy * width + sx] = color
        mark(sx, sy)
        if (sy > 0) {
          const hit = data[(sy - 1) * width + sx] === target
          if (hit && !above) stack.push(sx, sy - 1)
          above = hit
        }
        if (sy < height - 1) {
          const hit = data[(sy + 1) * width + sx] === target
          if (hit && !below) stack.push(sx, sy + 1)
          below = hit
        }
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** Offsets covered by a brush of `size`, centred on the cursor pixel. */
export function brush(size: number, round: boolean): [number, number][] {
  const out: [number, number][] = []
  const start = -((size - 1) >> 1)
  const c = (size - 1) / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!round || size < 3 || (x - c) ** 2 + (y - c) ** 2 <= (size / 2) ** 2)
        out.push([start + x, start + y])
    }
  }
  return out
}

/** Snaps a drag to the nearest multiple of 45 degrees, or to equal sides for shapes. */
export function constrain(x0: number, y0: number, x1: number, y1: number, square: boolean): [number, number] {
  const dx = x1 - x0
  const dy = y1 - y0
  if (square) {
    const d = Math.max(Math.abs(dx), Math.abs(dy))
    return [x0 + Math.sign(dx || 1) * d, y0 + Math.sign(dy || 1) * d]
  }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  const len = Math.hypot(dx, dy)
  return [x0 + Math.round(Math.cos(angle) * len), y0 + Math.round(Math.sin(angle) * len)]
}

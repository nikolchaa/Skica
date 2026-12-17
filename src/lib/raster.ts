import { type Color, TRANSPARENT } from './color'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export class Raster {
  readonly data: Uint32Array<ArrayBuffer>

  constructor(
    readonly width: number,
    readonly height: number,
    data?: Uint32Array<ArrayBuffer>,
  ) {
    this.data = data ?? new Uint32Array(width * height)
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height
  }

  get(x: number, y: number): Color {
    return this.inside(x, y) ? this.data[y * this.width + x] : TRANSPARENT
  }

  set(x: number, y: number, c: Color) {
    if (this.inside(x, y)) this.data[y * this.width + x] = c
  }

  clone() {
    return new Raster(this.width, this.height, this.data.slice())
  }

  read(r: Rect): Uint32Array<ArrayBuffer> {
    const out = new Uint32Array(r.w * r.h)
    for (let y = 0; y < r.h; y++) {
      const start = (r.y + y) * this.width + r.x
      out.set(this.data.subarray(start, start + r.w), y * r.w)
    }
    return out
  }

  write(r: Rect, src: Uint32Array) {
    for (let y = 0; y < r.h; y++) {
      this.data.set(src.subarray(y * r.w, (y + 1) * r.w), (r.y + y) * this.width + r.x)
    }
  }

  /** The smallest rectangle holding every visible pixel. */
  bounds(): Rect | null {
    let x0 = this.width
    let y0 = this.height
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.data[y * this.width + x] >>> 24) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          y1 = y
        }
      }
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
  }

  isEmpty() {
    return !this.data.some((c) => c >>> 24)
  }
}

export function union(a: Rect | null, b: Rect): Rect {
  if (!a) return { ...b }
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

export function clip(r: Rect, width: number, height: number): Rect | null {
  const x = Math.max(0, r.x)
  const y = Math.max(0, r.y)
  const w = Math.min(width, r.x + r.w) - x
  const h = Math.min(height, r.y + r.h) - y
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

/** The rectangle spanned by two corners, both included. */
export function between(x0: number, y0: number, x1: number, y1: number): Rect {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 }
}

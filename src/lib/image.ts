import { alpha, blue, type Color, green, red, rgba } from './color'
import { Raster } from './raster'

/**
 * `src` at a new size. Smooth averages every pixel it covers, the way to shrink
 * a picture; sharp takes the pixel at the middle of each area, the way to undo
 * pixel art that was scaled up.
 */
export function resample(src: Raster, width: number, height: number, smooth: boolean): Raster {
  const out = new Raster(width, height)
  const { width: sw, height: sh, data } = src
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * sh) / height)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / height))
    for (let x = 0; x < width; x++) {
      if (!smooth) {
        const sx = Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / width))
        const sy = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / height))
        out.data[y * width + x] = data[sy * sw + sx]
        continue
      }
      const x0 = Math.floor((x * sw) / width)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / width))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const c = data[sy * sw + sx]
          const ca = c >>> 24
          r += (c & 0xff) * ca
          g += ((c >>> 8) & 0xff) * ca
          b += ((c >>> 16) & 0xff) * ca
          a += ca
        }
      }
      const n = (x1 - x0) * (y1 - y0)
      out.data[y * width + x] = a
        ? rgba(Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round(a / n))
        : 0
    }
  }
  return out
}

/** Pixels at least half covered become solid; the rest become clear. */
export function hardEdges(src: Raster): Raster {
  const out = src.clone()
  for (let i = 0; i < out.data.length; i++) {
    const c = out.data[i]
    out.data[i] = alpha(c) >= 128 ? (c | 0xff000000) >>> 0 : 0
  }
  return out
}

/** Splits the colour box with the widest channel until there are `count` boxes. */
export function medianCut(weighted: [Color, number][], count: number): Color[] {
  type Box = [Color, number][]
  const boxes: Box[] = [weighted]
  const channels = [red, green, blue]
  const spread = (box: Box) => {
    let widest = 0
    let channel = 0
    channels.forEach((f, i) => {
      let lo = 255
      let hi = 0
      for (const [c] of box) {
        const v = f(c)
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
      if (hi - lo > widest) {
        widest = hi - lo
        channel = i
      }
    })
    return { widest, channel }
  }
  while (boxes.length < count) {
    let pick = -1
    let best = 0
    boxes.forEach((box, i) => {
      if (box.length > 1) {
        const { widest } = spread(box)
        if (widest > best) {
          best = widest
          pick = i
        }
      }
    })
    if (pick < 0) break
    const box = boxes[pick]
    const f = channels[spread(box).channel]
    box.sort((a, b) => f(a[0]) - f(b[0]))
    const half = box.reduce((n, [, w]) => n + w, 0) / 2
    let acc = 0
    let cut = 1
    for (; cut < box.length - 1; cut++) {
      acc += box[cut - 1][1]
      if (acc >= half) break
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut))
  }
  return boxes.map((box) => {
    let total = 0
    const sum = [0, 0, 0]
    for (const [c, w] of box) {
      total += w
      channels.forEach((f, i) => (sum[i] += f(c) * w))
    }
    const [r, g, b] = sum.map((v) => Math.round(v / total))
    return rgba(r, g, b)
  })
}

/** The colour of `palette` closest to each colour asked for, remembered. */
export function nearest(palette: Color[]) {
  const cache = new Map<Color, Color>()
  return (c: Color) => {
    const key = (c | 0xff000000) >>> 0
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    let best = palette[0]
    let bestDistance = Infinity
    for (const p of palette) {
      const d = (red(c) - red(p)) ** 2 + (green(c) - green(p)) ** 2 + (blue(c) - blue(p)) ** 2
      if (d < bestDistance) {
        bestDistance = d
        best = p
      }
    }
    cache.set(key, (best | 0xff000000) >>> 0)
    return cache.get(key)!
  }
}

/** Each pixel moved to the closest colour of `palette`, keeping its alpha. */
export function toPalette(src: Raster, palette: Color[]): Raster {
  const out = src.clone()
  if (!palette.length) return out
  const pick = nearest(palette)
  for (let i = 0; i < out.data.length; i++) {
    const c = out.data[i]
    if (alpha(c)) out.data[i] = ((pick(c) & 0xffffff) | (c & 0xff000000)) >>> 0
  }
  return out
}

/** The picture in its `count` most representative colours. */
export function reduceColors(src: Raster, count: number): Raster {
  const counts = new Map<Color, number>()
  for (const c of src.data) {
    if (alpha(c)) {
      const key = (c | 0xff000000) >>> 0
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  if (counts.size <= count) return src.clone()
  return toPalette(src, medianCut([...counts], count))
}

/** Every colour a picture uses, most used first. */
export function colorsOf(src: Raster): Color[] {
  const counts = new Map<Color, number>()
  for (const c of src.data) {
    if (alpha(c) >= 128) {
      const key = (c | 0xff000000) >>> 0
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

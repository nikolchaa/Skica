import { alpha, blue, type Color, green, red } from '../color'

export interface GifOptions {
  width: number
  height: number
  frames: Uint32Array[]
  /** Milliseconds per frame. */
  delays: number[]
  scale?: number
  loop?: boolean
}

/** Pixels at least half opaque are drawn; the rest are left transparent. */
const solid = (c: Color) => alpha(c) >= 128

export function encodeGif({
  width,
  height,
  frames,
  delays,
  scale = 1,
  loop = true,
}: GifOptions): Uint8Array<ArrayBuffer> {
  const out = new ByteWriter()
  const { colors, transparent, lookup } = buildPalette(frames)
  const bits = Math.max(1, Math.ceil(Math.log2(Math.max(2, colors.length))))
  const w = width * scale
  const h = height * scale

  out.text('GIF89a')
  out.u16(w)
  out.u16(h)
  out.byte(0x80 | ((bits - 1) << 4) | (bits - 1))
  out.byte(0)
  out.byte(0)
  for (let i = 0; i < 1 << bits; i++) {
    const c = colors[i] ?? 0
    out.byte(red(c))
    out.byte(green(c))
    out.byte(blue(c))
  }

  if (loop && frames.length > 1) {
    out.bytes([0x21, 0xff, 0x0b])
    out.text('NETSCAPE2.0')
    out.bytes([0x03, 0x01, 0x00, 0x00, 0x00])
  }

  frames.forEach((frame, i) => {
    out.bytes([0x21, 0xf9, 0x04])
    // Disposal 2 clears each frame first, so transparent pixels don't show the one before.
    out.byte(((transparent >= 0 ? 2 : 1) << 2) | (transparent >= 0 ? 1 : 0))
    out.u16(Math.max(2, Math.round((delays[i] ?? 100) / 10)))
    out.byte(Math.max(0, transparent))
    out.byte(0)

    out.byte(0x2c)
    out.u16(0)
    out.u16(0)
    out.u16(w)
    out.u16(h)
    out.byte(0)

    const indices = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = frame[Math.floor(y / scale) * width + Math.floor(x / scale)]
        indices[y * w + x] = solid(c) ? lookup(c) : Math.max(0, transparent)
      }
    }
    lzw(indices, Math.max(2, bits), out)
  })
  out.byte(0x3b)
  return out.finish()
}

function buildPalette(frames: Uint32Array[]) {
  const counts = new Map<Color, number>()
  let hasTransparent = false
  for (const frame of frames) {
    for (const c of frame) {
      if (!solid(c)) {
        hasTransparent = true
        continue
      }
      const opaque = (c | 0xff000000) >>> 0
      counts.set(opaque, (counts.get(opaque) ?? 0) + 1)
    }
  }
  const room = hasTransparent ? 255 : 256
  let colors = [...counts.keys()]
  if (colors.length > room) colors = medianCut([...counts], room)
  if (hasTransparent) colors = [0, ...colors]
  const start = hasTransparent ? 1 : 0
  const exact = new Map(colors.slice(start).map((c, i) => [c, i + start]))
  const cache = new Map<Color, number>()
  const lookup = (c: Color) => {
    const opaque = (c | 0xff000000) >>> 0
    const hit = exact.get(opaque) ?? cache.get(opaque)
    if (hit !== undefined) return hit
    let best = start
    let bestDistance = Infinity
    for (let i = start; i < colors.length; i++) {
      const d =
        (red(c) - red(colors[i])) ** 2 + (green(c) - green(colors[i])) ** 2 + (blue(c) - blue(colors[i])) ** 2
      if (d < bestDistance) {
        bestDistance = d
        best = i
      }
    }
    cache.set(opaque, best)
    return best
  }
  return { colors, transparent: hasTransparent ? 0 : -1, lookup }
}

/** Splits the colour box with the widest channel until there are `count` boxes. */
function medianCut(weighted: [Color, number][], count: number): Color[] {
  type Box = [Color, number][]
  const boxes: Box[] = [weighted]
  const channels = [red, green, blue]
  const spread = (box: Box) => {
    let widest = 0
    let channel = 0
    channels.forEach((f, i) => {
      const values = box.map(([c]) => f(c))
      const range = Math.max(...values) - Math.min(...values)
      if (range > widest) {
        widest = range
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
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0
  })
}

function lzw(indices: Uint8Array, minSize: number, out: ByteWriter) {
  out.byte(minSize)
  const clear = 1 << minSize
  const end = clear + 1
  let size = minSize + 1
  let next = end + 1
  let dict = new Map<number, number>()
  const block: number[] = []
  let acc = 0
  let accBits = 0

  const flush = () => {
    if (!block.length) return
    out.byte(block.length)
    out.bytes(block)
    block.length = 0
  }
  const emit = (code: number) => {
    acc |= code << accBits
    accBits += size
    while (accBits >= 8) {
      block.push(acc & 0xff)
      acc >>>= 8
      accBits -= 8
      if (block.length === 255) flush()
    }
  }

  emit(clear)
  let prefix = indices[0] ?? 0
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const key = (prefix << 8) | k
    const found = dict.get(key)
    if (found !== undefined) {
      prefix = found
      continue
    }
    emit(prefix)
    if (next < 4096) {
      dict.set(key, next++)
      if (next > 1 << size && size < 12) size++
    } else {
      emit(clear)
      dict = new Map()
      size = minSize + 1
      next = end + 1
    }
    prefix = k
  }
  emit(prefix)
  emit(end)
  if (accBits > 0) block.push(acc & 0xff)
  flush()
  out.byte(0)
}

class ByteWriter {
  private buffer: Uint8Array<ArrayBuffer> = new Uint8Array(1 << 16)
  private length = 0

  private room(n: number) {
    if (this.length + n <= this.buffer.length) return
    const grown = new Uint8Array(Math.max(this.buffer.length * 2, this.length + n))
    grown.set(this.buffer.subarray(0, this.length))
    this.buffer = grown
  }

  byte(b: number) {
    this.room(1)
    this.buffer[this.length++] = b
  }

  bytes(list: ArrayLike<number>) {
    this.room(list.length)
    this.buffer.set(list, this.length)
    this.length += list.length
  }

  u16(n: number) {
    this.byte(n & 0xff)
    this.byte((n >> 8) & 0xff)
  }

  text(s: string) {
    for (const ch of s) this.byte(ch.charCodeAt(0))
  }

  finish() {
    return this.buffer.slice(0, this.length)
  }
}

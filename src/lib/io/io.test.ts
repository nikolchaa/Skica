import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseHex, rgba, toHex } from '../color'
import { Editor } from '../editor'
import { Raster } from '../raster'
import { Sprite } from '../sprite'
import { decodeRuns, encodeRuns, fromBase64, toBase64 } from './base64'
import { encodeGif } from './gif'
import { parseLogo, writeLogo } from './hwfetch'
import { parsePalette, writeGpl, writeHex } from './palette'
import { encodePng } from './png'
import { parse, serialize } from './project'
import { crc32, zip } from './zip'

const fedora = readFileSync(new URL('./fedora.fixture.txt', import.meta.url), 'utf8')

describe('runs and base64', () => {
  it('round-trip', () => {
    const pixels = new Uint32Array([0, 0, 0, 5, 5, 0xffffffff, 0, 0])
    expect([...decodeRuns(fromBase64(toBase64(encodeRuns(pixels))), pixels.length)]).toEqual([...pixels])
  })
})

describe('project files', () => {
  it('keep layers, frames, tags, palette and pixels', () => {
    const e = new Editor()
    e.load(new Sprite(8, 6), 'x')
    e.primary = rgba(10, 20, 30)
    e.pointerDown({ x: 2, y: 3, secondary: false, shift: false, alt: false })
    e.pointerUp()
    e.addLayer()
    e.updateLayer(1, { name: 'Ink', opacity: 0.5, visible: false })
    e.addFrame(true)
    e.setDuration(1, 250)
    e.addTag(0, 1)
    e.setMatch(['fedora'])

    const back = parse(serialize(e.sprite))
    expect(back.width).toBe(8)
    expect(back.layers.map((l) => [l.name, l.opacity, l.visible])).toEqual([
      ['Layer 1', 1, true],
      ['Ink', 0.5, false],
    ])
    expect(back.frames.map((f) => f.duration)).toEqual([100, 250])
    expect(back.tags[0]).toMatchObject({ from: 0, to: 1, direction: 'forward' })
    expect(back.match).toEqual(['fedora'])
    expect(back.palette).toEqual(e.sprite.palette)
    expect(back.cel(back.layers[0], back.frames[1])?.get(2, 3)).toBe(rgba(10, 20, 30))
  })

  it('reject other files', () => {
    expect(() => parse('{"format":"other"}')).toThrow(/not a skica/)
  })
})

describe('hwfetch logos', () => {
  it('read a real logo', () => {
    const sprite = parseLogo(fedora)
    expect(sprite.palette.map((c) => toHex(c))).toEqual(['#3c6eb4', '#ffffff'])
    expect(sprite.match).toEqual(['fedora'])
    expect(sprite.height).toBe(fedora.split('\n').filter((l) => /^[.1-9]/.test(l)).length)
  })

  it('write back exactly what they read', () => {
    const sprite = parseLogo(fedora)
    const cel = sprite.cel(sprite.layers[0], sprite.frames[0])!
    const { text } = writeLogo(cel.data, sprite.width, sprite.palette, sprite.match)
    expect(text).toBe(fedora)
  })

  it('refuse more than nine colours', () => {
    const pixels = new Uint32Array(10).map((_, i) => rgba(i * 20, 0, 0))
    expect(() => writeLogo(pixels, 10, [], [])).toThrow(/9 colours/)
  })

  it('keep the palette order so the accent comes first', () => {
    const pixels = new Uint32Array([rgba(0, 0, 255), rgba(255, 0, 0)])
    const { text } = writeLogo(pixels, 2, [rgba(255, 0, 0), rgba(0, 0, 255)], [])
    expect(text).toBe('colors: #ff0000 #0000ff\n\n21\n')
  })
})

/** Just enough of a GIF decoder to check the encoder's output. */
function decodeGif(bytes: Uint8Array) {
  let at = 6
  const u16 = () => bytes[at++] | (bytes[at++] << 8)
  const width = u16()
  const height = u16()
  const packed = bytes[at++]
  at += 2
  const size = 1 << ((packed & 7) + 1)
  const palette: number[] = []
  for (let i = 0; i < size; i++) palette.push(rgba(bytes[at++], bytes[at++], bytes[at++]))
  const frames: { indices: number[]; delay: number; transparent: number }[] = []
  let delay = 0
  let transparent = -1
  while (at < bytes.length) {
    const kind = bytes[at++]
    if (kind === 0x3b) break
    if (kind === 0x21) {
      const label = bytes[at++]
      if (label === 0xf9) {
        at++
        const flags = bytes[at++]
        delay = u16()
        const index = bytes[at++]
        transparent = flags & 1 ? index : -1
      } else {
        while (bytes[at]) at += bytes[at] + 1
      }
      at++
      continue
    }
    at += 8
    at++
    const min = bytes[at++]
    const data: number[] = []
    while (bytes[at]) {
      const n = bytes[at++]
      data.push(...bytes.subarray(at, at + n))
      at += n
    }
    at++
    const clear = 1 << min
    let codeSize = min + 1
    let dict: number[][] = []
    const reset = () => {
      dict = Array.from({ length: clear + 2 }, (_, i) => [i])
      codeSize = min + 1
    }
    reset()
    const indices: number[] = []
    let bit = 0
    let prev: number[] | null = null
    while (bit + codeSize <= data.length * 8) {
      let code = 0
      for (let i = 0; i < codeSize; i++) code |= ((data[(bit + i) >> 3] >> ((bit + i) & 7)) & 1) << i
      bit += codeSize
      if (code === clear) {
        reset()
        prev = null
        continue
      }
      if (code === clear + 1) break
      const entry: number[] = code < dict.length ? dict[code] : [...prev!, prev![0]]
      indices.push(...entry)
      if (prev) dict.push([...prev, entry[0]])
      prev = entry
      if (dict.length === 1 << codeSize && codeSize < 12) codeSize++
    }
    frames.push({ indices, delay, transparent })
  }
  return { width, height, palette, frames }
}

describe('gif', () => {
  it('decodes back to the same pixels', () => {
    const a = rgba(255, 0, 0)
    const b = rgba(0, 0, 255)
    const f1 = new Uint32Array([a, b, 0, a, a, b])
    const f2 = new Uint32Array([b, b, b, 0, 0, a])
    const gif = encodeGif({ width: 3, height: 2, frames: [f1, f2], delays: [100, 250] })
    const back = decodeGif(gif)
    expect([back.width, back.height]).toEqual([3, 2])
    for (const [i, frame] of [f1, f2].entries()) {
      const decoded = back.frames[i]
      const colors = decoded.indices.map((n) => (n === decoded.transparent ? 0 : back.palette[n]))
      expect(colors).toEqual([...frame])
    }
    expect(back.frames.map((f) => f.delay)).toEqual([10, 25])
  })

  it('survives long, noisy images that fill the code table', () => {
    const width = 160
    const height = 120
    let seed = 7
    const noise = new Uint32Array(width * height).map(() => {
      seed = (seed * 1103515245 + 12345) >>> 0
      return rgba(seed & 0xf0, (seed >> 8) & 0xf0, (seed >> 16) & 0xc0)
    })
    const back = decodeGif(encodeGif({ width, height, frames: [noise], delays: [100] }))
    const colors = back.frames[0].indices.map((n) => back.palette[n])
    expect(colors).toEqual([...noise])
  })

  it('scales up', () => {
    const gif = encodeGif({
      width: 1,
      height: 1,
      frames: [new Uint32Array([rgba(1, 2, 3)])],
      delays: [100],
      scale: 4,
    })
    const back = decodeGif(gif)
    expect([back.width, back.height, back.frames[0].indices.length]).toEqual([4, 4, 16])
  })
})

describe('palettes', () => {
  it('read gpl, pal and hex lists', () => {
    expect(parsePalette('GIMP Palette\nName: x\nColumns: 2\n#\n255 0 0\tred\n0 0 255 blue\n')).toEqual([
      rgba(255, 0, 0),
      rgba(0, 0, 255),
    ])
    expect(parsePalette('JASC-PAL\n0100\n2\n1 2 3\n4 5 6\n')).toEqual([rgba(1, 2, 3), rgba(4, 5, 6)])
    expect(parsePalette('ff0000\n#00ff00\n')).toEqual([rgba(255, 0, 0), rgba(0, 255, 0)])
  })

  it('write what they read', () => {
    const colors = [parseHex('#4cc9f0')!, parseHex('#0f1115')!]
    expect(parsePalette(writeGpl(colors, 'skica'))).toEqual(colors)
    expect(parsePalette(writeHex(colors))).toEqual(colors)
  })
})

describe('zip', () => {
  it('checksums and lays out files', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686)
    const out = zip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }])
    expect(new DataView(out.buffer).getUint32(0, true)).toBe(0x04034b50)
    expect(new DataView(out.buffer).getUint32(out.length - 22, true)).toBe(0x06054b50)
  })
})

describe('raster', () => {
  it('finds the bounds of what was drawn', () => {
    const r = new Raster(6, 6)
    r.set(1, 2, rgba(1, 1, 1))
    r.set(4, 3, rgba(1, 1, 1))
    expect(r.bounds()).toEqual({ x: 1, y: 2, w: 4, h: 2 })
    expect(new Raster(2, 2).bounds()).toBeNull()
  })
})

describe('png', () => {
  it('stores every pixel exactly, scaled', async () => {
    const pixels = new Uint32Array([rgba(255, 0, 0), rgba(0, 0, 255, 128), 0, rgba(1, 2, 3, 4)])
    const png = await encodePng(pixels, 2, 2, 3)
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    const view = new DataView(png.buffer)
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([6, 6])

    const idat = 8 + 25
    expect(String.fromCharCode(...png.subarray(idat + 4, idat + 8))).toBe('IDAT')
    const length = view.getUint32(idat)
    const stream = new Blob([png.subarray(idat + 8, idat + 8 + length)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
    const raw = new Uint8Array(await new Response(stream).arrayBuffer())
    expect(raw.length).toBe(6 * (6 * 4 + 1))
    const at = (x: number, y: number) => new DataView(raw.buffer).getUint32(y * 25 + 1 + x * 4, true)
    expect(at(0, 0)).toBe(pixels[0])
    expect(at(5, 2)).toBe(pixels[1])
    expect(at(2, 5)).toBe(pixels[2])
    expect(at(3, 3)).toBe(pixels[3])
  })
})

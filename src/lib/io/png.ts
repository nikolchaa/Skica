import { crc32 } from './zip'

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function chunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** RGBA PNG with every pixel exact, scaled up by whole pixels. */
export async function encodePng(
  pixels: Uint32Array,
  width: number,
  height: number,
  scale = 1,
): Promise<Uint8Array<ArrayBuffer>> {
  const w = width * scale
  const h = height * scale
  const stride = w * 4 + 1
  const raw = new Uint8Array(stride * h)
  const row = new Uint32Array(w)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) row[x] = pixels[y * width + Math.floor(x / scale)]
    const bytes = new Uint8Array(row.buffer)
    for (let r = 0; r < scale; r++) raw.set(bytes, (y * scale + r) * stride + 1)
  }

  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, w)
  view.setUint32(4, h)
  header.set([8, 6, 0, 0, 0], 8)

  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

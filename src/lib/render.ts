import { over } from './color'
import type { Rect } from './raster'
import type { Sprite } from './sprite'

/** Draws every visible layer of a frame into `out`, bottom first. */
export function composite(sprite: Sprite, frameIndex: number, out: Uint32Array, rect?: Rect) {
  const frame = sprite.frames[frameIndex]
  const { width } = sprite
  const r = rect ?? { x: 0, y: 0, w: sprite.width, h: sprite.height }
  for (let y = r.y; y < r.y + r.h; y++) out.fill(0, y * width + r.x, y * width + r.x + r.w)
  if (!frame) return

  for (const layer of sprite.layers) {
    if (!layer.visible || layer.opacity <= 0) continue
    const cel = sprite.cel(layer, frame)
    if (!cel) continue
    const src = cel.data
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let i = y * width + r.x, end = i + r.w; i < end; i++) {
        const c = src[i]
        if (c >>> 24) out[i] = layer.opacity >= 1 && c >>> 24 === 255 ? c : over(out[i], c, layer.opacity)
      }
    }
  }
}

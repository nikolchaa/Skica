/** Packed as 0xAABBGGRR: the byte order of `ImageData` on little-endian machines. */
export type Color = number

export const TRANSPARENT: Color = 0

export function rgba(r: number, g: number, b: number, a = 255): Color {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
}

export const red = (c: Color) => c & 0xff
export const green = (c: Color) => (c >>> 8) & 0xff
export const blue = (c: Color) => (c >>> 16) & 0xff
export const alpha = (c: Color) => c >>> 24

const hex2 = (n: number) => n.toString(16).padStart(2, '0')

export function toHex(c: Color, withAlpha = alpha(c) < 255): string {
  const rgb = `#${hex2(red(c))}${hex2(green(c))}${hex2(blue(c))}`
  return withAlpha ? rgb + hex2(alpha(c)) : rgb
}

export function parseHex(text: string): Color | null {
  let s = text.trim().replace(/^#/, '')
  if (!/^[0-9a-f]+$/i.test(s)) return null
  if (s.length === 3 || s.length === 4) s = [...s].map((d) => d + d).join('')
  if (s.length !== 6 && s.length !== 8) return null
  const n = (i: number) => parseInt(s.slice(i, i + 2), 16)
  return rgba(n(0), n(2), n(4), s.length === 8 ? n(6) : 255)
}

/** `src` drawn over `dst` at `opacity`. */
export function over(dst: Color, src: Color, opacity = 1): Color {
  const sa = (alpha(src) / 255) * opacity
  if (sa <= 0) return dst
  if (sa >= 1) return src
  const da = alpha(dst) / 255
  const out = sa + da * (1 - sa)
  const mix = (s: number, d: number) => Math.round((s * sa + d * da * (1 - sa)) / out)
  return rgba(
    mix(red(src), red(dst)),
    mix(green(src), green(dst)),
    mix(blue(src), blue(dst)),
    Math.round(out * 255),
  )
}

export function fromHsv(h: number, s: number, v: number, a = 255): Color {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
  }
  return rgba(f(5), f(3), f(1), a)
}

export function toHsv(c: Color): { h: number; s: number; v: number } {
  const r = red(c) / 255
  const g = green(c) / 255
  const b = blue(c) / 255
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max }
}

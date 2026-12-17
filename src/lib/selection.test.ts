import { describe, expect, it } from 'vitest'
import { rgba } from './color'
import { combine, fromMask, fullMask, outline, selected, wand } from './selection'

const red = rgba(255, 0, 0)
const blue = rgba(0, 0, 255)

describe('selections', () => {
  it('shrink to the pixels that are set', () => {
    const mask = new Uint8Array(16)
    mask[5] = mask[6] = mask[9] = 1
    const s = fromMask(mask, 4, 4)!
    expect([s.x, s.y, s.w, s.h]).toEqual([1, 1, 2, 2])
    expect([...s.mask!]).toEqual([1, 1, 1, 0])
    expect(selected(s, 2, 2)).toBe(false)
    expect(selected(s, 1, 2)).toBe(true)
    expect(fromMask(new Uint8Array(16), 4, 4)).toBeNull()
  })

  it('drop the mask when the box is full', () => {
    const mask = new Uint8Array(16)
    mask[5] = mask[6] = 1
    expect(fromMask(mask, 4, 4)).toEqual({ x: 1, y: 1, w: 2, h: 1, mask: null })
  })

  it('add, take away and overlap', () => {
    const a = { x: 0, y: 0, w: 2, h: 2 }
    const b = { x: 1, y: 1, w: 2, h: 2 }
    const count = (s: ReturnType<typeof combine>) => fullMask(s, 4, 4).reduce((n, v) => n + v, 0)
    expect(count(combine(a, b, 'add', 4, 4))).toBe(7)
    expect(count(combine(a, b, 'subtract', 4, 4))).toBe(3)
    expect(combine(a, b, 'intersect', 4, 4)).toEqual({ x: 1, y: 1, w: 1, h: 1, mask: null })
    expect(combine(a, b, 'replace', 4, 4)).toBe(b)
  })
})

describe('magic wand', () => {
  const pixels = new Uint32Array([red, red, blue, blue, blue, red, red, blue, red])

  it('takes the connected pixels of one colour', () => {
    const s = wand(pixels, 3, 3, 0, 0, 0, true)!
    expect(fullMask(s, 3, 3).join('')).toBe('110000000')
  })

  it('or every pixel of it', () => {
    const s = wand(pixels, 3, 3, 0, 0, 0, false)!
    expect(fullMask(s, 3, 3).join('')).toBe('110001101')
  })

  it('reaches near colours within the tolerance', () => {
    const near = new Uint32Array([red, rgba(250, 6, 0), blue])
    expect(fullMask(wand(near, 3, 1, 0, 0, 10, true), 3, 1).join('')).toBe('110')
  })
})

describe('outline', () => {
  it('traces a shape with joined edges', () => {
    const mask = new Uint8Array([1, 1, 1, 0])
    const edges = outline({ x: 0, y: 0, w: 2, h: 2, mask })
    const length = edges.reduce((n, [x0, y0, x1, y1]) => n + Math.abs(x1 - x0) + Math.abs(y1 - y0), 0)
    expect(length).toBe(8)
    expect(edges).toContainEqual([0, 0, 2, 0])
  })
})

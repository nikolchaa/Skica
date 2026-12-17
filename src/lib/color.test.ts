import { describe, expect, it } from 'vitest'
import { alpha, fromHsv, over, parseHex, rgba, toHex, toHsv } from './color'

describe('color', () => {
  it('round-trips hex', () => {
    expect(toHex(parseHex('#4cc9f0')!)).toBe('#4cc9f0')
    expect(toHex(parseHex('fff')!)).toBe('#ffffff')
    expect(toHex(parseHex('#11223380')!)).toBe('#11223380')
    expect(parseHex('#12345')).toBeNull()
    expect(parseHex('nope')).toBeNull()
  })

  it('blends with source-over', () => {
    const red = rgba(255, 0, 0)
    expect(over(rgba(0, 0, 255), red)).toBe(red)
    expect(over(red, rgba(0, 0, 255, 0))).toBe(red)
    expect(toHex(over(rgba(0, 0, 0), rgba(255, 255, 255), 0.5))).toBe('#808080')
    expect(alpha(over(0, rgba(10, 20, 30, 128)))).toBe(128)
  })

  it('converts to and from hsv', () => {
    for (const hex of ['#4cc9f0', '#ff3b30', '#000000', '#ffffff', '#7c2f99']) {
      const { h, s, v } = toHsv(parseHex(hex)!)
      expect(toHex(fromHsv(h, s, v))).toBe(hex)
    }
  })
})

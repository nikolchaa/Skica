import { describe, expect, it } from 'vitest'
import { rgba } from './color'
import { colorsOf, hardEdges, reduceColors, resample, toPalette } from './image'
import { Raster } from './raster'

const red = rgba(255, 0, 0)
const blue = rgba(0, 0, 255)
const green = rgba(0, 255, 0)
const white = rgba(255, 255, 255)

const raster = (width: number, height: number, pixels: number[]) =>
  new Raster(width, height, new Uint32Array(pixels))

describe('resample', () => {
  it('averages when shrinking', () => {
    expect([...resample(raster(2, 1, [red, blue]), 1, 1, true).data]).toEqual([rgba(128, 0, 128)])
  })

  it('weighs colour by coverage, so clear pixels only thin it out', () => {
    const half = resample(raster(2, 1, [red, 0]), 1, 1, true)
    expect([...half.data]).toEqual([rgba(255, 0, 0, 128)])
    expect([...hardEdges(half).data]).toEqual([red])
  })

  it('takes back pixel art that was scaled up, exactly', () => {
    const art = raster(2, 2, [red, blue, green, white])
    const big = resample(art, 6, 6, false)
    expect(big.get(5, 5)).toBe(white)
    expect([...resample(big, 2, 2, false).data]).toEqual([...art.data])
  })
})

describe('colours', () => {
  it('reduces to the colours asked for', () => {
    const pixels = Array.from({ length: 64 }, (_, i) => rgba(i * 4, 255 - i * 4, 128))
    const reduced = reduceColors(raster(8, 8, pixels), 4)
    expect(colorsOf(reduced).length).toBeLessThanOrEqual(4)
  })

  it('moves each pixel to the closest palette colour, keeping alpha', () => {
    const out = toPalette(raster(2, 1, [rgba(250, 20, 10), rgba(10, 10, 240, 128)]), [red, blue])
    expect([...out.data]).toEqual([red, rgba(0, 0, 255, 128)])
  })

  it('lists the most used colour first', () => {
    expect(colorsOf(raster(3, 1, [blue, red, red]))).toEqual([red, blue])
  })
})

import { describe, expect, it } from 'vitest'
import { rgba } from './color'
import { brush, constrain, ellipse, floodFill, line, rectangle } from './draw'
import { Raster } from './raster'

const collect = (draw: (plot: (x: number, y: number) => void) => void) => {
  const points = new Set<string>()
  draw((x, y) => points.add(`${x},${y}`))
  return points
}

describe('draw', () => {
  it('draws lines between both ends', () => {
    const points = collect((p) => line(0, 0, 5, 2, p))
    expect(points.has('0,0') && points.has('5,2')).toBe(true)
    expect(points.size).toBe(6)
    expect(collect((p) => line(3, 3, 3, 3, p)).size).toBe(1)
  })

  it('draws rectangle outlines and fills', () => {
    expect(collect((p) => rectangle(0, 0, 3, 2, false, p)).size).toBe(10)
    expect(collect((p) => rectangle(3, 2, 0, 0, true, p)).size).toBe(12)
  })

  it('keeps ellipses inside their box and symmetric', () => {
    for (const [w, h] of [
      [8, 8],
      [7, 4],
      [2, 9],
      [1, 1],
    ]) {
      const points = collect((p) => ellipse(0, 0, w - 1, h - 1, false, p))
      for (const key of points) {
        const [x, y] = key.split(',').map(Number)
        expect(x >= 0 && x < w && y >= 0 && y < h).toBe(true)
        expect(points.has(`${w - 1 - x},${y}`)).toBe(true)
        expect(points.has(`${x},${h - 1 - y}`)).toBe(true)
      }
    }
  })

  it('fills the connected region only', () => {
    const r = new Raster(5, 5)
    const wall = rgba(0, 0, 0)
    for (let y = 0; y < 5; y++) r.set(2, y, wall)
    const changed = floodFill(r, 0, 0, rgba(255, 0, 0))
    expect(changed).toEqual({ x: 0, y: 0, w: 2, h: 5 })
    expect(r.get(4, 4)).toBe(0)
    expect(floodFill(r, 0, 0, rgba(255, 0, 0))).toBeNull()
  })

  it('replaces a colour everywhere when not contiguous', () => {
    const r = new Raster(5, 1)
    r.set(1, 0, rgba(0, 0, 0))
    r.set(3, 0, rgba(0, 0, 0))
    expect(floodFill(r, 0, 0, rgba(1, 2, 3), false)).toEqual({ x: 0, y: 0, w: 5, h: 1 })
    expect(r.get(4, 0)).toBe(rgba(1, 2, 3))
    expect(r.get(3, 0)).toBe(rgba(0, 0, 0))
  })

  it('makes round brushes rounder than square ones', () => {
    expect(brush(1, true)).toEqual([[0, 0]])
    expect(brush(4, false)).toHaveLength(16)
    expect(brush(5, true).length).toBeLessThan(25)
  })

  it('snaps drags to 45 degrees and squares', () => {
    expect(constrain(0, 0, 10, 1, false)).toEqual([10, 0])
    expect(constrain(0, 0, 10, 9, false)).toEqual([10, 10])
    expect(constrain(0, 0, 5, -2, true)).toEqual([5, -5])
  })
})

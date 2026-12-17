import { beforeEach, describe, expect, it } from 'vitest'
import { rgba } from './color'
import { Editor } from './editor'
import { Sprite } from './sprite'

const press = (e: Editor, points: [number, number][], secondary = false) => {
  const [first, ...rest] = points
  e.pointerDown({ x: first[0], y: first[1], secondary, shift: false, alt: false })
  for (const [x, y] of rest) e.pointerMove({ x, y, secondary, shift: false, alt: false })
  e.pointerUp()
}

const pixel = (e: Editor, x: number, y: number) => e.sprite.cel(e.layer, e.frame)?.get(x, y) ?? 0

describe('editor', () => {
  let e: Editor
  beforeEach(() => {
    e = new Editor()
    e.load(new Sprite(16, 16), 'test')
    e.primary = rgba(255, 0, 0)
  })

  it('draws, undoes and redoes a stroke', () => {
    press(e, [
      [1, 1],
      [4, 1],
    ])
    expect(pixel(e, 3, 1)).toBe(rgba(255, 0, 0))
    e.undo()
    expect(pixel(e, 3, 1)).toBe(0)
    e.redo()
    expect(pixel(e, 3, 1)).toBe(rgba(255, 0, 0))
    expect(e.saved).toBe(false)
  })

  it('drops the corners of a pixel-perfect stroke', () => {
    press(e, [
      [0, 0],
      [1, 0],
      [1, 1],
    ])
    expect(pixel(e, 1, 0)).toBe(0)
    e.pixelPerfect = false
    press(e, [
      [5, 5],
      [6, 5],
      [6, 6],
    ])
    expect(pixel(e, 6, 5)).toBe(rgba(255, 0, 0))
  })

  it('mirrors strokes', () => {
    e.mirrorX = true
    press(e, [[2, 3]])
    expect(pixel(e, 13, 3)).toBe(rgba(255, 0, 0))
  })

  it('keeps paint inside the selection', () => {
    e.selection = { x: 0, y: 0, w: 4, h: 4 }
    e.tool = 'fill'
    press(e, [[1, 1]])
    expect(pixel(e, 3, 3)).toBe(rgba(255, 0, 0))
    expect(pixel(e, 4, 4)).toBe(0)
  })

  it('draws shapes on release', () => {
    e.tool = 'rect'
    press(e, [
      [2, 2],
      [5, 5],
    ])
    expect(pixel(e, 2, 5)).toBe(rgba(255, 0, 0))
    expect(pixel(e, 3, 3)).toBe(0)
    expect(e.overlay).toBeNull()
  })

  it('moves the selection and undoes the move', () => {
    press(e, [[1, 1]])
    e.selection = { x: 0, y: 0, w: 3, h: 3 }
    e.tool = 'move'
    press(e, [
      [1, 1],
      [6, 4],
    ])
    expect(pixel(e, 1, 1)).toBe(0)
    expect(pixel(e, 6, 4)).toBe(rgba(255, 0, 0))
    expect(e.selection).toEqual({ x: 5, y: 3, w: 3, h: 3 })
    e.undo()
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    expect(pixel(e, 6, 4)).toBe(0)
  })

  it('refuses to paint on hidden or locked layers', () => {
    e.updateLayer(0, { locked: true })
    press(e, [[1, 1]])
    expect(pixel(e, 1, 1)).toBe(0)
    expect(e.message).toMatch(/locked/)
  })

  it('adds, duplicates and removes layers and frames with undo', () => {
    press(e, [[1, 1]])
    e.duplicateLayer()
    expect(e.sprite.layers).toHaveLength(2)
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    e.addFrame(true)
    expect(e.sprite.frames).toHaveLength(2)
    expect(e.frameIndex).toBe(1)
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    e.removeFrame()
    e.removeLayer()
    expect(e.sprite.layers).toHaveLength(1)
    e.undo()
    e.undo()
    expect(e.sprite.layers).toHaveLength(2)
    expect(e.sprite.frames).toHaveLength(2)
  })

  it('merges a layer down', () => {
    press(e, [[1, 1]])
    e.addLayer()
    e.primary = rgba(0, 0, 255)
    press(e, [[2, 2]])
    e.mergeDown()
    expect(e.sprite.layers).toHaveLength(1)
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    expect(pixel(e, 2, 2)).toBe(rgba(0, 0, 255))
  })

  it('keeps tags in place when frames are added and removed', () => {
    e.addFrame(false)
    e.addFrame(false)
    e.addTag(1, 2)
    e.frameIndex = 0
    e.addFrame(false)
    expect(e.sprite.tags[0]).toMatchObject({ from: 2, to: 3 })
    e.frameIndex = 2
    e.removeFrame()
    expect(e.sprite.tags[0]).toMatchObject({ from: 2, to: 2 })
  })

  it('plays tags forwards, backwards and back and forth', () => {
    for (let i = 0; i < 3; i++) e.addFrame(false)
    e.frameIndex = 0
    expect(e.advance(250)).toBe(50)
    expect(e.frameIndex).toBe(2)
    e.addTag(0, 2)
    e.updateTag(e.sprite.tags[0].id, { direction: 'pingpong' })
    e.frameIndex = 0
    const seen = [e.frameIndex]
    for (let i = 0; i < 5; i++) {
      e.advance(100)
      seen.push(e.frameIndex)
    }
    expect(seen).toEqual([0, 1, 2, 1, 0, 1])
  })

  it('resizes and flips the canvas', () => {
    press(e, [[0, 0]])
    e.resizeCanvas(18, 18, 0.5, 0.5)
    expect(e.sprite.width).toBe(18)
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    e.flip(true, true)
    expect(pixel(e, 16, 1)).toBe(rgba(255, 0, 0))
    e.undo()
    e.undo()
    expect(e.sprite.width).toBe(16)
    expect(pixel(e, 0, 0)).toBe(rgba(255, 0, 0))
  })

  it('copies and pastes', () => {
    press(e, [[1, 1]])
    e.selection = { x: 0, y: 0, w: 2, h: 2 }
    e.copy()
    e.selection = { x: 8, y: 8, w: 2, h: 2 }
    e.paste()
    expect(pixel(e, 9, 9)).toBe(rgba(255, 0, 0))
  })
})

describe('shift-click', () => {
  it('draws a line from where the last stroke ended', () => {
    const e = new Editor()
    e.load(new Sprite(8, 8), 'test')
    e.pixelPerfect = false
    const at = (x: number, y: number, shift = false) => ({
      x: x + 0.5,
      y: y + 0.5,
      secondary: false,
      shift,
      alt: false,
    })
    e.pointerDown(at(1, 1))
    e.pointerUp()
    e.pointerDown(at(5, 1, true))
    e.pointerUp()
    const cel = e.sprite.cel(e.layer, e.frame)!
    for (let x = 1; x <= 5; x++) expect(cel.get(x, 1)).toBe(e.primary)
    expect(cel.get(0, 1)).toBe(0)
    e.undo()
    expect(cel.get(3, 1)).toBe(0)
    expect(cel.get(1, 1)).toBe(e.primary)
  })
})

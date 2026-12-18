import { beforeEach, describe, expect, it } from 'vitest'
import { rgba } from './color'
import { curveAt, DEFAULT_PRESSURE, PRESETS, stampSize } from './pressure'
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
    expect(pixel(e, 6, 4)).toBe(0)
    expect(e.floating?.raster.get(1, 1)).toBe(rgba(255, 0, 0))
    e.apply()
    expect(pixel(e, 6, 4)).toBe(rgba(255, 0, 0))
    expect(e.selection).toMatchObject({ x: 5, y: 3, w: 3, h: 3 })
    e.undo()
    expect(pixel(e, 1, 1)).toBe(rgba(255, 0, 0))
    expect(pixel(e, 6, 4)).toBe(0)
  })

  it('floats what it moves, so moving again keeps what was under it', () => {
    press(e, [[1, 1]])
    e.primary = rgba(0, 0, 255)
    press(e, [[6, 1]])
    e.selection = { x: 1, y: 1, w: 1, h: 1 }
    e.tool = 'move'
    press(e, [
      [1, 1],
      [6, 1],
    ])
    press(e, [
      [6, 1],
      [6, 5],
    ])
    e.apply()
    expect(pixel(e, 6, 1)).toBe(rgba(0, 0, 255))
    expect(pixel(e, 6, 5)).toBe(rgba(255, 0, 0))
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
    expect(pixel(e, 9, 9)).toBe(0)
    e.apply()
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

describe('turning', () => {
  const setup = () => {
    const e = new Editor()
    e.load(new Sprite(4, 4), 'turn')
    const cel = e.sprite.ensureCel(e.layer, e.frame)
    cel.set(1, 1, rgba(255, 0, 0))
    cel.set(2, 1, rgba(0, 0, 255))
    e.selection = { x: 1, y: 1, w: 2, h: 1 }
    return { e, cel }
  }

  it('turns a selection a quarter, left to top', () => {
    const { e, cel } = setup()
    e.turn('cw')
    expect(cel.get(1, 1)).toBe(rgba(255, 0, 0))
    expect(cel.get(1, 2)).toBe(rgba(0, 0, 255))
    expect(cel.get(2, 1)).toBe(0)
    expect(e.selection).toEqual({ x: 1, y: 1, w: 1, h: 2 })
  })

  it('comes back where it started, and undoes', () => {
    const { e, cel } = setup()
    const start = [...cel.data]
    e.turn('cw')
    e.turn('ccw')
    expect([...cel.data]).toEqual(start)
    expect(e.selection).toEqual({ x: 1, y: 1, w: 2, h: 1 })
    for (let i = 0; i < 4; i++) e.turn('cw')
    expect([...cel.data]).toEqual(start)
    e.undo()
    expect([...cel.data]).not.toEqual(start)
  })

  it('flips in place', () => {
    const { e, cel } = setup()
    e.turn('flipH')
    expect(cel.get(1, 1)).toBe(rgba(0, 0, 255))
    expect(cel.get(2, 1)).toBe(rgba(255, 0, 0))
  })

  it('turns the whole sprite, trading width for height', () => {
    const e = new Editor()
    e.load(new Sprite(3, 2), 'turn')
    e.sprite.ensureCel(e.layer, e.frame).set(0, 0, rgba(255, 0, 0))
    e.rotateSprite(true)
    expect([e.sprite.width, e.sprite.height]).toEqual([2, 3])
    expect(e.sprite.cel(e.layer, e.frame)!.get(1, 0)).toBe(rgba(255, 0, 0))
  })
})

describe('cancel', () => {
  it('takes back a stroke that has not ended', () => {
    const e = new Editor()
    e.load(new Sprite(8, 8), 'cancel')
    e.pointerDown({ x: 1.5, y: 1.5, secondary: false, shift: false, alt: false })
    e.pointerMove({ x: 5.5, y: 1.5, secondary: false, shift: false, alt: false })
    e.cancel()
    e.pointerUp()
    expect(e.sprite.cel(e.layer, e.frame)!.isEmpty()).toBe(true)
    expect(e.history.canUndo).toBe(false)
  })
})

describe('free transform', () => {
  const red = rgba(255, 0, 0)
  const at = (x: number, y: number, extra: Partial<{ shift: boolean; alt: boolean }> = {}) => ({
    x,
    y,
    secondary: false,
    shift: false,
    alt: false,
    ...extra,
  })
  const setup = () => {
    const e = new Editor()
    e.load(new Sprite(16, 16), 'transform')
    const cel = e.sprite.ensureCel(e.layer, e.frame)
    for (const [x, y] of [
      [4, 4],
      [5, 4],
      [4, 5],
      [5, 5],
    ])
      cel.set(x, y, red)
    e.selection = { x: 4, y: 4, w: 2, h: 2 }
    e.tool = 'move'
    e.view = { zoom: 40, x: 0, y: 0 }
    return { e, cel }
  }

  it('scales from a corner, the opposite one staying put', () => {
    const { e, cel } = setup()
    e.pointerDown(at(6, 6))
    e.pointerMove(at(8, 8))
    e.pointerUp()
    e.apply()
    for (let y = 4; y < 8; y++) for (let x = 4; x < 8; x++) expect(cel.get(x, y)).toBe(red)
    expect(cel.get(8, 8)).toBe(0)
  })

  it('turns floating pixels, and Esc puts them back', () => {
    const { e, cel } = setup()
    e.pointerDown(at(5, 5))
    e.pointerUp()
    e.turn('cw')
    expect(e.transform?.angle).toBeCloseTo(Math.PI / 2)
    e.cancelTransform()
    expect(cel.get(4, 4)).toBe(red)
    expect(e.selection).toMatchObject({ x: 4, y: 4, w: 2, h: 2 })
    expect(e.history.canUndo).toBe(false)
  })

  it('takes pixels away from the selection with the wand and Alt', () => {
    const { e } = setup()
    e.tool = 'wand'
    e.selection = { x: 0, y: 0, w: 16, h: 16 }
    e.pointerDown(at(4.5, 4.5, { alt: true }))
    e.pointerUp()
    expect(e.selection?.mask?.[4 * 16 + 4]).toBe(0)
    expect(e.selection?.mask?.[0]).toBe(1)
  })
})

describe('tabs', () => {
  it('keep each document to itself, and close to their neighbour', () => {
    const e = new Editor()
    e.pointerDown({ x: 1.5, y: 1.5, secondary: false, shift: false, alt: false })
    e.pointerUp()
    const first = e.sprite
    e.open(new Sprite(8, 8), e.untitled())
    expect(e.name).toBe('Untitled 2')
    expect(e.docs.length).toBe(2)
    expect(e.history.canUndo).toBe(false)
    e.switchTo(0)
    expect(e.sprite).toBe(first)
    expect(e.history.canUndo).toBe(true)
    e.close(0)
    expect(e.docs.length).toBe(1)
    expect(e.name).toBe('Untitled 2')
    e.close(0)
    expect(e.docs.length).toBe(1)
    expect(e.name).toBe('Untitled 1')
  })
})

describe('pen pressure', () => {
  const count = (e: Editor) => {
    const cel = e.sprite.cel(e.layer, e.frame)!
    let n = 0
    for (let y = 0; y < e.sprite.height; y++) for (let x = 0; x < e.sprite.width; x++) if (cel.get(x, y)) n++
    return n
  }
  const dab = (pressure?: number) => {
    const e = new Editor()
    e.set('brushSize', 8)
    e.set('roundBrush', false)
    e.pointerDown({ x: 16.5, y: 16.5, secondary: false, shift: false, alt: false, pressure })
    e.pointerUp()
    return e
  }

  it('grows the brush from one pixel to its size', () => {
    expect(count(dab(0.05))).toBe(1)
    expect(count(dab(0.5))).toBe(16)
    expect(count(dab(1))).toBe(64)
  })

  it('leaves mice, fingers and the switched-off setting at full size', () => {
    expect(count(dab())).toBe(64)
    const e = new Editor()
    e.set('brushSize', 8)
    e.set('roundBrush', false)
    e.set('pressure', false)
    e.pointerDown({ x: 16.5, y: 16.5, secondary: false, shift: false, alt: false, pressure: 0.1 })
    e.pointerUp()
    expect(count(e)).toBe(64)
  })
})

describe('pressure curve', () => {
  it('bends soft and firm around a straight line', () => {
    expect(curveAt(0.5, PRESETS.Linear)).toBeCloseTo(0.5)
    expect(curveAt(0.5, PRESETS.Soft)).toBeGreaterThan(0.6)
    expect(curveAt(0.5, PRESETS.Firm)).toBeLessThan(0.4)
    expect(curveAt(1, PRESETS.Firm)).toBeCloseTo(1)
  })

  it('keeps between the lightest and firmest size, and ignores light touches', () => {
    const s = { ...DEFAULT_PRESSURE, min: 0.5, max: 1, threshold: 0.2 }
    expect(stampSize(0.1, 10, s)).toBe(5)
    expect(stampSize(1, 10, s)).toBe(10)
  })

  it('reaches full size at the full pressure point', () => {
    const s = { ...DEFAULT_PRESSURE, ceiling: 0.8 }
    expect(stampSize(0.8, 10, s)).toBe(10)
    expect(stampSize(0.4, 10, s)).toBe(5)
  })
})

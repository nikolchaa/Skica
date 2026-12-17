import { alpha, type Color, over, parseHex, rgba, TRANSPARENT } from './color'
import { brush, constrain, ellipse, floodFill, line, rectangle } from './draw'
import { type Change, History, patch } from './history'
import { between, clip, Raster, type Rect, union } from './raster'
import { composite } from './render'
import { type Frame, type Layer, newFrame, newLayer, Sprite, type Tag, uid } from './sprite'

export type ToolId =
  'pencil' | 'eraser' | 'fill' | 'line' | 'rect' | 'ellipse' | 'picker' | 'select' | 'move' | 'pan'

/** Where the sprite sits on screen, in CSS pixels. */
export type Turn = 'cw' | 'ccw' | 'half' | 'flipH' | 'flipV'

export interface View {
  zoom: number
  x: number
  y: number
}

export interface Pointer {
  x: number
  y: number
  secondary: boolean
  shift: boolean
  alt: boolean
}

export interface Floating {
  raster: Raster
  x: number
  y: number
}

interface Stroke {
  raster: Raster
  before: Uint32Array<ArrayBuffer>
  rect: Rect | null
  last: [number, number]
  trail: [number, number][]
  color: Color
}

type Drag =
  | { kind: 'shape'; x0: number; y0: number; color: Color }
  | { kind: 'select'; x0: number; y0: number; moved: boolean }
  | {
      kind: 'move'
      x0: number
      y0: number
      from: Floating
      before: Uint32Array<ArrayBuffer>
      raster: Raster
      source: Rect
    }

export const DEFAULT_PALETTE = [
  '#0f1115',
  '#2a2d35',
  '#5b6170',
  '#9aa1b0',
  '#d3d8e1',
  '#ffffff',
  '#3b1a24',
  '#8c2b3b',
  '#e0455a',
  '#ff8f8f',
  '#4a2a12',
  '#a3541f',
  '#f08a3c',
  '#ffc48a',
  '#4d4310',
  '#a89122',
  '#f2d14b',
  '#fff1a6',
  '#123d26',
  '#1f7a46',
  '#3cc46b',
  '#a6f0b4',
  '#0e3a44',
  '#1b7d8f',
  '#4cc9f0',
  '#b4ecff',
  '#1d2152',
  '#3946b0',
  '#6f7dff',
  '#bcc3ff',
  '#3a1748',
  '#7c2f99',
  '#c25ff0',
  '#f0b8ff',
].map((hex) => parseHex(hex)!)

const readFrom = (data: Uint32Array<ArrayBuffer>, width: number, r: Rect) =>
  new Raster(width, data.length / width, data).read(r)

export class Editor {
  sprite = new Sprite(32, 32)
  history = new History()
  tool: ToolId = 'pencil'
  primary: Color = rgba(76, 201, 240)
  secondary: Color = rgba(15, 17, 21)
  brushSize = 1
  roundBrush = true
  pixelPerfect = true
  fillShapes = false
  mirrorX = false
  mirrorY = false
  layerIndex = 0
  frameIndex = 0
  view: View = { zoom: 12, x: 0, y: 0 }
  grid = true
  onion = false
  playing = false
  selection: Rect | null = null
  floating: Floating | null = null
  overlay: Raster | null = null
  hover: [number, number] | null = null
  name = 'untitled'
  saved = true
  clipboard: Raster | null = null
  /** A picture from outside, waiting for its size before it's pasted. */
  incoming: Raster | null = null
  message = ''

  /** Bumped on every change, for the interface to subscribe to. */
  version = 0
  /** Bumped only when the document itself changes. */
  revision = 0
  /** Pixels the canvas has not redrawn yet. */
  private dirty: Rect | 'all' | null = 'all'
  private listeners = new Set<() => void>()
  private stroke: Stroke | null = null
  private drag: Drag | null = null
  private bounce = 1
  /** Where the last pencil stroke ended, for Shift-click lines. */
  private lastPoint: [number, number] | null = null

  constructor() {
    this.sprite.palette = DEFAULT_PALETTE
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(pixels?: Rect | 'all') {
    if (pixels) this.dirty = pixels === 'all' || this.dirty === 'all' ? 'all' : union(this.dirty, pixels)
    this.version++
    for (const listener of this.listeners) listener()
  }

  takeDirty() {
    const dirty = this.dirty
    this.dirty = null
    return dirty
  }

  get layer(): Layer {
    return this.sprite.layers[this.layerIndex]
  }

  get frame(): Frame {
    return this.sprite.frames[this.frameIndex]
  }

  set<K extends keyof this>(key: K, value: this[K]) {
    if (this[key] === value) return
    if (key === 'tool') this.drop()
    this[key] = value
    this.emit(key === 'frameIndex' || key === 'layerIndex' || key === 'onion' ? 'all' : undefined)
  }

  say(message: string) {
    this.message = message
    this.emit()
  }

  // Documents

  load(sprite: Sprite, name: string) {
    this.sprite = sprite
    if (!sprite.palette.length) sprite.palette = DEFAULT_PALETTE
    this.name = name
    this.layerIndex = sprite.layers.length - 1
    this.frameIndex = 0
    this.selection = null
    this.floating = null
    this.overlay = null
    this.playing = false
    this.history.clear()
    this.revision++
    this.saved = true
    this.emit('all')
  }

  private record(change: Change) {
    this.history.push(change)
    this.revision++
  }

  undo() {
    this.drop()
    const change = this.history.undo()
    if (change) this.afterHistory(`Undid ${change.label.toLowerCase()}`)
  }

  redo() {
    const change = this.history.redo()
    if (change) this.afterHistory(`Redid ${change.label.toLowerCase()}`)
  }

  private afterHistory(message: string) {
    this.revision++
    this.layerIndex = Math.min(this.layerIndex, this.sprite.layers.length - 1)
    this.frameIndex = Math.min(this.frameIndex, this.sprite.frames.length - 1)
    this.saved = false
    this.message = message
    this.emit('all')
  }

  /** Runs an edit to layers, frames, tags or the palette as one undoable step. */
  private structural(label: string, edit: () => void) {
    this.drop()
    const before = this.sprite.snapshot()
    const at = [this.layerIndex, this.frameIndex]
    edit()
    const after = this.sprite.snapshot()
    const to = [this.layerIndex, this.frameIndex]
    this.record({
      label,
      undo: () => {
        this.sprite.restore(before)
        ;[this.layerIndex, this.frameIndex] = at
      },
      redo: () => {
        this.sprite.restore(after)
        ;[this.layerIndex, this.frameIndex] = to
      },
    })
    this.saved = false
    this.emit('all')
  }

  // Layers

  addLayer() {
    this.structural('New layer', () => {
      const layers = [...this.sprite.layers]
      layers.splice(this.layerIndex + 1, 0, newLayer(`Layer ${layers.length + 1}`))
      this.sprite.layers = layers
      this.layerIndex++
    })
  }

  duplicateLayer() {
    this.structural('Duplicate layer', () => {
      const source = this.layer
      const copy = { ...source, id: uid(), name: `${source.name} copy` }
      for (const frame of this.sprite.frames)
        this.sprite.setCel(copy, frame, this.sprite.cel(source, frame)?.clone())
      const layers = [...this.sprite.layers]
      layers.splice(this.layerIndex + 1, 0, copy)
      this.sprite.layers = layers
      this.layerIndex++
    })
  }

  removeLayer() {
    if (this.sprite.layers.length < 2) return this.say('A sprite needs at least one layer')
    this.structural('Delete layer', () => {
      this.sprite.layers = this.sprite.layers.filter((_, i) => i !== this.layerIndex)
      this.layerIndex = Math.max(0, this.layerIndex - 1)
    })
  }

  moveLayer(delta: number) {
    const to = this.layerIndex + delta
    if (to < 0 || to >= this.sprite.layers.length) return
    this.structural('Move layer', () => {
      const layers = [...this.sprite.layers]
      ;[layers[this.layerIndex], layers[to]] = [layers[to], layers[this.layerIndex]]
      this.sprite.layers = layers
      this.layerIndex = to
    })
  }

  mergeDown() {
    if (this.layerIndex === 0) return
    this.structural('Merge down', () => {
      const top = this.layer
      const below = this.sprite.layers[this.layerIndex - 1]
      for (const frame of this.sprite.frames) {
        const upper = this.sprite.cel(top, frame)
        if (!upper || !top.visible) continue
        const lower =
          this.sprite.cel(below, frame)?.clone() ?? new Raster(this.sprite.width, this.sprite.height)
        for (let i = 0; i < lower.data.length; i++) {
          if (upper.data[i] >>> 24) lower.data[i] = over(lower.data[i], upper.data[i], top.opacity)
        }
        this.sprite.setCel(below, frame, lower)
      }
      this.sprite.layers = this.sprite.layers.filter((l) => l !== top)
      this.layerIndex--
    })
  }

  updateLayer(index: number, change: Partial<Omit<Layer, 'id'>>) {
    const layer = this.sprite.layers[index]
    if (!layer) return
    this.structural(change.name !== undefined ? 'Rename layer' : 'Layer properties', () => {
      this.sprite.layers = this.sprite.layers.map((l, i) => (i === index ? { ...l, ...change } : l))
    })
  }

  // Frames

  addFrame(duplicate: boolean) {
    this.structural(duplicate ? 'Duplicate frame' : 'New frame', () => {
      const source = this.frame
      const frame = newFrame(source.duration)
      if (duplicate) {
        for (const layer of this.sprite.layers)
          this.sprite.setCel(layer, frame, this.sprite.cel(layer, source)?.clone())
      }
      const frames = [...this.sprite.frames]
      frames.splice(this.frameIndex + 1, 0, frame)
      this.sprite.frames = frames
      this.sprite.tags = this.sprite.tags.map((t) => ({
        ...t,
        from: t.from > this.frameIndex ? t.from + 1 : t.from,
        to: t.to >= this.frameIndex ? t.to + 1 : t.to,
      }))
      this.frameIndex++
    })
  }

  removeFrame() {
    if (this.sprite.frames.length < 2) return this.say('A sprite needs at least one frame')
    this.structural('Delete frame', () => {
      const at = this.frameIndex
      this.sprite.frames = this.sprite.frames.filter((_, i) => i !== at)
      this.sprite.tags = this.sprite.tags
        .map((t) => ({ ...t, from: t.from > at ? t.from - 1 : t.from, to: t.to >= at ? t.to - 1 : t.to }))
        .filter((t) => t.to >= t.from)
      this.frameIndex = Math.min(at, this.sprite.frames.length - 1)
    })
  }

  moveFrame(delta: number) {
    const to = this.frameIndex + delta
    if (to < 0 || to >= this.sprite.frames.length) return
    this.structural('Move frame', () => {
      const frames = [...this.sprite.frames]
      ;[frames[this.frameIndex], frames[to]] = [frames[to], frames[this.frameIndex]]
      this.sprite.frames = frames
      this.frameIndex = to
    })
  }

  setDuration(index: number | 'all', duration: number) {
    const ms = Math.max(10, Math.round(duration))
    this.structural('Frame duration', () => {
      this.sprite.frames = this.sprite.frames.map((f, i) =>
        index === 'all' || i === index ? { ...f, duration: ms } : f,
      )
    })
  }

  // Tags

  addTag(from: number, to: number) {
    this.structural('New tag', () => {
      const tag: Tag = {
        id: uid(),
        name: `Tag ${this.sprite.tags.length + 1}`,
        from,
        to,
        direction: 'forward',
      }
      this.sprite.tags = [...this.sprite.tags, tag]
    })
  }

  updateTag(id: string, change: Partial<Omit<Tag, 'id'>>) {
    this.structural('Tag properties', () => {
      this.sprite.tags = this.sprite.tags.map((t) => (t.id === id ? { ...t, ...change } : t))
    })
  }

  removeTag(id: string) {
    this.structural('Delete tag', () => {
      this.sprite.tags = this.sprite.tags.filter((t) => t.id !== id)
    })
  }

  // Palette

  setPalette(colors: Color[], label = 'Palette') {
    this.structural(label, () => {
      this.sprite.palette = colors
    })
  }

  setMatch(ids: string[]) {
    this.structural('hwfetch match', () => {
      this.sprite.match = ids
    })
  }

  // Canvas

  resizeCanvas(width: number, height: number, anchorX: number, anchorY: number) {
    const dx = Math.round((width - this.sprite.width) * anchorX)
    const dy = Math.round((height - this.sprite.height) * anchorY)
    this.transformCels('Canvas size', width, height, (src, dst) => {
      for (let y = 0; y < src.height; y++) {
        for (let x = 0; x < src.width; x++) dst.set(x + dx, y + dy, src.data[y * src.width + x])
      }
    })
  }

  scaleSprite(factor: number) {
    const width = Math.max(1, Math.round(this.sprite.width * factor))
    const height = Math.max(1, Math.round(this.sprite.height * factor))
    this.transformCels('Scale sprite', width, height, (src, dst) => {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          dst.data[y * width + x] = src.get(
            Math.floor((x * src.width) / width),
            Math.floor((y * src.height) / height),
          )
        }
      }
    })
  }

  flip(horizontal: boolean, wholeSprite: boolean) {
    const { width, height } = this.sprite
    const label = horizontal ? 'Flip horizontally' : 'Flip vertically'
    const one = wholeSprite ? null : this.layer
    this.transformCels(
      label,
      width,
      height,
      (src, dst) => {
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            dst.data[y * width + x] = horizontal ? src.get(width - 1 - x, y) : src.get(x, height - 1 - y)
          }
        }
      },
      one,
    )
  }

  /** Turns the whole sprite a quarter, so its width and height trade places. */
  rotateSprite(clockwise: boolean) {
    const { width, height } = this.sprite
    this.transformCels(clockwise ? 'Rotate clockwise' : 'Rotate anticlockwise', height, width, (src, dst) => {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [nx, ny] = clockwise ? [height - 1 - y, x] : [y, width - 1 - x]
          dst.data[ny * height + nx] = src.data[y * width + x]
        }
      }
    })
  }

  /**
   * Turns or flips the selection, or the whole cel when nothing is selected,
   * about its middle. A quarter turn can reach past the selection; there it
   * lands like a paste, and whatever leaves the canvas is lost.
   */
  turn(kind: Turn) {
    if (!this.canPaint()) return
    this.drop()
    const { width, height } = this.sprite
    const cel = this.sprite.ensureCel(this.layer, this.frame)
    const area = this.selection ?? { x: 0, y: 0, w: width, h: height }
    const src = new Raster(area.w, area.h, cel.read(area))
    const quarter = kind === 'cw' || kind === 'ccw'
    const out = new Raster(quarter ? area.h : area.w, quarter ? area.w : area.h)
    for (let y = 0; y < src.height; y++) {
      for (let x = 0; x < src.width; x++) {
        const [nx, ny] =
          kind === 'cw'
            ? [src.height - 1 - y, x]
            : kind === 'ccw'
              ? [y, src.width - 1 - x]
              : kind === 'half'
                ? [src.width - 1 - x, src.height - 1 - y]
                : kind === 'flipH'
                  ? [src.width - 1 - x, y]
                  : [x, src.height - 1 - y]
        out.data[ny * out.width + nx] = src.data[y * src.width + x]
      }
    }
    // Truncating both ways makes a turn and its reverse land in the same place.
    const target = {
      x: area.x + Math.trunc((area.w - out.width) / 2),
      y: area.y + Math.trunc((area.h - out.height) / 2),
      w: out.width,
      h: out.height,
    }
    const touched = clip(union(area, target), width, height)
    if (!touched) return
    const before = cel.read(touched)
    cel.write(area, new Uint32Array(area.w * area.h))
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const c = out.data[y * out.width + x]
        if (alpha(c)) cel.set(target.x + x, target.y + y, c)
      }
    }
    const labels: Record<Turn, string> = {
      cw: 'Rotate clockwise',
      ccw: 'Rotate anticlockwise',
      half: 'Rotate 180°',
      flipH: 'Flip horizontally',
      flipV: 'Flip vertically',
    }
    this.record(patch(labels[kind], cel, touched, before, cel.read(touched)))
    if (this.selection) this.selection = clip(target, width, height)
    this.saved = false
    this.emit(touched)
  }

  private transformCels(
    label: string,
    width: number,
    height: number,
    draw: (src: Raster, dst: Raster) => void,
    only: Layer | null = null,
  ) {
    this.structural(label, () => {
      const cels: [Layer, Frame, Raster][] = []
      for (const layer of this.sprite.layers) {
        if (only && layer !== only) continue
        for (const frame of this.sprite.frames) {
          const src = this.sprite.cel(layer, frame)
          if (!src) continue
          const dst = new Raster(width, height)
          draw(src, dst)
          cels.push([layer, frame, dst])
        }
      }
      this.sprite.width = width
      this.sprite.height = height
      for (const [layer, frame, cel] of cels) this.sprite.setCel(layer, frame, cel)
    })
    this.selection = null
  }

  // Selection and clipboard

  selectAll() {
    this.drop()
    this.selection = { x: 0, y: 0, w: this.sprite.width, h: this.sprite.height }
    this.emit()
  }

  deselect() {
    this.drop()
    this.selection = null
    this.emit()
  }

  private region(): Rect {
    return this.selection ?? { x: 0, y: 0, w: this.sprite.width, h: this.sprite.height }
  }

  copy() {
    const cel = this.sprite.cel(this.layer, this.frame)
    const r = this.region()
    this.clipboard = new Raster(r.w, r.h, cel ? cel.read(r) : undefined)
    this.say('Copied')
  }

  cut() {
    this.copy()
    this.clearSelection('Cut')
  }

  clearSelection(label = 'Clear') {
    if (!this.canPaint()) return
    const cel = this.sprite.cel(this.layer, this.frame)
    if (!cel) return
    const r = this.region()
    const before = cel.read(r)
    cel.write(r, new Uint32Array(r.w * r.h))
    this.record(patch(label, cel, r, before, cel.read(r)))
    this.saved = false
    this.emit(r)
  }

  paste() {
    const clip = this.clipboard
    if (!clip || !this.canPaint()) return
    const at = this.selection ?? { x: 0, y: 0 }
    const target = placed(at.x, at.y, clip, this.sprite)
    if (!target) return
    const cel = this.sprite.ensureCel(this.layer, this.frame)
    const before = cel.read(target)
    for (let y = 0; y < target.h; y++) {
      for (let x = 0; x < target.w; x++) {
        const c = clip.get(target.x - at.x + x, target.y - at.y + y)
        if (alpha(c)) cel.set(target.x + x, target.y + y, c)
      }
    }
    this.record(patch('Paste', cel, target, before, cel.read(target)))
    this.selection = { x: at.x, y: at.y, w: clip.width, h: clip.height }
    this.tool = 'move'
    this.saved = false
    this.emit(target)
  }

  /** Pastes `raster` with its top left at `x, y`, selected and ready to move. */
  place(raster: Raster, x: number, y: number) {
    this.drop()
    this.clipboard = raster
    this.selection = { x, y, w: raster.width, h: raster.height }
    this.paste()
  }

  // Playback

  /** Moves playback on by `elapsed` milliseconds; returns the time left over. */
  advance(elapsed: number): number {
    let left = elapsed
    for (let guard = 0; guard < 1000; guard++) {
      const duration = this.frame.duration
      if (left < duration) return left
      left -= duration
      this.frameIndex = this.nextFrame()
    }
    return 0
  }

  private nextFrame() {
    const i = this.frameIndex
    const tag = this.sprite.tags.find((t) => i >= t.from && i <= t.to)
    const [from, to] = tag ? [tag.from, tag.to] : [0, this.sprite.frames.length - 1]
    const direction = tag?.direction ?? 'forward'
    if (from === to) return from
    if (direction === 'reverse') return i <= from ? to : i - 1
    if (direction === 'pingpong') {
      if (i + this.bounce > to || i + this.bounce < from) this.bounce = -this.bounce
      return i + this.bounce
    }
    return i >= to ? from : i + 1
  }

  // Tools

  canPaint() {
    const layer = this.layer
    if (!layer.visible) return this.refuse('This layer is hidden')
    if (layer.locked) return this.refuse('This layer is locked')
    return true
  }

  private refuse(message: string) {
    this.say(message)
    return false
  }

  /** Every pixel a brush stroke at `x, y` touches, mirrors included. */
  private points(x: number, y: number, size: number): [number, number][] {
    const out: [number, number][] = []
    const { width, height } = this.sprite
    for (const [dx, dy] of brush(size, this.roundBrush)) {
      const px = x + dx
      const py = y + dy
      out.push([px, py])
      if (this.mirrorX) out.push([width - 1 - px, py])
      if (this.mirrorY) out.push([px, height - 1 - py])
      if (this.mirrorX && this.mirrorY) out.push([width - 1 - px, height - 1 - py])
    }
    return out
  }

  private allowed(x: number, y: number) {
    const s = this.selection
    return !s || (x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)
  }

  private plot(stroke: Stroke, x: number, y: number, color: Color) {
    const raster = stroke.raster
    for (const [px, py] of this.points(x, y, this.brushSize)) {
      if (!raster.inside(px, py) || !this.allowed(px, py)) continue
      raster.set(px, py, color)
      stroke.rect = union(stroke.rect, { x: px, y: py, w: 1, h: 1 })
    }
  }

  /** Pixel-perfect strokes drop the corner pixel of every L a one-pixel line makes. */
  private trim(stroke: Stroke, x: number, y: number) {
    const trail = stroke.trail
    const last = trail[trail.length - 1]
    if (last && last[0] === x && last[1] === y) return
    trail.push([x, y])
    if (trail.length < 3) return
    const [a, b, c] = trail.slice(-3)
    const corner =
      Math.abs(a[0] - c[0]) === 1 &&
      Math.abs(a[1] - c[1]) === 1 &&
      Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1 &&
      Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]) === 1
    if (!corner) return
    const { raster, before } = stroke
    for (const [px, py] of this.points(b[0], b[1], 1)) {
      if (raster.inside(px, py)) raster.set(px, py, before[py * raster.width + px])
    }
    trail.splice(trail.length - 2, 1)
  }

  pointerDown(p: Pointer) {
    const x = Math.floor(p.x)
    const y = Math.floor(p.y)
    const color = p.secondary ? this.secondary : this.primary
    switch (this.tool) {
      case 'pencil':
      case 'eraser': {
        if (!this.canPaint()) return
        const raster = this.sprite.ensureCel(this.layer, this.frame)
        const paint = this.tool === 'eraser' ? TRANSPARENT : color
        const from = p.shift ? this.lastPoint : null
        this.stroke = {
          raster,
          before: raster.data.slice(),
          rect: null,
          last: from ?? [x, y],
          trail: [],
          color: paint,
        }
        if (from) this.segment(this.stroke, x, y)
        else {
          this.plot(this.stroke, x, y, paint)
          if (this.pixelPerfect && this.brushSize === 1) this.trim(this.stroke, x, y)
        }
        this.emit(this.stroke.rect ?? undefined)
        return
      }
      case 'line':
      case 'rect':
      case 'ellipse':
        if (!this.canPaint()) return
        this.drag = { kind: 'shape', x0: x, y0: y, color }
        this.shape(x, y, p.shift)
        return
      case 'fill': {
        if (!this.canPaint()) return
        const cel = this.sprite.ensureCel(this.layer, this.frame)
        const work = cel.clone()
        const changed = floodFill(work, x, y, color, !p.alt)
        if (!changed) return
        const r = this.selection
          ? placed(changed.x, changed.y, changed, this.sprite, this.selection)
          : changed
        if (!r) return
        const before = cel.read(r)
        for (let py = r.y; py < r.y + r.h; py++) {
          for (let px = r.x; px < r.x + r.w; px++) if (this.allowed(px, py)) cel.set(px, py, work.get(px, py))
        }
        this.record(patch('Fill', cel, r, before, cel.read(r)))
        this.saved = false
        this.emit(r)
        return
      }
      case 'picker': {
        const composed = new Uint32Array(this.sprite.width * this.sprite.height)
        composite(this.sprite, this.frameIndex, composed)
        const picked = p.alt
          ? (this.sprite.cel(this.layer, this.frame)?.get(x, y) ?? TRANSPARENT)
          : new Raster(this.sprite.width, this.sprite.height, composed).get(x, y)
        if (p.secondary) this.secondary = picked
        else this.primary = picked
        this.emit()
        return
      }
      case 'select':
        this.drop()
        this.drag = { kind: 'select', x0: x, y0: y, moved: false }
        this.selection = clip(between(x, y, x, y), this.sprite.width, this.sprite.height)
        this.emit()
        return
      case 'move': {
        if (!this.canPaint()) return
        const raster = this.sprite.ensureCel(this.layer, this.frame)
        const source = this.selection ?? raster.bounds()
        if (!source) return
        const before = raster.data.slice()
        const lifted = new Raster(source.w, source.h, raster.read(source))
        raster.write(source, new Uint32Array(source.w * source.h))
        const from = { raster: lifted, x: source.x, y: source.y }
        this.floating = { ...from }
        this.drag = { kind: 'move', x0: x, y0: y, from, before, raster, source }
        this.emit(source)
        return
      }
      case 'pan':
        return
    }
  }

  pointerMove(p: Pointer) {
    const x = Math.floor(p.x)
    const y = Math.floor(p.y)
    const hover = this.hover
    if (!hover || hover[0] !== x || hover[1] !== y) {
      this.hover = [x, y]
      if (!this.stroke && !this.drag) this.emit()
    }

    const stroke = this.stroke
    if (stroke) {
      if (stroke.last[0] === x && stroke.last[1] === y) return
      this.segment(stroke, x, y)
      this.emit(stroke.rect ?? undefined)
      return
    }

    const drag = this.drag
    if (!drag) return
    if (drag.kind === 'shape') this.shape(x, y, p.shift)
    else if (drag.kind === 'select') {
      drag.moved = drag.moved || x !== drag.x0 || y !== drag.y0
      this.selection = clip(between(drag.x0, drag.y0, x, y), this.sprite.width, this.sprite.height)
      this.emit()
    } else if (drag.kind === 'move') {
      this.floating = { raster: drag.from.raster, x: drag.from.x + x - drag.x0, y: drag.from.y + y - drag.y0 }
      if (this.selection) this.selection = { ...this.selection, x: this.floating.x, y: this.floating.y }
      this.emit()
    }
  }

  private segment(stroke: Stroke, x: number, y: number) {
    const [lx, ly] = stroke.last
    const perfect = this.pixelPerfect && this.brushSize === 1
    line(lx, ly, x, y, (px, py) => {
      if (px === lx && py === ly) return
      this.plot(stroke, px, py, stroke.color)
      if (perfect) this.trim(stroke, px, py)
    })
    stroke.last = [x, y]
  }

  /** Takes back a stroke or drag that hasn't ended, as when a second finger lands. */
  cancel() {
    const stroke = this.stroke
    if (stroke) {
      this.stroke = null
      stroke.raster.data.set(stroke.before)
      this.emit('all')
      return
    }
    const drag = this.drag
    if (!drag) return
    this.drag = null
    if (drag.kind === 'shape') this.overlay = null
    if (drag.kind === 'select') this.selection = null
    if (drag.kind === 'move') {
      drag.raster.data.set(drag.before)
      this.floating = null
      if (this.selection) this.selection = { ...drag.source }
    }
    this.emit('all')
  }

  pointerUp() {
    const stroke = this.stroke
    if (stroke) {
      this.stroke = null
      this.lastPoint = stroke.last
      if (stroke.rect) {
        const label = stroke.color === TRANSPARENT ? 'Erase' : 'Draw'
        const before = readFrom(stroke.before, stroke.raster.width, stroke.rect)
        this.record(patch(label, stroke.raster, stroke.rect, before, stroke.raster.read(stroke.rect)))
        this.saved = false
      }
      this.emit()
      return
    }

    const drag = this.drag
    this.drag = null
    if (!drag) return
    if (drag.kind === 'shape') {
      const overlay = this.overlay
      this.overlay = null
      const drawn = overlay?.bounds()
      if (!overlay || !drawn) return this.emit('all')
      const cel = this.sprite.ensureCel(this.layer, this.frame)
      const before = cel.read(drawn)
      for (let y = drawn.y; y < drawn.y + drawn.h; y++) {
        for (let x = drawn.x; x < drawn.x + drawn.w; x++) {
          const c = overlay.get(x, y)
          if (alpha(c)) cel.set(x, y, c)
        }
      }
      this.record(patch(this.tool === 'line' ? 'Line' : 'Shape', cel, drawn, before, cel.read(drawn)))
      this.saved = false
      this.emit(drawn)
    } else if (drag.kind === 'select') {
      if (!drag.moved) this.selection = null
      this.emit()
    } else if (drag.kind === 'move') {
      this.settle(drag)
    }
  }

  private settle(drag: Extract<Drag, { kind: 'move' }>) {
    const floating = this.floating
    this.floating = null
    if (!floating) return
    const { raster, source, before } = drag
    const moved = floating.x !== source.x || floating.y !== source.y
    for (let y = 0; y < floating.raster.height; y++) {
      for (let x = 0; x < floating.raster.width; x++) {
        const c = floating.raster.get(x, y)
        if (alpha(c)) raster.set(floating.x + x, floating.y + y, c)
      }
    }
    if (moved) {
      const target = clip({ ...source, x: floating.x, y: floating.y }, raster.width, raster.height)
      const r = target ? union(source, target) : source
      this.record(patch('Move', raster, r, readFrom(before, raster.width, r), raster.read(r)))
      this.saved = false
    }
    this.emit('all')
  }

  /** Puts down anything still being moved. */
  drop() {
    if (this.drag?.kind === 'move') {
      const drag = this.drag
      this.drag = null
      this.settle(drag)
    }
  }

  private shape(x: number, y: number, constrained: boolean) {
    const drag = this.drag
    if (drag?.kind !== 'shape') return
    const { x0, y0, color } = drag
    const [x1, y1] = constrained ? constrain(x0, y0, x, y, this.tool !== 'line') : [x, y]
    const overlay = new Raster(this.sprite.width, this.sprite.height)
    const plot = (px: number, py: number) => {
      for (const [bx, by] of this.points(px, py, this.tool === 'line' ? this.brushSize : 1)) {
        if (this.allowed(bx, by)) overlay.set(bx, by, color === TRANSPARENT ? 0 : color)
      }
    }
    if (this.tool === 'line') line(x0, y0, x1, y1, plot)
    else if (this.tool === 'rect') rectangle(x0, y0, x1, y1, this.fillShapes, plot)
    else ellipse(x0, y0, x1, y1, this.fillShapes, plot)
    this.overlay = overlay
    this.emit()
  }

  /** The frame as it looks with every visible layer, as RGBA bytes. */
  flatten(frameIndex = this.frameIndex): Uint32Array<ArrayBuffer> {
    const out = new Uint32Array(this.sprite.width * this.sprite.height)
    composite(this.sprite, frameIndex, out)
    return out
  }
}

/** Where a `w × h` block placed at `x, y` lands inside the sprite (and selection). */
function placed(
  x: number,
  y: number,
  size: { width?: number; height?: number; w?: number; h?: number },
  sprite: Sprite,
  within?: Rect,
) {
  const w = size.width ?? size.w ?? 0
  const h = size.height ?? size.h ?? 0
  const r = clip({ x, y, w, h }, sprite.width, sprite.height)
  if (!r || !within) return r
  const x0 = Math.max(r.x, within.x)
  const y0 = Math.max(r.y, within.y)
  const x1 = Math.min(r.x + r.w, within.x + within.w)
  const y1 = Math.min(r.y + r.h, within.y + within.h)
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

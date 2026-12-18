import { alpha, type Color, over, parseHex, rgba, TRANSPARENT } from './color'
import { brush, constrain, ellipse, floodFill, line, rectangle } from './draw'
import { type Change, History, patch } from './history'
import { between, clip, Raster, type Rect, union } from './raster'
import { composite } from './render'
import { DEFAULT_PRESSURE, type PressureSettings, stampSize } from './pressure'
import { combine, fromAlpha, type Mode, selected, type Selection, wand } from './selection'
import { type Frame, type Layer, newFrame, newLayer, Sprite, type Tag, uid } from './sprite'

export type ToolId =
  'pencil' | 'eraser' | 'fill' | 'line' | 'rect' | 'ellipse' | 'picker' | 'select' | 'wand' | 'move' | 'pan'

/** Where lifted pixels sit: their middle, their scale (negative flips) and their turn in radians. */
export interface Placement {
  cx: number
  cy: number
  sx: number
  sy: number
  angle: number
}

/** One open document: everything that belongs to it rather than to the editor. */
export interface Doc {
  id: string
  name: string
  sprite: Sprite
  history: History
  saved: boolean
  selection: Selection | null
  layerIndex: number
  frameIndex: number
  view: View
}

export type Grip = { kind: 'move' } | { kind: 'rotate' } | { kind: 'scale'; ix: number; iy: number }

/** Pixels lifted off a cel to be moved, scaled and turned before they're put down. */
interface Transform extends Placement {
  raster: Raster
  before: Uint32Array<ArrayBuffer>
  source: Raster
  /** Which of `source`'s pixels were selected. */
  mask: Uint8Array | null
  from: Selection
  label: string
}

/** The eight scale handles: corners, then the middles of the sides. */
const HANDLES: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]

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
  /** How hard a pen presses, from 0 to 1; left out for mice and fingers. */
  pressure?: number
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
  | { kind: 'select'; x0: number; y0: number; moved: boolean; base: Selection | null; mode: Mode }
  | { kind: 'transform'; grip: Grip; start: Placement; x0: number; y0: number }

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
  /** Whether a pen's pressure sets the brush size, from one pixel up to `brushSize`. */
  pressure = true
  pressureSettings: PressureSettings = { ...DEFAULT_PRESSURE, curve: [...DEFAULT_PRESSURE.curve] }
  /** The size the brush is stamping at right now, and the pressure it came from after smoothing. */
  private stamp = 1
  private felt = 0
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
  selection: Selection | null = null
  /** The lifted pixels as they'll land, drawn over the canvas until they're put down. */
  floating: Floating | null = null
  transform: Transform | null = null
  selectMode: Mode = 'replace'
  rulers = true
  tileGrid = false
  centre = false
  /** The phone's floating controls around a canvas that fills the window. */
  focus = false
  /** The canvas's size on screen, for fitting the sprite and zooming around its middle. */
  area = { width: 0, height: 0 }
  tolerance = 0
  contiguous = true
  sampleAll = false
  overlay: Raster | null = null
  hover: [number, number] | null = null
  name = 'Untitled 1'
  saved = true
  /** The open documents, as tabs; the one being edited lives in the fields above. */
  docs: Doc[] = []
  current = 0
  /** Which document is being edited, kept across sessions for its backup. */
  docId = uid()
  /** Bumped when tabs open, close, switch or are renamed. */
  tabs = 0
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
    this.docs = [this.capture()]
  }

  // Tabs

  private capture(): Doc {
    return {
      id: this.docId,
      name: this.name,
      sprite: this.sprite,
      history: this.history,
      saved: this.saved,
      selection: this.selection,
      layerIndex: this.layerIndex,
      frameIndex: this.frameIndex,
      view: { ...this.view },
    }
  }

  private show(doc: Doc) {
    this.docId = doc.id
    this.name = doc.name
    this.sprite = doc.sprite
    this.history = doc.history
    this.saved = doc.saved
    this.selection = doc.selection
    this.layerIndex = doc.layerIndex
    this.frameIndex = doc.frameIndex
    this.view = doc.view
    this.floating = null
    this.overlay = null
    this.playing = false
    this.lastPoint = null
    this.tabs++
    this.emit('all')
  }

  /** The first "Untitled N" no open tab is using. */
  untitled() {
    const names = new Set(this.docs.map((d, i) => (i === this.current ? this.name : d.name)))
    let n = 1
    while (names.has(`Untitled ${n}`)) n++
    return `Untitled ${n}`
  }

  /** Whether the tab being edited is still a blank, untouched new one. */
  pristine() {
    return (
      this.saved &&
      !this.history.canUndo &&
      this.sprite.frames.every((f) =>
        this.sprite.layers.every((l) => this.sprite.cel(l, f)?.isEmpty() ?? true),
      )
    )
  }

  /** Opens `sprite` in a tab of its own. */
  open(sprite: Sprite, name: string, id = uid(), saved = true) {
    this.drop()
    this.docs[this.current] = this.capture()
    if (!sprite.palette.length) sprite.palette = DEFAULT_PALETTE
    const doc: Doc = {
      id,
      name,
      sprite,
      history: new History(),
      saved,
      selection: null,
      layerIndex: sprite.layers.length - 1,
      frameIndex: 0,
      view: { zoom: 12, x: 0, y: 0 },
    }
    this.docs = [...this.docs, doc]
    this.current = this.docs.length - 1
    this.show(doc)
  }

  switchTo(index: number) {
    if (index === this.current || !this.docs[index]) return
    this.drop()
    this.docs[this.current] = this.capture()
    this.current = index
    this.show(this.docs[index])
  }

  /** Closes a tab; its backup stays in the browser. The last tab gives way to a blank one. */
  close(index: number) {
    if (!this.docs[index]) return
    const closing = index === this.current
    if (closing) this.drop()
    this.docs[this.current] = this.capture()
    this.docs = this.docs.filter((_, i) => i !== index)
    if (!this.docs.length) {
      const sprite = new Sprite(32, 32)
      sprite.palette = this.sprite.palette
      this.docs = [
        {
          id: uid(),
          name: 'Untitled 1',
          sprite,
          history: new History(),
          saved: true,
          selection: null,
          layerIndex: 0,
          frameIndex: 0,
          view: { zoom: 12, x: 0, y: 0 },
        },
      ]
    }
    if (closing) {
      this.current = Math.min(index, this.docs.length - 1)
      this.show(this.docs[this.current])
      return
    }
    if (index < this.current) this.current--
    this.tabs++
    this.emit()
  }

  rename(name: string) {
    const trimmed = name.trim()
    if (!trimmed || trimmed === this.name) return
    this.name = trimmed
    this.docs[this.current] = this.capture()
    this.tabs++
    this.emit()
  }

  /** Puts back the tabs of an earlier visit. */
  restoreTabs(docs: { id: string; name: string; sprite: Sprite; saved: boolean }[], active: number) {
    if (!docs.length) return
    this.docs = docs.map((d) => ({
      ...d,
      history: new History(),
      selection: null,
      layerIndex: d.sprite.layers.length - 1,
      frameIndex: 0,
      view: { zoom: 12, x: 0, y: 0 },
    }))
    this.current = Math.min(Math.max(0, active), docs.length - 1)
    this.show(this.docs[this.current])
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

  /** Rulers give way to the floating controls of focus mode. */
  get rulersShown() {
    return this.rulers && !this.focus
  }

  set<K extends keyof this>(key: K, value: this[K]) {
    if (this[key] === value) return
    if (key === 'tool' || key === 'frameIndex' || key === 'layerIndex') this.drop()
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
    const t = this.transform
    if (t) {
      if (kind === 'cw') t.angle += Math.PI / 2
      if (kind === 'ccw') t.angle -= Math.PI / 2
      if (kind === 'half') t.angle += Math.PI
      if (kind === 'flipH') t.sx = -t.sx
      if (kind === 'flipV') t.sy = -t.sy
      this.render()
      return
    }
    if (!this.canPaint()) return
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

  // Guides

  addGuide(axis: 'x' | 'y', at: number) {
    this.structural('New guide', () => {
      this.sprite.guides = [...this.sprite.guides, { id: uid(), axis, at }]
    })
  }

  moveGuide(id: string, at: number) {
    this.structural('Move guide', () => {
      this.sprite.guides = this.sprite.guides.map((g) => (g.id === id ? { ...g, at } : g))
    })
  }

  removeGuide(id: string) {
    this.structural('Delete guide', () => {
      this.sprite.guides = this.sprite.guides.filter((g) => g.id !== id)
    })
  }

  clearGuides() {
    if (!this.sprite.guides.length) return
    this.structural('Clear guides', () => {
      this.sprite.guides = []
    })
  }

  setTile(w: number, h: number) {
    this.structural('Tile size', () => {
      this.sprite.tile = { w, h }
    })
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
    const { width, height } = this.sprite
    return (
      clip(this.selection ?? { x: 0, y: 0, w: width, h: height }, width, height) ?? { x: 0, y: 0, w: 0, h: 0 }
    )
  }

  copy() {
    this.drop()
    const cel = this.sprite.cel(this.layer, this.frame)
    const r = this.region()
    const out = new Raster(r.w, r.h, cel ? cel.read(r) : undefined)
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) if (!this.allowed(r.x + x, r.y + y)) out.data[y * r.w + x] = 0
    }
    this.clipboard = out
    this.say('Copied')
  }

  cut() {
    this.copy()
    this.clearSelection('Cut')
  }

  clearSelection(label = 'Clear') {
    if (!this.canPaint()) return
    this.drop()
    const cel = this.sprite.cel(this.layer, this.frame)
    if (!cel) return
    const r = this.region()
    const before = cel.read(r)
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) if (this.allowed(x, y)) cel.set(x, y, 0)
    }
    this.record(patch(label, cel, r, before, cel.read(r)))
    this.saved = false
    this.emit(r)
  }

  /** Pastes as floating pixels, to move, scale or turn before they're put down. */
  paste() {
    const clip = this.clipboard
    if (!clip || !this.canPaint()) return
    this.drop()
    const at = this.selection ?? { x: 0, y: 0 }
    const raster = this.sprite.ensureCel(this.layer, this.frame)
    const from = fromAlpha(clip, at.x, at.y)
    this.transform = {
      raster,
      before: raster.data.slice(),
      source: clip.clone(),
      mask: from.mask ?? null,
      from,
      label: 'Paste',
      cx: at.x + clip.width / 2,
      cy: at.y + clip.height / 2,
      sx: 1,
      sy: 1,
      angle: 0,
    }
    this.tool = 'move'
    this.render()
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
    return !s || selected(s, x, y)
  }

  /** Shift adds to the selection, Alt takes away, both keep the overlap. */
  private modeFor(p: Pointer): Mode {
    if (p.shift && p.alt) return 'intersect'
    if (p.shift) return 'add'
    if (p.alt) return 'subtract'
    return this.selectMode
  }

  // Transforming

  /** Lifts the selection, or everything on the cel, off it as floating pixels. */
  private lift(): boolean {
    const raster = this.sprite.ensureCel(this.layer, this.frame)
    const from = this.selection ?? raster.bounds()
    if (!from || !clip(from, raster.width, raster.height)) return false
    const before = raster.data.slice()
    const source = new Raster(from.w, from.h)
    const mask = new Uint8Array(from.w * from.h)
    for (let y = 0; y < from.h; y++) {
      for (let x = 0; x < from.w; x++) {
        const [cx, cy] = [from.x + x, from.y + y]
        if (!selected(from, cx, cy)) continue
        mask[y * from.w + x] = 1
        if (!raster.inside(cx, cy)) continue
        source.data[y * from.w + x] = raster.get(cx, cy)
        raster.set(cx, cy, 0)
      }
    }
    this.transform = {
      raster,
      before,
      source,
      mask,
      from: { ...from },
      label: 'Transform',
      cx: from.x + from.w / 2,
      cy: from.y + from.h / 2,
      sx: 1,
      sy: 1,
      angle: 0,
    }
    this.render()
    this.emit('all')
    return true
  }

  /** Corners of the transformed box, in canvas pixels: top left, top right, bottom right, bottom left. */
  private corners(t: Placement, w: number, h: number): [number, number][] {
    const cos = Math.cos(t.angle)
    const sin = Math.sin(t.angle)
    return HANDLES.slice(0, 4).map(([ix, iy]) => {
      const lx = (ix * w * t.sx) / 2
      const ly = (iy * h * t.sy) / 2
      return [t.cx + lx * cos - ly * sin, t.cy + lx * sin + ly * cos]
    })
  }

  /** Works out where every pixel lands, nearest pixel first, so pixel art stays crisp. */
  private render() {
    const t = this.transform
    if (!t) return
    const { width: w, height: h } = t.source
    const corners = this.corners(t, w, h)
    const xs = corners.map((c) => c[0])
    const ys = corners.map((c) => c[1])
    const x0 = Math.floor(Math.min(...xs) + 1e-6)
    const y0 = Math.floor(Math.min(...ys) + 1e-6)
    const out = new Raster(
      Math.max(1, Math.ceil(Math.max(...xs) - 1e-6) - x0),
      Math.max(1, Math.ceil(Math.max(...ys) - 1e-6) - y0),
    )
    const mask = new Uint8Array(out.width * out.height)
    const cos = Math.cos(t.angle)
    const sin = Math.sin(t.angle)
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const dx = x0 + x + 0.5 - t.cx
        const dy = y0 + y + 0.5 - t.cy
        const u = Math.floor((dx * cos + dy * sin) / t.sx + w / 2)
        const v = Math.floor((-dx * sin + dy * cos) / t.sy + h / 2)
        if (u < 0 || v < 0 || u >= w || v >= h) continue
        const i = v * w + u
        if (t.mask && !t.mask[i]) continue
        out.data[y * out.width + x] = t.source.data[i]
        mask[y * out.width + x] = 1
      }
    }
    this.floating = { raster: out, x: x0, y: y0 }
    const full = mask.every((v) => v === 1)
    this.selection = { x: x0, y: y0, w: out.width, h: out.height, mask: full ? null : mask }
    this.emit()
  }

  /** The box the move tool works with: the transform's, or the selection's or cel's as they are. */
  box(): (Placement & { w: number; h: number }) | null {
    const t = this.transform
    if (t)
      return { cx: t.cx, cy: t.cy, sx: t.sx, sy: t.sy, angle: t.angle, w: t.source.width, h: t.source.height }
    const r = this.selection ?? this.sprite.cel(this.layer, this.frame)?.bounds()
    if (!r) return null
    return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, sx: 1, sy: 1, angle: 0, w: r.w, h: r.h }
  }

  /** Handles of the box, in canvas pixels, with which way each one pulls. */
  handles(): [number, number, number, number][] {
    const b = this.box()
    if (!b) return []
    const cos = Math.cos(b.angle)
    const sin = Math.sin(b.angle)
    return HANDLES.map(([ix, iy]) => {
      const lx = (ix * b.w * b.sx) / 2
      const ly = (iy * b.h * b.sy) / 2
      return [b.cx + lx * cos - ly * sin, b.cy + lx * sin + ly * cos, ix, iy]
    })
  }

  /** What dragging from `x, y` does: a handle scales, inside moves, outside turns. */
  grip(x: number, y: number): Grip {
    const b = this.box()
    if (!b) return { kind: 'move' }
    const reach = 7 / this.view.zoom
    const dx = x - b.cx
    const dy = y - b.cy
    const lx = dx * Math.cos(b.angle) + dy * Math.sin(b.angle)
    const ly = -dx * Math.sin(b.angle) + dy * Math.cos(b.angle)
    const hw = Math.abs(b.w * b.sx) / 2
    const hh = Math.abs(b.h * b.sy) / 2
    // On a box too small for its handles, the inside moves it.
    if (Math.abs(lx) <= hw && Math.abs(ly) <= hh && Math.min(hw, hh) < 2 * reach) return { kind: 'move' }
    for (const [hx, hy, ix, iy] of this.handles()) {
      if (Math.hypot(x - hx, y - hy) <= reach) return { kind: 'scale', ix, iy }
    }
    const inside = Math.abs(lx) <= hw + reach && Math.abs(ly) <= hh + reach
    return inside ? { kind: 'move' } : { kind: 'rotate' }
  }

  /** Puts the floating pixels down where they are, as one step to undo. */
  apply() {
    const t = this.transform
    if (!t) return
    if (this.drag?.kind === 'transform') this.drag = null
    this.transform = null
    const floating = this.floating
    this.floating = null
    const { raster, before } = t
    if (floating) {
      const f = floating.raster
      for (let y = 0; y < f.height; y++) {
        for (let x = 0; x < f.width; x++) {
          const c = f.data[y * f.width + x]
          if (alpha(c)) raster.set(floating.x + x, floating.y + y, c)
        }
      }
    }
    const landed = floating
      ? { x: floating.x, y: floating.y, w: floating.raster.width, h: floating.raster.height }
      : t.from
    const r = clip(union(clip(t.from, raster.width, raster.height), landed), raster.width, raster.height)
    if (r) {
      const old = readFrom(before, raster.width, r)
      const now = raster.read(r)
      if (old.some((c, i) => c !== now[i])) {
        this.record(patch(t.label, raster, r, old, now))
        this.saved = false
      }
    }
    this.emit('all')
  }

  /** Puts the lifted pixels back where they came from. */
  cancelTransform() {
    const t = this.transform
    if (!t) return
    if (this.drag?.kind === 'transform') this.drag = null
    this.transform = null
    this.floating = null
    t.raster.data.set(t.before)
    this.selection = t.label === 'Paste' ? null : t.from
    this.emit('all')
  }

  private dragTransform(drag: Extract<Drag, { kind: 'transform' }>, p: Pointer) {
    const t = this.transform
    if (!t) return
    const s = drag.start
    const grip = drag.grip
    if (grip.kind === 'move') {
      t.cx = s.cx + Math.round(p.x - drag.x0)
      t.cy = s.cy + Math.round(p.y - drag.y0)
    } else if (grip.kind === 'rotate') {
      const turned = Math.atan2(p.y - s.cy, p.x - s.cx) - Math.atan2(drag.y0 - s.cy, drag.x0 - s.cx)
      const step = Math.PI / 12
      t.angle = p.shift ? Math.round((s.angle + turned) / step) * step : s.angle + turned
    } else {
      const { ix, iy } = grip
      const cos = Math.cos(s.angle)
      const sin = Math.sin(s.angle)
      const dx = p.x - s.cx
      const dy = p.y - s.cy
      const lx = dx * cos + dy * sin
      const ly = -dx * sin + dy * cos
      const { width: w, height: h } = t.source
      const hw = (w * s.sx) / 2
      const hh = (h * s.sy) / 2
      // New full sizes along the box's own axes, from the opposite side or, with Alt, the middle.
      let W = ix ? (p.alt ? 2 * ix * lx : ix * lx + hw) : 2 * hw
      let H = iy ? (p.alt ? 2 * iy * ly : iy * ly + hh) : 2 * hh
      if (p.shift && ix && iy) {
        const fx = W / (2 * hw)
        const fy = H / (2 * hh)
        const f = Math.abs(fx - 1) > Math.abs(fy - 1) ? fx : fy
        W = 2 * hw * f
        H = 2 * hh * f
      }
      W = Math.round(W) || Math.sign(hw)
      H = Math.round(H) || Math.sign(hh)
      const mx = ix && !p.alt ? ix * (W / 2 - hw) : 0
      const my = iy && !p.alt ? iy * (H / 2 - hh) : 0
      t.cx = s.cx + mx * cos - my * sin
      t.cy = s.cy + mx * sin + my * cos
      t.sx = W / w
      t.sy = H / h
    }
    this.render()
  }

  private plot(stroke: Stroke, x: number, y: number, color: Color) {
    const raster = stroke.raster
    for (const [px, py] of this.points(x, y, this.stamp)) {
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

  private press(p: Pointer, start: boolean) {
    if (!this.pressure || p.pressure === undefined || p.pressure <= 0) {
      this.stamp = this.brushSize
      return
    }
    const smoothing = this.pressureSettings.smoothing
    this.felt = start ? p.pressure : this.felt + (p.pressure - this.felt) * (1 - smoothing)
    this.stamp = stampSize(this.felt, this.brushSize, this.pressureSettings)
  }

  pointerDown(p: Pointer) {
    this.press(p, true)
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
      case 'select': {
        this.drop()
        const { width, height } = this.sprite
        const mode = this.modeFor(p)
        const base = this.selection
        this.drag = { kind: 'select', x0: x, y0: y, moved: false, base, mode }
        this.selection = combine(base, clip(between(x, y, x, y), width, height), mode, width, height)
        this.emit()
        return
      }
      case 'wand': {
        this.drop()
        const { width, height } = this.sprite
        const pixels = this.sampleAll
          ? this.flatten()
          : (this.sprite.cel(this.layer, this.frame)?.data ?? new Uint32Array(width * height))
        const picked = wand(pixels, width, height, x, y, this.tolerance, this.contiguous)
        this.selection = combine(this.selection, picked, this.modeFor(p), width, height)
        this.emit()
        return
      }
      case 'move': {
        if (!this.canPaint()) return
        const grip = this.grip(p.x, p.y)
        if (!this.transform && !this.lift()) return
        const t = this.transform!
        const start = { cx: t.cx, cy: t.cy, sx: t.sx, sy: t.sy, angle: t.angle }
        this.drag = { kind: 'transform', grip, start, x0: p.x, y0: p.y }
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
      this.press(p, false)
      this.segment(stroke, x, y)
      this.emit(stroke.rect ?? undefined)
      return
    }

    const drag = this.drag
    if (!drag) return
    if (drag.kind === 'shape') this.shape(x, y, p.shift)
    else if (drag.kind === 'select') {
      const { width, height } = this.sprite
      drag.moved = drag.moved || x !== drag.x0 || y !== drag.y0
      const box = clip(between(drag.x0, drag.y0, x, y), width, height)
      this.selection = combine(drag.base, box, drag.mode, width, height)
      this.emit()
    } else this.dragTransform(drag, p)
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
    if (drag.kind === 'select') this.selection = drag.base
    if (drag.kind === 'transform' && this.transform) {
      Object.assign(this.transform, drag.start)
      this.render()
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
      if (!drag.moved) this.selection = drag.mode === 'replace' ? null : drag.base
      this.emit()
    } else this.emit()
  }

  /** Puts down anything still floating. */
  drop() {
    this.apply()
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

import type { Color } from './color'
import { Raster } from './raster'

let counter = 0
export const uid = () => (++counter).toString(36) + Math.random().toString(36).slice(2, 6)

export interface Layer {
  readonly id: string
  name: string
  visible: boolean
  locked: boolean
  opacity: number
}

export interface Frame {
  readonly id: string
  duration: number
}

export type Direction = 'forward' | 'reverse' | 'pingpong'

export interface Tag {
  readonly id: string
  name: string
  from: number
  to: number
  direction: Direction
}

/** A line across the canvas at a pixel boundary: `x` runs top to bottom, `y` side to side. */
export interface Guide {
  id: string
  axis: 'x' | 'y'
  at: number
}

export interface Snapshot {
  width: number
  height: number
  layers: Layer[]
  frames: Frame[]
  tags: Tag[]
  palette: Color[]
  match: string[]
  guides: Guide[]
  tile: { w: number; h: number }
  cels: Map<string, Raster>
}

export const newLayer = (name: string): Layer => ({
  id: uid(),
  name,
  visible: true,
  locked: false,
  opacity: 1,
})
export const newFrame = (duration = 100): Frame => ({ id: uid(), duration })

/**
 * Layers are listed bottom first. The arrays are replaced rather than edited
 * in place, so the interface can tell what changed by identity.
 */
export class Sprite {
  layers: Layer[] = [newLayer('Layer 1')]
  frames: Frame[] = [newFrame()]
  tags: Tag[] = []
  palette: Color[] = []
  /** os-release IDs hwfetch should pick this logo for. */
  match: string[] = []
  guides: Guide[] = []
  tile = { w: 8, h: 8 }
  private cels = new Map<string, Raster>()

  constructor(
    public width: number,
    public height: number,
  ) {}

  private static key(layer: string, frame: string) {
    return `${layer}:${frame}`
  }

  cel(layer: Layer, frame: Frame): Raster | undefined {
    return this.cels.get(Sprite.key(layer.id, frame.id))
  }

  ensureCel(layer: Layer, frame: Frame): Raster {
    const key = Sprite.key(layer.id, frame.id)
    let cel = this.cels.get(key)
    if (!cel) {
      cel = new Raster(this.width, this.height)
      this.cels.set(key, cel)
    }
    return cel
  }

  setCel(layer: Layer, frame: Frame, raster: Raster | undefined) {
    const key = Sprite.key(layer.id, frame.id)
    if (raster) this.cels.set(key, raster)
    else this.cels.delete(key)
  }

  snapshot(): Snapshot {
    return {
      width: this.width,
      height: this.height,
      layers: this.layers,
      frames: this.frames,
      tags: this.tags,
      palette: this.palette,
      match: this.match,
      guides: this.guides,
      tile: this.tile,
      cels: new Map(this.cels),
    }
  }

  restore(s: Snapshot) {
    this.width = s.width
    this.height = s.height
    this.layers = s.layers
    this.frames = s.frames
    this.tags = s.tags
    this.palette = s.palette
    this.match = s.match
    this.guides = s.guides
    this.tile = s.tile
    this.cels = new Map(s.cels)
  }
}

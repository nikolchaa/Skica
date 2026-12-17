import type { Raster, Rect } from './raster'

export interface Change {
  label: string
  undo(): void
  redo(): void
}

export class History {
  private past: Change[] = []
  private future: Change[] = []

  constructor(private readonly limit = 500) {}

  push(change: Change) {
    this.past.push(change)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }

  undo() {
    const change = this.past.pop()
    if (!change) return undefined
    change.undo()
    this.future.push(change)
    return change
  }

  redo() {
    const change = this.future.pop()
    if (!change) return undefined
    change.redo()
    this.past.push(change)
    return change
  }

  get canUndo() {
    return this.past.length > 0
  }

  get canRedo() {
    return this.future.length > 0
  }

  clear() {
    this.past = []
    this.future = []
  }
}

/** Swaps one rectangle of a raster between two states. */
export function patch(
  label: string,
  raster: Raster,
  rect: Rect,
  before: Uint32Array,
  after: Uint32Array,
): Change {
  return {
    label,
    undo: () => raster.write(rect, before),
    redo: () => raster.write(rect, after),
  }
}

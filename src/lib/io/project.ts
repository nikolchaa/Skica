import { parseHex, toHex } from '../color'
import { Raster } from '../raster'
import { type Direction, newFrame, newLayer, Sprite, uid } from '../sprite'
import { decodeRuns, encodeRuns, fromBase64, toBase64 } from './base64'

export const EXTENSION = '.skica'

interface ProjectFile {
  format: 'skica'
  version: 1
  width: number
  height: number
  palette: string[]
  match?: string[]
  guides?: { axis: 'x' | 'y'; at: number }[]
  tile?: { w: number; h: number }
  layers: { name: string; visible: boolean; locked: boolean; opacity: number }[]
  frames: { duration: number }[]
  tags: { name: string; from: number; to: number; direction: Direction }[]
  cels: { layer: number; frame: number; pixels: string }[]
}

export function serialize(sprite: Sprite): string {
  const file: ProjectFile = {
    format: 'skica',
    version: 1,
    width: sprite.width,
    height: sprite.height,
    palette: sprite.palette.map((c) => toHex(c)),
    match: sprite.match,
    guides: sprite.guides.map(({ axis, at }) => ({ axis, at })),
    tile: sprite.tile,
    layers: sprite.layers.map(({ name, visible, locked, opacity }) => ({ name, visible, locked, opacity })),
    frames: sprite.frames.map(({ duration }) => ({ duration })),
    tags: sprite.tags.map(({ name, from, to, direction }) => ({ name, from, to, direction })),
    cels: [],
  }
  sprite.layers.forEach((layer, l) =>
    sprite.frames.forEach((frame, f) => {
      const cel = sprite.cel(layer, frame)
      if (cel && !cel.isEmpty())
        file.cels.push({ layer: l, frame: f, pixels: toBase64(encodeRuns(cel.data)) })
    }),
  )
  return JSON.stringify(file)
}

export function parse(text: string): Sprite {
  const file = JSON.parse(text) as ProjectFile
  if (file.format !== 'skica') throw new Error('This is not a Skica file')
  if (file.version !== 1) throw new Error(`Skica file version ${file.version} is newer than this editor`)
  if (!(file.width > 0 && file.height > 0)) throw new Error('The file has no canvas size')

  const sprite = new Sprite(file.width, file.height)
  sprite.palette = file.palette.map(parseHex).filter((c) => c !== null)
  sprite.match = file.match ?? []
  sprite.guides = (file.guides ?? []).map((g) => ({ id: uid(), axis: g.axis, at: g.at }))
  if (file.tile) sprite.tile = file.tile
  sprite.layers = file.layers.map((l) => ({
    ...newLayer(l.name),
    visible: l.visible,
    locked: l.locked,
    opacity: l.opacity,
  }))
  sprite.frames = file.frames.map((f) => newFrame(f.duration))
  sprite.tags = file.tags.map((t) => ({ ...t, id: uid() }))
  for (const cel of file.cels) {
    const layer = sprite.layers[cel.layer]
    const frame = sprite.frames[cel.frame]
    if (!layer || !frame) continue
    const pixels = decodeRuns(fromBase64(cel.pixels), file.width * file.height)
    sprite.setCel(layer, frame, new Raster(file.width, file.height, pixels))
  }
  return sprite
}

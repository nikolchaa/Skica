import type { Editor } from './editor'
import { colorsOf } from './image'
import { encodeGif } from './io/gif'
import { parseLogo, writeLogo } from './io/hwfetch'
import { parsePalette, writeGpl, writeHex } from './io/palette'
import { encodePng } from './io/png'
import { EXTENSION, parse, serialize } from './io/project'
import { zip } from './io/zip'
import { Raster } from './raster'
import { Sprite } from './sprite'

interface Writable {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}

interface FileHandle {
  name: string
  createWritable(): Promise<Writable>
}

type SavePicker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<FileHandle>

/** Where Ctrl+S writes once a project has been saved somewhere, where the browser allows it. */
let projectHandle: FileHandle | null = null

const stem = (name: string) => name.replace(/\.[^.]+$/, '')

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function write(handle: FileHandle, blob: Blob) {
  const stream = await handle.createWritable()
  await stream.write(blob)
  await stream.close()
}

/** Saves through the browser's file picker where there is one, and as a download otherwise. */
async function save(
  blob: Blob,
  name: string,
  description: string,
  extension: string,
): Promise<FileHandle | null> {
  const picker = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker
  if (!picker) {
    download(blob, name)
    return null
  }
  try {
    const handle = await picker({
      suggestedName: name,
      types: [{ description, accept: { [blob.type || 'application/octet-stream']: [extension] } }],
    })
    await write(handle, blob)
    return handle
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') throw error
    download(blob, name)
    return null
  }
}

async function attempt(editor: Editor, action: () => Promise<void>) {
  try {
    await action()
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') return
    editor.say(error instanceof Error ? error.message : String(error))
  }
}

export function saveProject(editor: Editor, choose = false) {
  return attempt(editor, async () => {
    const blob = new Blob([serialize(editor.sprite)], { type: 'application/json' })
    const name = stem(editor.name) + EXTENSION
    if (projectHandle && !choose) await write(projectHandle, blob)
    else {
      const handle = await save(blob, name, 'Skica project', EXTENSION)
      if (handle) {
        projectHandle = handle
        editor.name = stem(handle.name)
      }
    }
    editor.saved = true
    editor.say(`Saved ${stem(editor.name) + EXTENSION}`)
  })
}

export const OPENABLE = `${EXTENSION},.png,.gif,.webp,.bmp,.jpg,.jpeg,.txt,.gpl,.pal,.hex`

export function openFile(editor: Editor) {
  return attempt(editor, async () => {
    const file = await pickFile(OPENABLE)
    if (file) await openAny(editor, file)
  })
}

export function openAny(editor: Editor, file: File) {
  return attempt(editor, async () => {
    const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (['.gpl', '.pal', '.hex'].includes(extension)) {
      const colors = parsePalette(await file.text())
      if (!colors.length) throw new Error(`${file.name} has no colours in it`)
      editor.setPalette(colors, 'Load palette')
      editor.say(`Loaded ${colors.length} colours`)
      return
    }
    const picture = file.type.startsWith('image/') ? await imageRaster(file) : null
    // Too big to edit as it is: it can be scaled down first.
    if (picture && (picture.width > 2048 || picture.height > 2048)) {
      editor.set('incoming', picture)
      return
    }
    if (!editor.saved && !confirm(`Open ${file.name} and lose the changes to ${editor.name}?`)) return
    let sprite: Sprite
    if (extension === EXTENSION) sprite = parse(await file.text())
    else if (extension === '.txt') sprite = parseLogo(await file.text())
    else if (picture) sprite = spriteFrom(picture)
    else throw new Error(`Skica can't open ${extension} files`)
    projectHandle = null
    editor.load(sprite, stem(file.name))
    editor.say(`Opened ${file.name}`)
  })
}

/** Pictures this big or smaller can be pasted and scaled down. */
const LARGEST = 8192

export async function imageRaster(file: Blob): Promise<Raster> {
  const bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const { width, height } = bitmap
  if (width > LARGEST || height > LARGEST) {
    bitmap.close()
    throw new Error(`Skica takes pictures up to ${LARGEST} × ${LARGEST} pixels`)
  }
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Raster(width, height, new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer))
}

/** A one-layer sprite of `cel`, with its colours as the palette when there are few. */
export function spriteFrom(cel: Raster): Sprite {
  const sprite = new Sprite(cel.width, cel.height)
  sprite.setCel(sprite.layers[0], sprite.frames[0], cel)
  const used = colorsOf(cel)
  if (used.length <= 64) sprite.palette = used
  return sprite
}

export async function pngBlob(pixels: Uint32Array, width: number, height: number, scale = 1): Promise<Blob> {
  return new Blob([await encodePng(pixels, width, height, scale)], { type: 'image/png' })
}

export interface ExportOptions {
  kind: 'png' | 'gif' | 'sheet' | 'frames'
  scale: number
  columns: number
  json: boolean
  /** Frame range, both ends included. */
  from: number
  to: number
}

export function exportImage(editor: Editor, o: ExportOptions) {
  return attempt(editor, async () => {
    const { width, height } = editor.sprite
    const name = stem(editor.name)
    const range = Array.from({ length: o.to - o.from + 1 }, (_, i) => o.from + i)
    if (o.kind === 'png') {
      const blob = await pngBlob(editor.flatten(), width, height, o.scale)
      await save(blob, `${name}.png`, 'PNG image', '.png')
    } else if (o.kind === 'gif') {
      const gif = encodeGif({
        width,
        height,
        frames: range.map((i) => editor.flatten(i)),
        delays: range.map((i) => editor.sprite.frames[i].duration),
        scale: o.scale,
      })
      await save(new Blob([gif], { type: 'image/gif' }), `${name}.gif`, 'GIF animation', '.gif')
    } else if (o.kind === 'frames') {
      const files = await Promise.all(
        range.map(async (i, n) => ({
          name: `${name}-${String(n + 1).padStart(3, '0')}.png`,
          data: new Uint8Array(
            await (await pngBlob(editor.flatten(i), width, height, o.scale)).arrayBuffer(),
          ),
        })),
      )
      await save(
        new Blob([zip(files)], { type: 'application/zip' }),
        `${name}-frames.zip`,
        'Zip archive',
        '.zip',
      )
    } else {
      const columns = Math.max(1, Math.min(o.columns, range.length))
      const rows = Math.ceil(range.length / columns)
      const sheet = new Raster(width * columns, height * rows)
      range.forEach((i, n) => {
        const frame = new Raster(width, height, editor.flatten(i))
        sheet.write(
          { x: (n % columns) * width, y: Math.floor(n / columns) * height, w: width, h: height },
          frame.data,
        )
      })
      const png = await pngBlob(sheet.data, sheet.width, sheet.height, o.scale)
      if (!o.json) {
        await save(png, `${name}-sheet.png`, 'PNG image', '.png')
        return
      }
      const meta = {
        image: `${name}-sheet.png`,
        size: { w: sheet.width * o.scale, h: sheet.height * o.scale },
        frames: range.map((i, n) => ({
          x: (n % columns) * width * o.scale,
          y: Math.floor(n / columns) * height * o.scale,
          w: width * o.scale,
          h: height * o.scale,
          duration: editor.sprite.frames[i].duration,
        })),
        tags: editor.sprite.tags
          .filter((t) => t.from >= o.from && t.to <= o.to)
          .map(({ name, from, to, direction }) => ({
            name,
            from: from - o.from,
            to: to - o.from,
            direction,
          })),
      }
      const files = [
        { name: meta.image, data: new Uint8Array(await png.arrayBuffer()) },
        { name: `${name}-sheet.json`, data: new TextEncoder().encode(JSON.stringify(meta, null, 2) + '\n') },
      ]
      await save(
        new Blob([zip(files)], { type: 'application/zip' }),
        `${name}-sheet.zip`,
        'Zip archive',
        '.zip',
      )
    }
    editor.say('Exported')
  })
}

export function logoText(editor: Editor) {
  const { width } = editor.sprite
  return writeLogo(editor.flatten(), width, editor.sprite.palette, editor.sprite.match)
}

export function exportLogo(editor: Editor) {
  return attempt(editor, async () => {
    const { text } = logoText(editor)
    await save(new Blob([text], { type: 'text/plain' }), `${stem(editor.name)}.txt`, 'hwfetch logo', '.txt')
    editor.say('Exported the hwfetch logo')
  })
}

export function exportPalette(editor: Editor, format: 'gpl' | 'hex') {
  return attempt(editor, async () => {
    const colors = editor.sprite.palette
    const text = format === 'gpl' ? writeGpl(colors, stem(editor.name)) : writeHex(colors)
    await save(
      new Blob([text], { type: 'text/plain' }),
      `${stem(editor.name)}.${format}`,
      'Palette',
      `.${format}`,
    )
  })
}

/** Puts the copied pixels on the system clipboard too, so other apps can paste them. */
export function shareClipboard(editor: Editor) {
  const r = editor.clipboard
  if (!r || typeof ClipboardItem === 'undefined') return
  const png = pngBlob(r.data, r.width, r.height)
  navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).catch(() => {})
}

/** Pastes an image from another app, or else what was last copied here. */
/** Pastes an image from another app, or else what was last copied here. A
 * picture bigger than the canvas waits for a size first. */
export async function pasteEvent(editor: Editor, data: DataTransfer | null) {
  const image = [...(data?.files ?? [])].find((f) => f.type.startsWith('image/'))
  if (image) {
    await attempt(editor, async () => {
      const picture = await imageRaster(image)
      const { width, height } = editor.sprite
      if (picture.width > width || picture.height > height) editor.set('incoming', picture)
      else {
        editor.clipboard = picture
        editor.paste()
      }
    })
  } else if (editor.clipboard) editor.paste()
}

/** The picture on the system clipboard, sized in the paste dialog whatever its size. */
export function pasteImage(editor: Editor) {
  return attempt(editor, async () => {
    let items: ClipboardItems
    try {
      items = await navigator.clipboard.read()
    } catch {
      editor.say('The browser kept the clipboard from Skica; press Ctrl+V instead')
      return
    }
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'))
      if (type) {
        editor.set('incoming', await imageRaster(await item.getType(type)))
        return
      }
    }
    editor.say('There’s no picture on the clipboard')
  })
}

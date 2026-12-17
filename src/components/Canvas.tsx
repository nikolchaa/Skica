import { useEffect, useRef } from 'react'
import { brush } from '@/lib/draw'
import { clip, type Raster } from '@/lib/raster'
import { composite } from '@/lib/render'
import { editor } from '@/lib/store'

const ZOOMS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128]

/** The canvas area's size in CSS pixels, for zooming from menus and keys. */
export const viewport = { width: 0, height: 0 }

export function fitView(viewWidth: number, viewHeight: number) {
  const { width, height } = editor.sprite
  const zoom = Math.max(
    1,
    Math.min(64, Math.floor(Math.min((viewWidth * 0.85) / width, (viewHeight * 0.85) / height))),
  )
  return {
    zoom,
    x: Math.round((viewWidth - width * zoom) / 2),
    y: Math.round((viewHeight - height * zoom) / 2),
  }
}

/** Zooms one step in or out, keeping the point under `cx, cy` still. */
export function zoomAt(direction: 1 | -1, cx: number, cy: number) {
  const { zoom, x, y } = editor.view
  const next =
    direction > 0
      ? (ZOOMS.find((z) => z > zoom) ?? zoom)
      : ([...ZOOMS].reverse().find((z) => z < zoom) ?? zoom)
  if (next === zoom) return
  editor.set('view', { zoom: next, x: cx - ((cx - x) * next) / zoom, y: cy - ((cy - y) * next) / zoom })
}

function paint(target: OffscreenCanvas, raster: Raster) {
  if (target.width !== raster.width || target.height !== raster.height) {
    target.width = raster.width
    target.height = raster.height
  }
  const bytes = new Uint8ClampedArray(raster.data.buffer, raster.data.byteOffset, raster.data.byteLength)
  target.getContext('2d')!.putImageData(new ImageData(bytes, raster.width, raster.height), 0, 0)
}

export function Canvas() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const art = new OffscreenCanvas(1, 1)
    const artCtx = art.getContext('2d')!
    const scratch = new OffscreenCanvas(1, 1)
    const onion = new OffscreenCanvas(1, 1)
    let image: ImageData | null = null
    let pixels = new Uint32Array(0)
    let raf = 0
    let ants = 0
    let width = 0
    let height = 0
    let fittedFor: unknown = null
    let space = false
    let pan: { x: number; y: number; vx: number; vy: number } | null = null
    let wheel = 0
    let pattern: CanvasPattern | null = null
    let patternCell = 0

    const checker = (cell: number) => {
      if (pattern && patternCell === cell) return pattern
      const tile = new OffscreenCanvas(cell * 2, cell * 2)
      const t = tile.getContext('2d')!
      t.fillStyle = '#2a2e36'
      t.fillRect(0, 0, cell * 2, cell * 2)
      t.fillStyle = '#1f2228'
      t.fillRect(0, 0, cell, cell)
      t.fillRect(cell, cell, cell, cell)
      pattern = ctx.createPattern(tile, 'repeat')!
      patternCell = cell
      return pattern
    }

    const draw = () => {
      raf = 0
      const e = editor
      const s = e.sprite
      if (!width) return
      if (fittedFor !== s) {
        fittedFor = s
        e.view = fitView(width, height)
      }

      let full = false
      if (!image || image.width !== s.width || image.height !== s.height) {
        art.width = s.width
        art.height = s.height
        image = artCtx.createImageData(s.width, s.height)
        pixels = new Uint32Array(image.data.buffer)
        full = true
      }
      const dirty = e.takeDirty()
      if (full || dirty) {
        const r = full || dirty === 'all' || !dirty ? null : clip(dirty, s.width, s.height)
        if (r) {
          composite(s, e.frameIndex, pixels, r)
          artCtx.putImageData(image, 0, 0, r.x, r.y, r.w, r.h)
        } else if (full || dirty === 'all') {
          composite(s, e.frameIndex, pixels)
          artCtx.putImageData(image, 0, 0)
        }
      }

      const dpr = window.devicePixelRatio || 1
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.fillStyle = '#0a0b0e'
      ctx.fillRect(0, 0, width, height)

      const { zoom, x, y } = e.view
      const w = s.width * zoom
      const h = s.height * zoom

      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.translate(x, y)
      ctx.fillStyle = checker(Math.max(4, Math.min(16, zoom * 2)))
      ctx.fillRect(0, 0, w, h)
      ctx.translate(-x, -y)

      if (e.onion && !e.playing) {
        const buffer = new Uint32Array(s.width * s.height)
        for (const [offset, tint] of [
          [-1, 'rgba(255, 95, 95, 0.32)'],
          [1, 'rgba(95, 220, 140, 0.32)'],
        ] as const) {
          const i = e.frameIndex + offset
          if (i < 0 || i >= s.frames.length) continue
          composite(s, i, buffer)
          onion.width = s.width
          onion.height = s.height
          const octx = onion.getContext('2d')!
          octx.putImageData(
            new ImageData(new Uint8ClampedArray(buffer.buffer.slice(0)), s.width, s.height),
            0,
            0,
          )
          octx.globalCompositeOperation = 'source-atop'
          octx.fillStyle = tint
          octx.fillRect(0, 0, s.width, s.height)
          octx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = 0.45
          ctx.drawImage(onion, x, y, w, h)
          ctx.globalAlpha = 1
        }
      }

      ctx.drawImage(art, x, y, w, h)
      if (e.overlay) {
        paint(scratch, e.overlay)
        ctx.drawImage(scratch, x, y, w, h)
      }
      if (e.floating) {
        const f = e.floating
        paint(scratch, f.raster)
        ctx.drawImage(scratch, x + f.x * zoom, y + f.y * zoom, f.raster.width * zoom, f.raster.height * zoom)
      }

      if (e.grid && zoom >= 6) {
        ctx.beginPath()
        for (let gx = 1; gx < s.width; gx++) {
          ctx.moveTo(Math.round(x + gx * zoom) + 0.5, y)
          ctx.lineTo(Math.round(x + gx * zoom) + 0.5, y + h)
        }
        for (let gy = 1; gy < s.height; gy++) {
          ctx.moveTo(x, Math.round(y + gy * zoom) + 0.5)
          ctx.lineTo(x + w, Math.round(y + gy * zoom) + 0.5)
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)'
        ctx.lineWidth = 1
        ctx.stroke()
      }
      ctx.restore()

      ctx.strokeStyle = '#2f3440'
      ctx.strokeRect(Math.round(x) - 0.5, Math.round(y) - 0.5, w + 1, h + 1)

      const sel = e.selection
      if (sel) {
        const rx = Math.round(x + sel.x * zoom) + 0.5
        const ry = Math.round(y + sel.y * zoom) + 0.5
        ctx.lineWidth = 1
        ctx.setLineDash([4, 4])
        ctx.strokeStyle = '#0a0b0e'
        ctx.lineDashOffset = -ants
        ctx.strokeRect(rx, ry, sel.w * zoom - 1, sel.h * zoom - 1)
        ctx.strokeStyle = '#ffffff'
        ctx.lineDashOffset = 4 - ants
        ctx.strokeRect(rx, ry, sel.w * zoom - 1, sel.h * zoom - 1)
        ctx.setLineDash([])
      }

      const hover = e.hover
      if (hover && !pan && !space && ['pencil', 'eraser', 'line'].includes(e.tool)) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (const [dx, dy] of brush(e.brushSize, e.roundBrush)) {
          ctx.rect(
            Math.round(x + (hover[0] + dx) * zoom) + 0.5,
            Math.round(y + (hover[1] + dy) * zoom) + 0.5,
            zoom - 1,
            zoom - 1,
          )
        }
        ctx.stroke()
      }

      canvas.style.cursor =
        pan || space || e.tool === 'pan'
          ? pan
            ? 'grabbing'
            : 'grab'
          : e.tool === 'move'
            ? 'move'
            : 'crosshair'
    }

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    const unsubscribe = editor.subscribe(schedule)

    const resize = new ResizeObserver(() => {
      const rect = wrap.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const first = !width
      width = rect.width
      height = rect.height
      viewport.width = width
      viewport.height = height
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      if (first) fittedFor = null
      schedule()
    })
    resize.observe(wrap)

    const antsTimer = setInterval(() => {
      if (!editor.selection) return
      ants = (ants + 1) % 8
      schedule()
    }, 120)

    const local = (ev: PointerEvent | WheelEvent) => {
      const rect = canvas.getBoundingClientRect()
      return [ev.clientX - rect.left, ev.clientY - rect.top] as const
    }
    const spriteAt = (ev: PointerEvent) => {
      const [mx, my] = local(ev)
      const { zoom, x, y } = editor.view
      return {
        x: (mx - x) / zoom,
        y: (my - y) / zoom,
        // A pen's side button counts as the right button.
        secondary: ev.button === 2 || (ev.pointerType === 'pen' && (ev.buttons & 2) !== 0),
        shift: ev.shiftKey,
        alt: ev.altKey,
      }
    }

    // Two fingers pinch and pan; the stroke the first one started is taken back.
    // Once a pen has drawn, a single finger pans too, so a resting palm can't draw.
    const fingers = new Map<number, [number, number]>()
    let pen = false
    let pinch: { distance: number; mid: [number, number]; zoom: number; x: number; y: number } | null = null
    const span = () => {
      const [[ax, ay], [bx, by]] = [...fingers.values()]
      const rect = canvas.getBoundingClientRect()
      return {
        distance: Math.max(1, Math.hypot(bx - ax, by - ay)),
        mid: [(ax + bx) / 2 - rect.left, (ay + by) / 2 - rect.top] as [number, number],
      }
    }

    const down = (ev: PointerEvent) => {
      try {
        canvas.setPointerCapture(ev.pointerId)
      } catch {
        // Not a pointer the browser is tracking.
      }
      if (ev.pointerType === 'pen') pen = true
      if (ev.pointerType === 'touch') {
        fingers.set(ev.pointerId, [ev.clientX, ev.clientY])
        if (fingers.size >= 2) {
          if (!pinch) {
            editor.cancel()
            pan = null
            pinch = { ...span(), ...editor.view }
          }
          return
        }
        if (pen) {
          pan = { x: ev.clientX, y: ev.clientY, vx: editor.view.x, vy: editor.view.y }
          return
        }
      }
      if (ev.button === 1 || space || editor.tool === 'pan') {
        pan = { x: ev.clientX, y: ev.clientY, vx: editor.view.x, vy: editor.view.y }
        schedule()
        return
      }
      if (ev.button !== 0 && ev.button !== 2) return
      editor.pointerDown(spriteAt(ev))
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch' && fingers.has(ev.pointerId)) {
        fingers.set(ev.pointerId, [ev.clientX, ev.clientY])
        if (pinch && fingers.size >= 2) {
          const { distance, mid } = span()
          const zoom = Math.min(128, Math.max(1, Math.round((pinch.zoom * distance) / pinch.distance)))
          const sx = (pinch.mid[0] - pinch.x) / pinch.zoom
          const sy = (pinch.mid[1] - pinch.y) / pinch.zoom
          editor.set('view', { zoom, x: mid[0] - sx * zoom, y: mid[1] - sy * zoom })
          return
        }
      }
      if (pinch) return
      if (pan) {
        editor.set('view', { ...editor.view, x: pan.vx + ev.clientX - pan.x, y: pan.vy + ev.clientY - pan.y })
        return
      }
      const p = spriteAt(ev)
      editor.pointerMove({ ...p, secondary: (ev.buttons & 2) !== 0 })
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') {
        fingers.delete(ev.pointerId)
        if (pinch) {
          if (fingers.size === 0) pinch = null
          return
        }
      }
      if (pan) {
        pan = null
        schedule()
        return
      }
      editor.pointerUp()
    }
    const leave = () => {
      if (editor.hover && !pan) {
        editor.hover = null
        schedule()
      }
    }
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault()
      if (ev.shiftKey) {
        editor.set('view', { ...editor.view, x: editor.view.x - ev.deltaY - ev.deltaX })
        return
      }
      wheel += ev.deltaMode === 1 ? ev.deltaY * 40 : ev.deltaY
      if (Math.abs(wheel) < 40) return
      const [mx, my] = local(ev)
      zoomAt(wheel < 0 ? 1 : -1, mx, my)
      wheel = 0
    }
    const key = (ev: KeyboardEvent) => {
      if (ev.code !== 'Space' || (ev.target as HTMLElement).closest('input, textarea, select')) return
      ev.preventDefault()
      space = ev.type === 'keydown'
      schedule()
    }
    const noMenu = (ev: Event) => ev.preventDefault()

    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('contextmenu', noMenu)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)

    return () => {
      unsubscribe()
      resize.disconnect()
      clearInterval(antsTimer)
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', noMenu)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
    }
  }, [])

  return (
    <div ref={wrapRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 touch-none" />
    </div>
  )
}

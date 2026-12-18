import { useEffect, useRef } from 'react'
import { brush } from '@/lib/draw'
import type { Grip } from '@/lib/editor'
import { clip, type Raster } from '@/lib/raster'
import { outline, type Selection } from '@/lib/selection'
import { composite } from '@/lib/render'
import { editor } from '@/lib/store'

// Below 100%, steps that keep whole pixels of the sprite on whole screen pixels where they can.
const ZOOMS = [
  1 / 16,
  1 / 12,
  1 / 8,
  1 / 6,
  1 / 4,
  1 / 3,
  1 / 2,
  2 / 3,
  1,
  2,
  3,
  4,
  5,
  6,
  8,
  10,
  12,
  16,
  20,
  24,
  32,
  40,
  48,
  64,
  96,
  128,
]
const MIN_ZOOM = ZOOMS[0]
const MAX_ZOOM = ZOOMS[ZOOMS.length - 1]

/** The canvas area's size in CSS pixels, for zooming from menus and keys. */
export function fitView(viewWidth: number, viewHeight: number) {
  const { width, height } = editor.sprite
  const fit = Math.min((viewWidth * 0.85) / width, (viewHeight * 0.85) / height)
  // Big sprites zoom out below 100% to the largest step that still fits.
  const zoom =
    fit >= 1 ? Math.min(64, Math.floor(fit)) : ([...ZOOMS].reverse().find((z) => z <= fit) ?? MIN_ZOOM)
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

const RULER = 18

// Shared by every canvas a layout puts up, so switching layouts keeps the zoom and the sprite where it was.
const fitted = new WeakSet<object>()
let origin: { x: number; y: number } | null = null

const ROTATE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><path d='M6 14a7 7 0 1 1 3 5' fill='none' stroke='white' stroke-width='4'/><path d='M6 14a7 7 0 1 1 3 5' fill='none' stroke='black' stroke-width='2'/><path d='M2 12l4 3 3-4' fill='none' stroke='black' stroke-width='2'/></svg>\") 12 12, alias"

/** A resize arrow pointing the way a handle pulls, turned with the box. */
function cursorFor(grip: Grip, angle: number) {
  if (grip.kind === 'move') return 'move'
  if (grip.kind === 'rotate') return ROTATE
  const turn = Math.atan2(grip.iy, grip.ix) + angle
  const step = ((Math.round(turn / (Math.PI / 4)) % 4) + 4) % 4
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][step]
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
    let space = false
    let pan: { x: number; y: number; vx: number; vy: number } | null = null
    let wheel = 0
    // A guide being dragged out of a ruler or along it; `id` once it exists.
    let guide: { id?: string; axis: 'x' | 'y'; at: number } | null = null
    let antsFor: Selection | null = null
    let edges: [number, number, number, number][] = []
    let grip: Grip = { kind: 'move' }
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
      // Each sprite is fitted to the view once; switching back to a tab keeps its zoom.
      if (!fitted.has(s)) {
        fitted.add(s)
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
      if (e.tileGrid && zoom >= 2) {
        const { w: tw, h: th } = s.tile
        ctx.beginPath()
        for (let gx = tw; gx < s.width; gx += tw) {
          ctx.moveTo(Math.round(x + gx * zoom) + 0.5, y)
          ctx.lineTo(Math.round(x + gx * zoom) + 0.5, y + h)
        }
        for (let gy = th; gy < s.height; gy += th) {
          ctx.moveTo(x, Math.round(y + gy * zoom) + 0.5)
          ctx.lineTo(x + w, Math.round(y + gy * zoom) + 0.5)
        }
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.4)'
        ctx.lineWidth = 1
        ctx.stroke()
      }
      ctx.restore()

      // Guides and centre lines run across the whole view.
      const line = (axis: 'x' | 'y', at: number) => {
        ctx.beginPath()
        if (axis === 'x') {
          const gx = Math.round(x + at * zoom) + 0.5
          ctx.moveTo(gx, 0)
          ctx.lineTo(gx, height)
        } else {
          const gy = Math.round(y + at * zoom) + 0.5
          ctx.moveTo(0, gy)
          ctx.lineTo(width, gy)
        }
        ctx.stroke()
      }
      if (e.rulersShown) {
        ctx.lineWidth = 1
        ctx.strokeStyle = 'rgba(255, 79, 216, 0.85)'
        for (const g of s.guides) if (g.id !== guide?.id) line(g.axis, g.at)
        if (guide) line(guide.axis, guide.at)
      }
      if (e.centre) {
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.8)'
        line('x', s.width / 2)
        line('y', s.height / 2)
        ctx.setLineDash([])
      }

      ctx.strokeStyle = '#2f3440'
      ctx.strokeRect(Math.round(x) - 0.5, Math.round(y) - 0.5, w + 1, h + 1)

      const px = (v: number) => Math.round(x + v * zoom) + 0.5
      const py = (v: number) => Math.round(y + v * zoom) + 0.5
      const sel = e.selection
      if (sel && !e.transform) {
        if (sel !== antsFor) {
          antsFor = sel
          edges = outline(sel)
        }
        ctx.beginPath()
        for (const [x0, y0, x1, y1] of edges) {
          ctx.moveTo(px(x0), py(y0))
          ctx.lineTo(px(x1), py(y1))
        }
        ctx.lineWidth = 1
        ctx.setLineDash([4, 4])
        ctx.strokeStyle = '#0a0b0e'
        ctx.lineDashOffset = -ants
        ctx.stroke()
        ctx.strokeStyle = '#ffffff'
        ctx.lineDashOffset = 4 - ants
        ctx.stroke()
        ctx.setLineDash([])
      }

      if (e.tool === 'move' && !e.playing) {
        const handles = e.handles()
        if (handles.length) {
          ctx.beginPath()
          handles.slice(0, 4).forEach(([hx, hy], i) => {
            const sx = x + hx * zoom
            const sy = y + hy * zoom
            if (i) ctx.lineTo(sx, sy)
            else ctx.moveTo(sx, sy)
          })
          ctx.closePath()
          ctx.lineWidth = 1
          ctx.strokeStyle = '#4cc9f0'
          ctx.stroke()
          for (const [hx, hy] of handles) {
            const sx = Math.round(x + hx * zoom) - 4.5
            const sy = Math.round(y + hy * zoom) - 4.5
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(sx, sy, 9, 9)
            ctx.strokeStyle = '#0a0b0e'
            ctx.strokeRect(sx, sy, 9, 9)
          }
        }
      }

      const hover = e.hover
      if (hover && !pan && !space && ['pencil', 'eraser', 'line'].includes(e.tool)) {
        ctx.beginPath()
        const cells = brush(e.brushSize, e.roundBrush)
        if (zoom >= 4) {
          for (const [dx, dy] of cells) {
            ctx.rect(
              Math.round(x + (hover[0] + dx) * zoom) + 0.5,
              Math.round(y + (hover[1] + dy) * zoom) + 0.5,
              Math.round(zoom) - 1,
              Math.round(zoom) - 1,
            )
          }
        } else {
          // Too small to outline pixel by pixel: a box around the brush, never smaller than a fingertip can see.
          const xs = cells.map(([dx]) => dx)
          const ys = cells.map(([, dy]) => dy)
          const left = x + (hover[0] + Math.min(...xs)) * zoom
          const top = y + (hover[1] + Math.min(...ys)) * zoom
          const w = (Math.max(...xs) - Math.min(...xs) + 1) * zoom
          const h = (Math.max(...ys) - Math.min(...ys) + 1) * zoom
          const grow = Math.max(0, (9 - Math.min(w, h)) / 2)
          if (e.roundBrush) {
            ctx.ellipse(left + w / 2, top + h / 2, w / 2 + grow, h / 2 + grow, 0, 0, Math.PI * 2)
          } else {
            ctx.rect(
              Math.round(left - grow) + 0.5,
              Math.round(top - grow) + 0.5,
              Math.round(w + grow * 2),
              Math.round(h + grow * 2),
            )
          }
        }
        // Dark under light, so it shows on any colour.
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.stroke()
      }

      if (e.rulersShown) {
        ctx.fillStyle = '#14161b'
        ctx.fillRect(0, 0, width, RULER)
        ctx.fillRect(0, 0, RULER, height)
        ctx.font = '9px ui-sans-serif, system-ui, sans-serif'
        ctx.fillStyle = '#6b7280'
        ctx.strokeStyle = '#464c59'
        ctx.lineWidth = 1
        const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
        const minor = steps.find((step) => step * zoom >= 6) ?? 1000
        const major = steps.find((step) => step * zoom >= 48 && step % minor === 0) ?? 1000
        ctx.beginPath()
        for (let i = Math.floor(-x / zoom / minor) * minor; x + i * zoom < width; i += minor) {
          const tx = Math.round(x + i * zoom) + 0.5
          if (tx < RULER) continue
          const big = i % major === 0
          ctx.moveTo(tx, RULER)
          ctx.lineTo(tx, RULER - (big ? 9 : 4))
          if (big) ctx.fillText(String(i), tx + 2, 9)
        }
        for (let i = Math.floor(-y / zoom / minor) * minor; y + i * zoom < height; i += minor) {
          const ty = Math.round(y + i * zoom) + 0.5
          if (ty < RULER) continue
          const big = i % major === 0
          ctx.moveTo(RULER, ty)
          ctx.lineTo(RULER - (big ? 9 : 4), ty)
          if (big) ctx.fillText(String(i), 2, ty - 2)
        }
        ctx.stroke()
        ctx.fillStyle = '#ff4fd8'
        const dragged = guide
        const marks = dragged ? [...s.guides.filter((g) => g.id !== dragged.id), dragged] : s.guides
        for (const g of marks) {
          ctx.beginPath()
          if (g.axis === 'x') {
            const gx = Math.round(x + g.at * zoom)
            ctx.moveTo(gx - 4, 0)
            ctx.lineTo(gx + 4, 0)
            ctx.lineTo(gx, 7)
          } else {
            const gy = Math.round(y + g.at * zoom)
            ctx.moveTo(0, gy - 4)
            ctx.lineTo(0, gy + 4)
            ctx.lineTo(7, gy)
          }
          ctx.fill()
        }
        ctx.fillStyle = '#14161b'
        ctx.fillRect(0, 0, RULER, RULER)
      }

      canvas.style.cursor =
        pan || space || e.tool === 'pan'
          ? pan
            ? 'grabbing'
            : 'grab'
          : e.tool === 'move'
            ? cursorFor(grip, e.box()?.angle ?? 0)
            : 'crosshair'
    }

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    const unsubscribe = editor.subscribe(schedule)

    const resize = new ResizeObserver(() => {
      const rect = wrap.getBoundingClientRect()
      // A canvas on its way out of the page measures nothing; it mustn't speak for the one replacing it.
      if (!rect.width || !rect.height) return
      const dpr = window.devicePixelRatio || 1
      const first = !width
      width = rect.width
      height = rect.height
      editor.area = { width, height }
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      if (first && origin && fitted.has(editor.sprite)) {
        const v = editor.view
        editor.view = { ...v, x: v.x + origin.x - rect.left, y: v.y + origin.y - rect.top }
      }
      origin = { x: rect.left, y: rect.top }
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
        pressure: ev.pointerType === 'pen' ? ev.pressure : undefined,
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
      if (editor.rulersShown && ev.button === 0) {
        const [mx, my] = local(ev)
        const marker = markerAt(mx, my)
        if (marker !== undefined) {
          guide = marker ? { ...marker } : { axis: my < RULER ? 'y' : 'x', at: 0 }
          placeGuide(mx, my)
          return
        }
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
        ev.preventDefault()
        pan = { x: ev.clientX, y: ev.clientY, vx: editor.view.x, vy: editor.view.y }
        schedule()
        return
      }
      if (ev.button !== 0 && ev.button !== 2) return
      editor.pointerDown(spriteAt(ev))
    }
    const move = (ev: PointerEvent) => {
      if (guide) {
        placeGuide(...local(ev))
        return
      }
      if (ev.pointerType === 'touch' && fingers.has(ev.pointerId)) {
        fingers.set(ev.pointerId, [ev.clientX, ev.clientY])
        if (pinch && fingers.size >= 2) {
          const { distance, mid } = span()
          // Pinching follows the fingers smoothly instead of jumping between steps.
          const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (pinch.zoom * distance) / pinch.distance))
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
      if (editor.tool === 'move' && ev.buttons === 0) {
        const next = editor.grip(p.x, p.y)
        if (
          next.kind !== grip.kind ||
          (next.kind === 'scale' && grip.kind === 'scale' && (next.ix !== grip.ix || next.iy !== grip.iy))
        ) {
          grip = next
          schedule()
        }
      }
      editor.pointerMove({ ...p, secondary: (ev.buttons & 2) !== 0 })
    }
    const up = (ev: PointerEvent) => {
      if (guide) {
        const [mx, my] = local(ev)
        const dragged = guide
        guide = null
        const off = mx < 0 || my < 0 || mx > width || my > height
        if (dragged.id) {
          if (off) editor.removeGuide(dragged.id)
          else if (editor.sprite.guides.find((g) => g.id === dragged.id)?.at !== dragged.at) {
            editor.moveGuide(dragged.id, dragged.at)
          }
        } else if (!off && mx >= RULER && my >= RULER) editor.addGuide(dragged.axis, dragged.at)
        schedule()
        return
      }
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
    /**
     * What's under a point on a ruler: the guide whose marker is there, null for
     * an empty stretch to pull a new guide from, or undefined off the rulers.
     */
    const markerAt = (mx: number, my: number) => {
      const onTop = my < RULER && mx >= RULER
      const onLeft = mx < RULER && my >= RULER
      if (!onTop && !onLeft) return undefined
      const { zoom, x, y } = editor.view
      const near = editor.sprite.guides.find((g) =>
        onTop
          ? g.axis === 'x' && Math.abs(x + g.at * zoom - mx) <= 5
          : g.axis === 'y' && Math.abs(y + g.at * zoom - my) <= 5,
      )
      return near ?? null
    }
    const placeGuide = (mx: number, my: number) => {
      if (!guide) return
      const { zoom, x, y } = editor.view
      const { width: w, height: h } = editor.sprite
      guide.at =
        guide.axis === 'x'
          ? Math.min(w, Math.max(0, Math.round((mx - x) / zoom)))
          : Math.min(h, Math.max(0, Math.round((my - y) / zoom)))
      schedule()
    }
    const unmark = (ev: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const marker = editor.rulersShown ? markerAt(ev.clientX - rect.left, ev.clientY - rect.top) : undefined
      if (marker) editor.removeGuide(marker.id)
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
    // The middle button pans, so the browser mustn't autoscroll or paste with it.
    const noMiddle = (ev: MouseEvent) => ev.button === 1 && ev.preventDefault()

    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('contextmenu', noMenu)
    canvas.addEventListener('mousedown', noMiddle)
    canvas.addEventListener('auxclick', noMiddle)
    canvas.addEventListener('dblclick', unmark)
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
      canvas.removeEventListener('mousedown', noMiddle)
      canvas.removeEventListener('auxclick', noMiddle)
      canvas.removeEventListener('dblclick', unmark)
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

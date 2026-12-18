import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { alpha, type Color, fromHsv, parseHex, toHex, toHsv } from '@/lib/color'
import { editor } from '@/lib/store'
import { css } from './Toolbar'
import { cx, IconButton, Panel } from './ui'

type Slot = 'primary' | 'secondary'

function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const handle = (ev: React.PointerEvent) => {
    const el = ref.current!
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      onMove(
        Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
      )
    }
    el.setPointerCapture(ev.pointerId)
    at(ev)
    const move = (e: PointerEvent) => at(e)
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  return { ref, onPointerDown: handle }
}

export function ColorPanel() {
  const [slot, setSlot] = useState<Slot>('primary')
  const color = useEditor((e) => e[slot])
  const primary = useEditor((e) => e.primary)
  const secondary = useEditor((e) => e.secondary)
  // Hue and saturation are kept apart from the colour so they survive black, white and grey.
  const [hsv, setHsv] = useState(() => toHsv(color))
  const [hex, setHex] = useState(toHex(color))
  const own = useRef(color)

  useEffect(() => {
    if (own.current === color) return
    own.current = color
    setHsv(toHsv(color))
    setHex(toHex(color))
  }, [color])

  const apply = (next: { h: number; s: number; v: number }, a = alpha(color)) => {
    const c: Color = fromHsv(next.h, next.s, next.v, a)
    own.current = c
    setHsv(next)
    setHex(toHex(c))
    editor.set(slot, c)
  }

  const square = useDrag((x, y) => apply({ ...hsv, s: x, v: 1 - y }))
  const hue = useDrag((x) => apply({ ...hsv, h: x * 359.9 }))
  const opacity = useDrag((x) => apply(hsv, Math.round(x * 255)))
  const pure = css(fromHsv(hsv.h, 1, 1))
  const solid = css((color | 0xff000000) >>> 0)

  return (
    <Panel
      title="Colour"
      actions={
        <IconButton
          icon={ArrowLeftRight}
          label="Swap colours (X)"
          onClick={() => {
            editor.set('primary', secondary)
            editor.set('secondary', primary)
          }}
        />
      }
    >
      <div className="space-y-2 px-3 pb-3">
        <div className="flex gap-2">
          {(['primary', 'secondary'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSlot(s)}
              title={s === 'primary' ? 'Left click colour' : 'Right click colour'}
              className={cx(
                'checker h-7 flex-1 overflow-hidden rounded-md border-2',
                slot === s ? 'border-accent' : 'border-ink-600',
              )}
            >
              <span
                className="block size-full"
                style={{ background: css(s === 'primary' ? primary : secondary) }}
              />
            </button>
          ))}
        </div>
        <div
          {...square}
          className="relative h-32 cursor-crosshair touch-none rounded-md"
          style={{
            background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})`,
          }}
        >
          <span
            className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow"
            style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
          />
        </div>
        <div
          {...hue}
          className="relative h-3 cursor-pointer touch-none rounded-full"
          style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
        >
          <span
            className="pointer-events-none absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-2 border-white shadow"
            style={{ left: `${(hsv.h / 360) * 100}%`, background: pure }}
          />
        </div>
        <div {...opacity} className="checker relative h-3 cursor-pointer touch-none rounded-full">
          <span
            className="absolute inset-0 rounded-full"
            style={{ background: `linear-gradient(to right, transparent, ${solid})` }}
          />
          <span
            className="pointer-events-none absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-2 border-white shadow"
            style={{ left: `${(alpha(color) / 255) * 100}%` }}
          />
        </div>
        <input
          value={hex}
          spellCheck={false}
          onChange={(e) => {
            setHex(e.target.value)
            const c = parseHex(e.target.value)
            if (c !== null) {
              own.current = c
              setHsv(toHsv(c))
              editor.set(slot, c)
            }
          }}
          className="h-7 w-full rounded-lg border border-ink-600 bg-ink-900 px-2 font-mono text-ink-100 outline-none focus:border-accent"
        />
      </div>
    </Panel>
  )
}

import { ChevronsLeft, ChevronsRight, GripHorizontal, SlidersHorizontal } from 'lucide-react'
import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { usePresence } from '@/hooks/usePresence'
import { SIDEWAYS, useMedia } from '@/hooks/useMedia'
import type { Commands } from './commands'
import { hasOptions, ToolButtons, ToolName, ToolOptions, TOOLS } from './Toolbar'
import { cx, IconButton } from './ui'

const KEY = 'skica.tools'

interface Place {
  side: 'left' | 'right'
  /** How far down the free space it sits, from 0 at the top to 1 at the bottom. */
  y: number
  tucked: boolean
}

function load(): Place {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Place>
    return {
      side: saved.side === 'right' ? 'right' : 'left',
      y: typeof saved.y === 'number' ? Math.min(1, Math.max(0, saved.y)) : 0.5,
      tucked: saved.tucked === true,
    }
  } catch {
    return { side: 'left', y: 0.5, tucked: false }
  }
}

/** The tools floating over the canvas: drag the grip to move them to either side, or tuck them away. */
export function FloatingTools({ commands }: { commands: Commands }) {
  const tool = useEditor((e) => e.tool)
  const sideways = useMedia(SIDEWAYS)
  const [place, setPlace] = useState(load)
  const settings = usePresence()
  const { hide: hideSettings } = settings
  // Set while the toolbar shrinks into its side, before the small button takes its place.
  const [tucking, setTucking] = useState(false)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const grab = useRef<{ dx: number; dy: number; area: DOMRect } | null>(null)
  const from = useRef<DOMRect | null>(null)

  const save = (next: Place) => {
    setPlace(next)
    localStorage.setItem(KEY, JSON.stringify(next))
  }

  // Glides from where it was let go to the side it settles on.
  useLayoutEffect(() => {
    const el = box.current
    const was = from.current
    if (!el || !was) return
    from.current = null
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const now = el.getBoundingClientRect()
    el.animate(
      [{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
  })

  useEffect(() => {
    if (!settings.open) return
    // A tap on the canvas only closes the settings, without drawing.
    const away = (e: globalThis.PointerEvent) => {
      if (box.current?.contains(e.target as Node)) return
      if (e.target instanceof HTMLCanvasElement) e.stopPropagation()
      hideSettings()
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [settings.open, hideSettings])

  const down = (e: PointerEvent) => {
    const el = box.current
    const area = el?.parentElement?.getBoundingClientRect()
    if (!el || !area) return
    const r = el.getBoundingClientRect()
    grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, area }
    e.currentTarget.setPointerCapture(e.pointerId)
    hideSettings()
    setDrag({ x: r.left - area.left, y: r.top - area.top })
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (g) setDrag({ x: e.clientX - g.area.left - g.dx, y: e.clientY - g.area.top - g.dy })
  }
  const up = () => {
    const g = grab.current
    const el = box.current
    grab.current = null
    if (!g || !el || !drag) return
    const r = el.getBoundingClientRect()
    from.current = r
    const room = g.area.height - r.height
    setDrag(null)
    save({
      ...place,
      side: r.left + r.width / 2 - g.area.left < g.area.width / 2 ? 'left' : 'right',
      y: room > 0 ? Math.min(1, Math.max(0, drag.y / room)) : 0.5,
    })
  }

  const showing = settings.shown && !place.tucked && hasOptions(tool)
  const origin = `${place.side} ${place.y * 100}%`
  const icon = TOOLS.find(([id]) => id === tool)?.[1]
  const rows = sideways ? 'grid grid-cols-2 gap-0.5' : 'flex flex-col items-center gap-0.5'
  return (
    // Upright, the right side stops above the colour and layer buttons.
    <div
      className={cx(
        'pointer-events-none absolute inset-x-2 top-14',
        place.side === 'right' && !sideways ? 'bottom-30' : 'bottom-16',
      )}
    >
      <div
        ref={box}
        className="pointer-events-auto absolute flex max-h-full"
        style={
          drag
            ? { left: drag.x, top: drag.y }
            : {
                left: place.side === 'left' ? 0 : undefined,
                right: place.side === 'right' ? 0 : undefined,
                top: `${place.y * 100}%`,
                translate: `0 ${-place.y * 100}%`,
              }
        }
      >
        {place.tucked ? (
          <div
            key="tucked"
            className="animate-grow rounded-xl glass p-1"
            style={{ transformOrigin: place.side }}
          >
            {icon && (
              <IconButton
                icon={icon}
                big
                active
                label="Show the tools"
                onClick={() => save({ ...place, tucked: false })}
              />
            )}
          </div>
        ) : (
          <div
            key="open"
            style={{ transformOrigin: origin }}
            onAnimationEnd={(e) => {
              if (e.target !== e.currentTarget || !tucking) return
              setTucking(false)
              save({ ...place, tucked: true })
            }}
            className={cx(
              'no-scrollbar flex max-h-full flex-col items-center gap-0.5 overflow-y-auto rounded-xl glass p-1 transition-[scale]',
              tucking ? 'animate-tuck' : 'animate-grow',
              drag && 'scale-[1.04]',
            )}
          >
            <button
              type="button"
              aria-label="Move the tools"
              title="Drag to move the tools"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              className="grid h-5 w-full shrink-0 cursor-grab touch-none place-items-center rounded-lg text-ink-500 active:cursor-grabbing"
            >
              <GripHorizontal size={16} />
            </button>
            <div className={rows}>
              <ToolButtons commands={commands} big skip={['pan']} onAgain={settings.toggle} />
            </div>
            <span className="my-0.5 w-6 shrink-0 border-t border-white/10" />
            <div className={rows}>
              <IconButton
                icon={SlidersHorizontal}
                big
                label="Tool settings"
                active={settings.open && hasOptions(tool)}
                disabled={!hasOptions(tool)}
                onClick={settings.toggle}
              />
              <IconButton
                icon={place.side === 'left' ? ChevronsLeft : ChevronsRight}
                big
                label="Tuck the tools away"
                onClick={() => {
                  hideSettings()
                  setTucking(true)
                }}
              />
            </div>
          </div>
        )}
        {showing && (
          <div
            onAnimationEnd={settings.gone}
            className={cx(
              'absolute flex w-max flex-col items-start gap-3 rounded-xl glass p-3',
              settings.leaving ? 'animate-pop-out' : 'animate-pop',
              place.side === 'left' ? 'left-full ml-2 origin-left' : 'right-full mr-2 origin-right',
              place.y > 0.5 ? 'bottom-0' : 'top-0',
            )}
          >
            <ToolName commands={commands} />
            <ToolOptions transform={false} commands={commands} stacked />
          </div>
        )}
      </div>
    </div>
  )
}

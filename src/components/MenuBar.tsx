import { Check as CheckIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { type Commands, MENUS, shown } from './commands'
import { cx, wheelSideways } from './ui'

export function MenuBar({ commands }: { commands: Commands }) {
  const [open, setOpen] = useState<number | null>(null)
  const ref = useRef<HTMLElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  // Set while the open menu fades away; switching to another menu skips it.
  const [leaving, setLeaving] = useState(false)
  useEditor((e) => e.version)

  useEffect(() => {
    if (open === null) return
    const close = (ev: PointerEvent) => {
      if (!ref.current?.contains(ev.target as Node)) setLeaving(true)
    }
    const escape = (ev: KeyboardEvent) => ev.key === 'Escape' && setLeaving(true)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <nav
      ref={ref}
      onWheel={wheelSideways}
      className="no-scrollbar flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto px-2.5"
    >
      <span className="mr-2 flex items-center gap-1.5 pl-1 font-semibold tracking-tight text-ink-100">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-4" />
        Skica
      </span>
      {MENUS.map((menu, i) => (
        <div key={menu.label} className="relative">
          <button
            type="button"
            onClick={(e) => {
              if (open === i && !leaving) return setLeaving(true)
              setAt(e.currentTarget.getBoundingClientRect())
              setLeaving(false)
              setOpen(i)
            }}
            onPointerEnter={(e) => {
              if (open === null || leaving) return
              setAt(e.currentTarget.getBoundingClientRect())
              setOpen(i)
            }}
            className={cx(
              'h-7 rounded-lg px-2.5 text-ink-300 transition-colors hover:bg-ink-800 hover:text-ink-100',
              open === i && !leaving && 'bg-ink-700 text-ink-100',
            )}
          >
            {menu.label}
          </button>
          {open === i && (
            <div
              onAnimationEnd={(e) => {
                if (e.target !== e.currentTarget || !leaving) return
                setOpen(null)
                setLeaving(false)
              }}
              className={cx(
                'fixed z-50 max-h-[80dvh] min-w-56 origin-top-left overflow-y-auto rounded-xl glass p-1',
                leaving ? 'animate-pop-out' : 'animate-pop',
              )}
              style={{
                top: (at?.bottom ?? 36) + 2,
                left: Math.min(at?.left ?? 0, window.innerWidth - 232),
              }}
            >
              {shown(menu.items, commands).map((id, n) => {
                if (id === '-') return <div key={n} className="mx-2 my-1 border-t border-white/6" />
                const c = commands[id]
                const enabled = c.enabled ? c.enabled() : true
                const checked = c.checked?.()
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!enabled}
                    onClick={() => {
                      setLeaving(true)
                      c.run()
                    }}
                    className="flex h-7 w-full items-center gap-2 rounded-lg px-2.5 text-left text-ink-200 hover:bg-accent-soft hover:text-ink-100 disabled:text-ink-500 disabled:hover:bg-transparent"
                  >
                    <span className="w-3.5">
                      {checked && <CheckIcon size={13} className="text-accent" />}
                    </span>
                    <span className="flex-1">{c.label}</span>
                    {c.keys && <kbd className="font-sans text-[11px] text-ink-400">{c.keys}</kbd>}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      ))}
    </nav>
  )
}

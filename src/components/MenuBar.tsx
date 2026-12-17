import { Check as CheckIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { type Commands, MENUS } from './commands'
import { cx } from './ui'

export function MenuBar({ commands }: { commands: Commands }) {
  const [open, setOpen] = useState<number | null>(null)
  const ref = useRef<HTMLElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const name = useEditor((e) => e.name)
  const saved = useEditor((e) => e.saved)
  useEditor((e) => e.version)

  useEffect(() => {
    if (open === null) return
    const close = (ev: PointerEvent) => {
      if (!ref.current?.contains(ev.target as Node)) setOpen(null)
    }
    const escape = (ev: KeyboardEvent) => ev.key === 'Escape' && setOpen(null)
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
      className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-700 bg-ink-850 px-2"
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
              setAt(e.currentTarget.getBoundingClientRect())
              setOpen(open === i ? null : i)
            }}
            onPointerEnter={(e) => {
              if (open === null) return
              setAt(e.currentTarget.getBoundingClientRect())
              setOpen(i)
            }}
            className={cx(
              'h-7 rounded-md px-2.5 text-ink-300 hover:bg-ink-700 hover:text-ink-100',
              open === i && 'bg-ink-700 text-ink-100',
            )}
          >
            {menu.label}
          </button>
          {open === i && (
            <div
              className="fixed z-50 max-h-[80dvh] min-w-56 overflow-y-auto rounded-lg border border-ink-600 bg-ink-800 py-1 shadow-2xl shadow-black/50"
              style={{
                top: (at?.bottom ?? 36) + 2,
                left: Math.min(at?.left ?? 0, window.innerWidth - 232),
              }}
            >
              {menu.items.map((id, n) => {
                if (id === '-') return <div key={n} className="my-1 border-t border-ink-700" />
                const c = commands[id]
                const enabled = c.enabled ? c.enabled() : true
                const checked = c.checked?.()
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!enabled}
                    onClick={() => {
                      setOpen(null)
                      c.run()
                    }}
                    className="flex h-7 w-full items-center gap-2 px-3 text-left text-ink-200 hover:bg-accent-soft hover:text-ink-100 disabled:text-ink-500 disabled:hover:bg-transparent"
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
      <span
        className="ml-auto hidden truncate pr-1 text-ink-400 sm:inline"
        title={saved ? 'Saved' : 'Not saved to a file yet'}
      >
        {name}
        {!saved && <span className="ml-1 text-accent">•</span>}
      </span>
    </nav>
  )
}

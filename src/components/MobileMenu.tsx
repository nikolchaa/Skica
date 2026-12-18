import { Check as CheckIcon, ChevronLeft, ChevronRight, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useEditor } from '@/hooks/useEditor'
import { PHONE, useMedia } from '@/hooks/useMedia'
import { usePresence } from '@/hooks/usePresence'
import { type Commands, MENUS, shown } from './commands'
import { cx, IconButton } from './ui'

/** Every menu behind one button, a level at a time. */
export function MobileMenu({ commands }: { commands: Commands }) {
  const sheet = usePresence()
  const phone = useMedia(PHONE)
  const [menu, setMenu] = useState<number | null>(null)
  const [step, setStep] = useState<'in' | 'back' | null>(null)
  useEditor((e) => e.version)

  const go = (to: number | null) => {
    setStep(to === null ? 'back' : 'in')
    setMenu(to)
  }

  return (
    <>
      <IconButton
        icon={Menu}
        label="Menu"
        active={sheet.open}
        onClick={() => {
          if (sheet.open) return sheet.hide()
          setMenu(null)
          setStep(null)
          sheet.show()
        }}
      />
      {sheet.shown &&
        createPortal(
          <>
            <div
              className={cx(
                'fixed inset-0 z-40 bg-black/40',
                sheet.leaving ? 'animate-fade-out' : 'animate-fade',
              )}
              onClick={sheet.hide}
            />
            <div
              onAnimationEnd={sheet.gone}
              className={cx(
                'fixed top-2 left-2 z-50 flex max-h-[calc(100dvh-1rem)] w-64 max-w-[calc(100vw-1rem)] origin-top-left flex-col overflow-hidden rounded-2xl glass',
                sheet.leaving ? 'animate-pop-out' : 'animate-pop',
              )}
            >
              <header className="flex h-11 shrink-0 items-center border-b border-white/6 px-2">
                {menu === null ? (
                  <span className="flex items-center gap-1.5 pl-1.5 font-semibold tracking-tight text-ink-100">
                    <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-4" />
                    Skica
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => go(null)}
                    className="flex h-8 items-center gap-1 rounded-lg pr-2.5 pl-1 font-medium text-ink-100 transition-colors hover:bg-white/5"
                  >
                    <ChevronLeft size={16} />
                    {MENUS[menu].label}
                  </button>
                )}
                <span className="ml-auto">
                  <IconButton icon={X} label="Close" onClick={sheet.hide} />
                </span>
              </header>
              <div
                key={menu ?? 'menus'}
                className={cx(
                  'min-h-0 overflow-y-auto p-2',
                  step === 'in' && 'animate-slide-in',
                  step === 'back' && 'animate-slide-back',
                )}
              >
                {menu === null
                  ? MENUS.map((m, i) => (
                      <button
                        key={m.label}
                        type="button"
                        onClick={() => go(i)}
                        className="flex h-10 w-full items-center justify-between rounded-lg px-3 text-left text-ink-100 transition-colors hover:bg-white/5"
                      >
                        {m.label}
                        <ChevronRight size={16} className="text-ink-400" />
                      </button>
                    ))
                  : shown(MENUS[menu].items, commands).map((id, n) => {
                      if (id === '-') return <div key={n} className="mx-2 my-1 border-t border-white/6" />
                      const c = commands[id]
                      const enabled = c.enabled ? c.enabled() : true
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!enabled}
                          onClick={() => {
                            sheet.hide()
                            c.run()
                          }}
                          className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-ink-100 transition-colors hover:bg-white/5 disabled:text-ink-500 disabled:hover:bg-transparent"
                        >
                          <span className="w-3.5">
                            {c.checked?.() && <CheckIcon size={13} className="text-accent" />}
                          </span>
                          <span className="flex-1">{c.label}</span>
                          {!phone && c.keys && (
                            <kbd className="font-sans text-[11px] text-ink-400">{c.keys}</kbd>
                          )}
                        </button>
                      )
                    })}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  )
}

import { ChevronDown, Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useEditor } from '@/hooks/useEditor'
import { usePresence } from '@/hooks/usePresence'
import { editor } from '@/lib/store'
import { cx, IconButton } from './ui'

/** The open documents as a list under the current one's name. */
export function DocSwitcher({ onNew, onRename }: { onNew: () => void; onRename: () => void }) {
  useEditor((e) => e.version)
  const list = usePresence()
  const [at, setAt] = useState<DOMRect | null>(null)

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={(e) => {
          setAt(e.currentTarget.getBoundingClientRect())
          list.toggle()
        }}
        className="flex h-8 max-w-44 items-center gap-1 rounded-lg px-2 text-ink-100 transition-colors hover:bg-white/5"
      >
        <span className="truncate">{editor.name}</span>
        {!editor.saved && <span className="text-accent">•</span>}
        <ChevronDown
          size={14}
          className={cx('shrink-0 text-ink-400 transition-transform duration-200', list.open && 'rotate-180')}
        />
      </button>
      {list.shown &&
        createPortal(
          <>
            <div className="fixed inset-0 z-40" onClick={list.hide} />
            <div
              onAnimationEnd={list.gone}
              style={{ top: (at?.bottom ?? 40) + 8, left: Math.max(8, (at?.left ?? 8) - 4) }}
              className={cx(
                'fixed z-50 w-60 origin-top-left rounded-xl glass p-1',
                list.leaving ? 'animate-pop-out' : 'animate-pop',
              )}
            >
              {editor.docs.map((doc, i) => {
                const active = i === editor.current
                const name = active ? editor.name : doc.name
                return (
                  <div
                    key={doc.id}
                    className={cx(
                      'flex h-10 items-center gap-1 rounded-lg pr-1 pl-1',
                      active && 'bg-accent-soft',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        editor.switchTo(i)
                        list.hide()
                      }}
                      className={cx(
                        'h-full min-w-0 flex-1 truncate px-2.5 text-left',
                        active ? 'text-accent' : 'text-ink-100',
                      )}
                    >
                      {name}
                    </button>
                    {active && (
                      <IconButton
                        icon={Pencil}
                        label={`Rename ${name}`}
                        onClick={() => {
                          list.hide()
                          onRename()
                        }}
                      />
                    )}
                    <IconButton icon={X} label={`Close ${name}`} onClick={() => editor.close(i)} />
                  </div>
                )
              })}
              <div className="mx-2 my-1 border-t border-white/6" />
              <button
                type="button"
                onClick={() => {
                  list.hide()
                  onNew()
                }}
                className="flex h-10 w-full items-center gap-2 rounded-lg px-3.5 text-ink-200 transition-colors hover:bg-white/5"
              >
                <Plus size={15} />
                New sprite
              </button>
            </div>
          </>,
          document.body,
        )}
    </div>
  )
}

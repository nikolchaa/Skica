import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { editor } from '@/lib/store'
import { cx, IconButton } from './ui'

/** One tab per open document. Double-click renames, middle-click closes. */
export function Tabs({ onNew }: { onNew: () => void }) {
  useEditor((e) => e.version)
  const [renaming, setRenaming] = useState<string | null>(null)

  return (
    <div className="flex h-8 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-ink-700 bg-ink-900 px-2">
      {editor.docs.map((doc, i) => {
        const active = i === editor.current
        const name = active ? editor.name : doc.name
        const saved = active ? editor.saved : doc.saved
        return (
          <div
            key={doc.id}
            role="tab"
            aria-selected={active}
            onClick={() => editor.switchTo(i)}
            onDoubleClick={() => {
              editor.switchTo(i)
              setRenaming(doc.id)
            }}
            onAuxClick={(e) => e.button === 1 && editor.close(i)}
            className={cx(
              'group flex h-7 max-w-52 shrink-0 cursor-default items-center gap-1.5 rounded-t-md border border-b-0 pr-1 pl-3',
              active
                ? 'border-ink-700 bg-ink-850 text-ink-100'
                : 'border-transparent text-ink-400 hover:bg-ink-850/60 hover:text-ink-200',
            )}
          >
            {renaming === doc.id ? (
              <input
                autoFocus
                defaultValue={name}
                onBlur={(e) => {
                  editor.rename(e.target.value)
                  setRenaming(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') setRenaming(null)
                }}
                className="h-5 w-32 rounded border border-accent bg-ink-900 px-1 text-ink-100 outline-none"
              />
            ) : (
              <span className="truncate">{name}</span>
            )}
            {!saved && (
              <span className="text-accent" title="Not saved to a file yet; the browser keeps a copy">
                •
              </span>
            )}
            <button
              type="button"
              aria-label={`Close ${name}`}
              title="Close; it stays in File → Backups"
              onClick={(e) => {
                e.stopPropagation()
                editor.close(i)
              }}
              className={cx(
                'grid size-5 place-items-center rounded text-ink-400 hover:bg-ink-700 hover:text-ink-100',
                !active && 'opacity-0 group-hover:opacity-100',
              )}
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
      <span className="self-center">
        <IconButton icon={Plus} label="New sprite" onClick={onNew} />
      </span>
    </div>
  )
}

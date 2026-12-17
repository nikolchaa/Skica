import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Lock, LockOpen, Merge, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { editor } from '@/lib/store'
import { cx, IconButton, Panel } from './ui'

export function LayersPanel() {
  const layers = useEditor((e) => e.sprite.layers)
  const active = useEditor((e) => e.layerIndex)
  const [renaming, setRenaming] = useState<number | null>(null)
  const [draft, setDraft] = useState<number | null>(null)
  const layer = layers[active]
  const opacity = draft ?? Math.round((layer?.opacity ?? 1) * 100)
  const commit = () => {
    if (draft !== null) editor.updateLayer(active, { opacity: draft / 100 })
    setDraft(null)
  }

  return (
    <Panel
      title="Layers"
      actions={
        <>
          <IconButton icon={Plus} label="New layer (Shift+N)" onClick={() => editor.addLayer()} />
          <IconButton icon={Copy} label="Duplicate layer" onClick={() => editor.duplicateLayer()} />
          <IconButton
            icon={Merge}
            label="Merge down (Ctrl+M)"
            disabled={active === 0}
            onClick={() => editor.mergeDown()}
          />
          <IconButton
            icon={ArrowUp}
            label="Move up"
            disabled={active === layers.length - 1}
            onClick={() => editor.moveLayer(1)}
          />
          <IconButton
            icon={ArrowDown}
            label="Move down"
            disabled={active === 0}
            onClick={() => editor.moveLayer(-1)}
          />
          <IconButton
            icon={Trash2}
            label="Delete layer"
            disabled={layers.length < 2}
            onClick={() => editor.removeLayer()}
          />
        </>
      }
    >
      <ul className="max-h-52 overflow-y-auto px-2 pb-2">
        {[...layers].reverse().map((l) => {
          const i = layers.indexOf(l)
          return (
            <li
              key={l.id}
              onClick={() => editor.set('layerIndex', i)}
              className={cx(
                'flex h-8 cursor-default items-center gap-1 rounded-md px-1',
                i === active ? 'bg-accent-soft text-ink-100' : 'text-ink-300 hover:bg-ink-800',
              )}
            >
              <IconButton
                icon={l.visible ? Eye : EyeOff}
                label={l.visible ? 'Hide' : 'Show'}
                onClick={() => editor.updateLayer(i, { visible: !l.visible })}
              />
              <IconButton
                icon={l.locked ? Lock : LockOpen}
                label={l.locked ? 'Unlock' : 'Lock'}
                active={l.locked}
                onClick={() => editor.updateLayer(i, { locked: !l.locked })}
              />
              {renaming === i ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  onBlur={(e) => {
                    setRenaming(null)
                    if (e.target.value.trim() && e.target.value !== l.name)
                      editor.updateLayer(i, { name: e.target.value.trim() })
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  className="h-6 min-w-0 flex-1 rounded border border-accent bg-ink-850 px-1.5 text-ink-100 outline-none"
                />
              ) : (
                <span
                  onDoubleClick={() => setRenaming(i)}
                  className={cx('min-w-0 flex-1 truncate pl-1', !l.visible && 'opacity-50')}
                >
                  {l.name}
                </span>
              )}
              {l.opacity < 1 && (
                <span className="pr-1 text-[11px] text-ink-400">{Math.round(l.opacity * 100)}%</span>
              )}
            </li>
          )
        })}
      </ul>
      {layer && (
        <label className="flex items-center gap-2 px-3 pb-3 text-ink-400">
          Opacity
          <input
            type="range"
            min={0}
            max={100}
            value={opacity}
            onChange={(e) => setDraft(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
            className="flex-1 accent-accent"
          />
          <span className="w-9 text-right text-ink-300 tabular-nums">{opacity}%</span>
        </label>
      )}
    </Panel>
  )
}

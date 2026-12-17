import { ChevronLeft, ChevronRight, Copy, Pause, Play, Plus, Tag as TagIcon, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import type { Direction } from '@/lib/sprite'
import { editor } from '@/lib/store'
import type { Commands } from './commands'
import { cx, IconButton, NumberField } from './ui'

const CELL = 26

export function Timeline({ commands }: { commands: Commands }) {
  const layers = useEditor((e) => e.sprite.layers)
  const frames = useEditor((e) => e.sprite.frames)
  const tags = useEditor((e) => e.sprite.tags)
  const frameIndex = useEditor((e) => e.frameIndex)
  const layerIndex = useEditor((e) => e.layerIndex)
  const playing = useEditor((e) => e.playing)
  useEditor((e) => e.revision)
  const [editing, setEditing] = useState<string | null>(null)
  const tag = tags.find((t) => t.id === editing)
  const frame = frames[frameIndex]

  return (
    <footer className="flex max-h-64 shrink-0 flex-col border-t border-ink-700 bg-ink-850">
      <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-ink-700 px-2 whitespace-nowrap">
        <IconButton icon={ChevronLeft} label="Previous frame (,)" onClick={commands.previousFrame.run} />
        <IconButton
          icon={playing ? Pause : Play}
          label="Play (Enter)"
          active={playing}
          onClick={commands.play.run}
        />
        <IconButton icon={ChevronRight} label="Next frame (.)" onClick={commands.nextFrame.run} />
        <span className="mx-2 h-5 border-l border-ink-700" />
        <IconButton icon={Plus} label="New frame (Alt+F)" onClick={commands.newFrame.run} />
        <IconButton icon={Copy} label="Duplicate frame (Alt+D)" onClick={commands.duplicateFrame.run} />
        <IconButton
          icon={Trash2}
          label="Delete frame"
          disabled={frames.length < 2}
          onClick={commands.deleteFrame.run}
        />
        <IconButton icon={TagIcon} label="Tag this frame" onClick={commands.newTag.run} />
        <span className="mx-2 h-5 border-l border-ink-700" />
        {frame && (
          <NumberField
            key={frame.id}
            label={`Frame ${frameIndex + 1}`}
            value={frame.duration}
            min={10}
            max={10000}
            suffix="ms"
            onChange={(v) => editor.setDuration(frameIndex, v)}
          />
        )}
        <span className="ml-3 text-ink-400 tabular-nums">
          {frames.length} frame{frames.length === 1 ? '' : 's'} ·{' '}
          {(frames.reduce((n, f) => n + f.duration, 0) / 1000).toFixed(2)} s
        </span>
        {tag && (
          <div className="ml-auto flex items-center gap-2">
            <input
              key={tag.id}
              defaultValue={tag.name}
              onBlur={(e) =>
                e.target.value !== tag.name && editor.updateTag(tag.id, { name: e.target.value })
              }
              className="h-7 w-28 rounded-md border border-ink-600 bg-ink-850 px-2 text-ink-100 outline-none focus:border-accent"
            />
            <NumberField
              label="From"
              value={tag.from + 1}
              min={1}
              max={tag.to + 1}
              onChange={(v) => editor.updateTag(tag.id, { from: v - 1 })}
            />
            <NumberField
              label="to"
              value={tag.to + 1}
              min={tag.from + 1}
              max={frames.length}
              onChange={(v) => editor.updateTag(tag.id, { to: v - 1 })}
            />
            <select
              value={tag.direction}
              onChange={(e) => editor.updateTag(tag.id, { direction: e.target.value as Direction })}
              className="h-7 rounded-md border border-ink-600 bg-ink-850 px-1.5 text-ink-100 outline-none"
            >
              <option value="forward">Forward</option>
              <option value="reverse">Reverse</option>
              <option value="pingpong">Ping-pong</option>
            </select>
            <IconButton
              icon={Trash2}
              label="Delete tag"
              onClick={() => {
                editor.removeTag(tag.id)
                setEditing(null)
              }}
            />
            <IconButton icon={X} label="Close" onClick={() => setEditing(null)} />
          </div>
        )}
      </div>

      <div className="min-h-0 overflow-auto">
        <div className="relative w-max min-w-full pb-1">
          {tags.length > 0 && (
            <div className="relative h-6" style={{ marginLeft: 'var(--label)' }}>
              {tags.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditing(t.id)}
                  className={cx(
                    'absolute top-1 h-4 truncate rounded-sm px-1.5 text-left text-[11px] leading-4 font-medium',
                    editing === t.id ? 'bg-accent text-ink-950' : 'bg-ink-600 text-ink-100 hover:bg-ink-500',
                  )}
                  style={{ left: t.from * CELL + 1, width: (t.to - t.from + 1) * CELL - 2, zIndex: i }}
                  title={`${t.name}: frames ${t.from + 1}–${t.to + 1}, ${t.direction}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex h-6 items-center" style={{ paddingLeft: 'var(--label)' }}>
            {frames.map((f, i) => (
              <button
                key={f.id}
                type="button"
                onClick={() => editor.set('frameIndex', i)}
                className={cx(
                  'h-6 shrink-0 text-[11px] tabular-nums',
                  i === frameIndex ? 'font-semibold text-accent' : 'text-ink-400 hover:text-ink-100',
                )}
                style={{ width: CELL }}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {[...layers].reverse().map((l) => {
            const li = layers.indexOf(l)
            return (
              <div key={l.id} className={cx('flex h-7 items-center', li === layerIndex && 'bg-ink-800')}>
                <button
                  type="button"
                  onClick={() => editor.set('layerIndex', li)}
                  className={cx(
                    'sticky left-0 z-10 h-7 w-(--label) shrink-0 truncate border-r border-ink-700 bg-inherit px-3 text-left',
                    li === layerIndex ? 'text-ink-100' : 'text-ink-400',
                    !l.visible && 'line-through opacity-60',
                  )}
                >
                  {l.name}
                </button>
                {frames.map((f, fi) => {
                  const cel = editor.sprite.cel(l, f)
                  const filled = cel !== undefined && !cel.isEmpty()
                  return (
                    <button
                      key={f.id}
                      type="button"
                      title={`${l.name}, frame ${fi + 1}`}
                      onClick={() => {
                        editor.set('layerIndex', li)
                        editor.set('frameIndex', fi)
                      }}
                      className={cx(
                        'grid h-7 shrink-0 place-items-center border-r border-ink-800',
                        fi === frameIndex && 'bg-accent-soft',
                      )}
                      style={{ width: CELL }}
                    >
                      <span
                        className={cx(
                          'size-2.5 rounded-full',
                          filled ? 'bg-ink-200' : 'border border-ink-500',
                          fi === frameIndex && li === layerIndex && 'ring-2 ring-accent',
                        )}
                      />
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </footer>
  )
}

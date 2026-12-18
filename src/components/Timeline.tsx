import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Ghost,
  Pause,
  Play,
  Plus,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { SIDEWAYS, useMedia } from '@/hooks/useMedia'
import type { Direction } from '@/lib/sprite'
import { editor } from '@/lib/store'
import type { Commands } from './commands'
import { cx, IconButton, NumberField, wheelSideways } from './ui'

const CELL = 26

/** The timeline folded to one row: stepping through frames, playing, and adding one. */
export function FrameStrip({
  commands,
  onOpen,
  className,
}: {
  commands: Commands
  onOpen: () => void
  className?: string
}) {
  const frames = useEditor((e) => e.sprite.frames.length)
  const frameIndex = useEditor((e) => e.frameIndex)
  const playing = useEditor((e) => e.playing)
  return (
    <div className={cx('flex items-center gap-0.5', className)}>
      <IconButton icon={ChevronLeft} label="Previous frame (,)" onClick={commands.previousFrame.run} />
      <IconButton
        icon={playing ? Pause : Play}
        label="Play (Enter)"
        active={playing}
        onClick={commands.play.run}
      />
      <IconButton icon={ChevronRight} label="Next frame (.)" onClick={commands.nextFrame.run} />
      <button
        type="button"
        onClick={onOpen}
        className="h-7 rounded-lg px-2 whitespace-nowrap text-ink-300 tabular-nums hover:bg-ink-700 hover:text-ink-100"
      >
        {frameIndex + 1} / {frames}
      </button>
      <IconButton icon={Plus} label="New frame (Alt+F)" onClick={commands.newFrame.run} />
      <span className="ml-auto">
        <IconButton icon={ChevronUp} label="Open the timeline" onClick={onOpen} />
      </span>
    </div>
  )
}

/** A finger-sized cell, for the phone's sheet. */
const TOUCH = 38

export function Timeline({
  commands,
  phone = false,
  onClose,
}: {
  commands: Commands
  phone?: boolean
  /** Shown as a button that puts the timeline away, where it floats over the canvas. */
  onClose?: () => void
}) {
  const layers = useEditor((e) => e.sprite.layers)
  const frames = useEditor((e) => e.sprite.frames)
  const tags = useEditor((e) => e.sprite.tags)
  const frameIndex = useEditor((e) => e.frameIndex)
  const layerIndex = useEditor((e) => e.layerIndex)
  const playing = useEditor((e) => e.playing)
  const onion = useEditor((e) => e.onion)
  const sideways = useMedia(SIDEWAYS)
  useEditor((e) => e.revision)
  const [editing, setEditing] = useState<string | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const tag = tags.find((t) => t.id === editing)
  const frame = frames[frameIndex]
  const cell = phone ? TOUCH : CELL

  // Keeps the current frame in view while it plays or steps along.
  useEffect(() => {
    grid.current?.querySelector('[data-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [frameIndex])

  const seconds = (frames.reduce((n, f) => n + f.duration, 0) / 1000).toFixed(2)
  const transport = (
    <div className="flex shrink-0 items-center gap-0.5">
      <IconButton
        big={phone}
        icon={ChevronLeft}
        label="Previous frame (,)"
        onClick={commands.previousFrame.run}
      />
      <IconButton
        big={phone}
        icon={playing ? Pause : Play}
        label="Play (Enter)"
        active={playing}
        onClick={commands.play.run}
      />
      <IconButton big={phone} icon={ChevronRight} label="Next frame (.)" onClick={commands.nextFrame.run} />
    </div>
  )
  const actions = (
    <div className={cx('flex shrink-0 items-center gap-0.5', phone && !sideways && 'w-full justify-between')}>
      <IconButton big={phone} icon={Plus} label="New frame (Alt+F)" onClick={commands.newFrame.run} />
      <IconButton
        big={phone}
        icon={Copy}
        label="Duplicate frame (Alt+D)"
        onClick={commands.duplicateFrame.run}
      />
      <IconButton
        big={phone}
        icon={Trash2}
        label="Delete frame"
        disabled={frames.length < 2}
        onClick={commands.deleteFrame.run}
      />
      <IconButton big={phone} icon={TagIcon} label="Tag this frame" onClick={commands.newTag.run} />
      {phone && (
        <IconButton big icon={Ghost} label="Onion skin (O)" active={onion} onClick={commands.onion.run} />
      )}
    </div>
  )
  const duration = frame && (
    <NumberField
      key={frame.id}
      label={phone ? undefined : `Frame ${frameIndex + 1}`}
      value={frame.duration}
      min={10}
      max={10000}
      suffix="ms"
      onChange={(v) => editor.setDuration(frameIndex, v)}
    />
  )
  const tagEditor = tag && (
    <div
      className={cx(
        'flex items-center gap-2',
        phone ? 'flex-wrap border-b border-white/6 px-3 py-2' : 'ml-auto',
      )}
    >
      <input
        key={tag.id}
        defaultValue={tag.name}
        onBlur={(e) => e.target.value !== tag.name && editor.updateTag(tag.id, { name: e.target.value })}
        className="h-7 w-28 rounded-lg border border-ink-600 bg-ink-900 px-2 text-ink-100 outline-none focus:border-accent"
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
        className="h-7 rounded-lg border border-ink-600 bg-ink-900 px-1.5 text-ink-100 outline-none"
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
  )

  return (
    <footer className={cx('flex flex-col overflow-hidden', phone ? 'min-h-0' : 'max-h-64 shrink-0 card')}>
      {phone ? (
        <>
          <div className="shrink-0 border-b border-white/6 px-1 pb-1.5">
            <div className="flex items-center gap-2">
              {transport}
              <div className="leading-tight">
                <p className="font-medium text-ink-100 tabular-nums">
                  {frameIndex + 1} / {frames.length}
                </p>
                <p className="text-[11px] text-ink-400 tabular-nums">{seconds} s</p>
              </div>
              {sideways && (
                <>
                  <span className="mx-1 h-6 border-l border-white/8" />
                  {actions}
                </>
              )}
              <span className="ml-auto pr-1">{duration}</span>
            </div>
            {!sideways && <div className="mt-1">{actions}</div>}
          </div>
          {tagEditor}
        </>
      ) : (
        <div
          onWheel={wheelSideways}
          className="no-scrollbar flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-white/6 px-1 whitespace-nowrap"
        >
          {transport}
          <span className="mx-2 h-5 border-l border-white/8" />
          {actions}
          <span className="mx-2 h-5 border-l border-white/8" />
          {duration}
          <span className="ml-3 text-ink-400 tabular-nums">
            {frames.length} frame{frames.length === 1 ? '' : 's'} · {seconds} s
          </span>
          {tagEditor}
          {onClose && (
            <span className={cx('pl-2', !tag && 'ml-auto')}>
              <IconButton icon={ChevronDown} label="Close the timeline" onClick={onClose} />
            </span>
          )}
        </div>
      )}

      <div ref={grid} className="min-h-0 overflow-auto">
        <div className="relative w-max min-w-full pb-1">
          {tags.length > 0 && (
            <div className={cx('relative', phone ? 'h-7' : 'h-6')} style={{ marginLeft: 'var(--label)' }}>
              {tags.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditing(t.id)}
                  className={cx(
                    'absolute top-1 truncate rounded-sm px-1.5 text-left text-[11px] font-medium',
                    phone ? 'h-5 leading-5' : 'h-4 leading-4',
                    editing === t.id ? 'bg-accent text-ink-950' : 'bg-ink-600 text-ink-100 hover:bg-ink-500',
                  )}
                  style={{ left: t.from * cell + 1, width: (t.to - t.from + 1) * cell - 2, zIndex: i }}
                  title={`${t.name}: frames ${t.from + 1}–${t.to + 1}, ${t.direction}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
          <div
            className={cx('flex items-center', phone ? 'h-7' : 'h-6')}
            style={{ paddingLeft: 'var(--label)' }}
          >
            {frames.map((f, i) => (
              <button
                key={f.id}
                type="button"
                data-current={i === frameIndex || undefined}
                onClick={() => editor.set('frameIndex', i)}
                className={cx(
                  'h-full shrink-0 scroll-ml-(--label) text-[11px] tabular-nums',
                  i === frameIndex ? 'font-semibold text-accent' : 'text-ink-400 hover:text-ink-100',
                )}
                style={{ width: cell }}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {[...layers].reverse().map((l) => {
            const li = layers.indexOf(l)
            const current = li === layerIndex
            return (
              <div
                key={l.id}
                className={cx(
                  'flex items-center',
                  phone ? 'h-10' : 'h-7',
                  current && (phone ? 'bg-white/5' : 'bg-ink-800'),
                )}
              >
                <button
                  type="button"
                  onClick={() => editor.set('layerIndex', li)}
                  className={cx(
                    'sticky left-0 z-10 h-full w-(--label) shrink-0 truncate border-r border-white/6 px-3 text-left',
                    phone ? (current ? 'bg-ink-700' : 'bg-ink-800') : current ? 'bg-ink-800' : 'bg-ink-850',
                    current ? 'text-ink-100' : 'text-ink-400',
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
                        'grid h-full shrink-0 place-items-center border-r',
                        phone ? 'border-white/4' : 'border-ink-800',
                        fi === frameIndex && 'bg-accent-soft',
                      )}
                      style={{ width: cell }}
                    >
                      <span
                        className={cx(
                          'rounded-full',
                          phone ? 'size-3' : 'size-2.5',
                          filled ? 'bg-ink-200' : 'border border-ink-500',
                          fi === frameIndex && current && 'ring-2 ring-accent',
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

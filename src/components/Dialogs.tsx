import { Check as CheckIcon, Copy, FolderOpen, Save, Trash2, X } from 'lucide-react'
import {
  createContext,
  useCallback,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useEditor } from '@/hooks/useEditor'
import { type Backup, deleteBackup, listBackups, openBackup } from '@/lib/autosave'
import { toHex } from '@/lib/color'
import {
  exportImage,
  type ExportOptions,
  exportLogo,
  logoText,
  openAny,
  pickFile,
  spriteFrom,
} from '@/lib/files'
import { colorsOf, hardEdges, reduceColors, resample, toPalette } from '@/lib/image'
import { MAX_COLORS } from '@/lib/io/hwfetch'
import { brush as footprint, line } from '@/lib/draw'
import { curveAt, DEFAULT_PRESSURE, type PressureSettings, PRESETS, stampSize } from '@/lib/pressure'
import { Raster } from '@/lib/raster'
import { Sprite } from '@/lib/sprite'
import { editor } from '@/lib/store'
import { fitView } from './Canvas'
import type { Commands } from './commands'
import { LOGO_LIMIT, TerminalPreview, TooBigForLogo } from './PreviewPanel'
import { css } from './Toolbar'
import { Button, Check, cx, IconButton, NumberField } from './ui'

/** Whether the open dialog is on its way out, and what to call once it has gone. */
export const Leaving = createContext({ leaving: false, gone: () => {} })

function Modal({
  title,
  close,
  children,
  footer,
  onSubmit,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  footer?: ReactNode
  onSubmit?: () => void
  wide?: boolean
}) {
  const { leaving, gone } = useContext(Leaving)
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [close])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit?.()
  }

  return (
    <div
      className={cx(
        'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-6',
        leaving ? 'animate-fade-out' : 'animate-fade',
      )}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-label={title}
        onAnimationEnd={(e) => e.target === e.currentTarget && leaving && gone()}
        className={cx(
          'flex max-h-full w-full flex-col rounded-2xl glass',
          leaving ? 'animate-pop-out' : 'animate-pop',
          wide ? 'max-w-3xl' : 'max-w-md',
        )}
      >
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-white/6 pr-2 pl-4">
          <h2 className="font-semibold text-ink-100">{title}</h2>
          <IconButton icon={X} label="Close" onClick={close} />
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4">{children}</div>
        {footer && (
          <footer className="flex shrink-0 justify-end gap-2 border-t border-white/6 px-4 py-3">
            {footer}
          </footer>
        )}
      </form>
    </div>
  )
}

function Choice<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div className="flex rounded-lg bg-ink-900 p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cx(
            'h-7 flex-1 rounded-md px-2 whitespace-nowrap transition-colors',
            v === value ? 'bg-ink-600 text-ink-100' : 'text-ink-400 hover:text-ink-100',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

const SIZES: [number, number, string][] = [
  [16, 16, '16'],
  [32, 32, '32'],
  [64, 64, '64'],
  [128, 128, '128'],
  [40, 40, 'hwfetch logo'],
]

/** A name box that selects its text when it opens, so typing replaces it. */
function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-ink-400">Name</span>
      <input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        enterKeyHint="done"
        className="h-10 w-full rounded-lg border border-ink-600 bg-ink-900 px-3 text-[15px] text-ink-100 outline-none focus:border-accent"
      />
    </label>
  )
}

export function NewSpriteDialog({ close }: { close: () => void }) {
  const [name, setName] = useState(() => editor.untitled())
  const [width, setWidth] = useState(editor.sprite.width)
  const [height, setHeight] = useState(editor.sprite.height)
  const [background, setBackground] = useState<'clear' | 'secondary'>('clear')

  const create = () => {
    const sprite = new Sprite(width, height)
    sprite.palette = editor.sprite.palette
    if (background === 'secondary') {
      const cel = new Raster(width, height)
      cel.data.fill(editor.secondary)
      sprite.setCel(sprite.layers[0], sprite.frames[0], cel)
    }
    editor.open(sprite, name.trim() || editor.untitled())
    close()
  }

  return (
    <Modal
      title="New sprite"
      close={close}
      onSubmit={create}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" primary>
            Create
          </Button>
        </>
      }
    >
      <NameField value={name} onChange={setName} />
      <div className="flex gap-4">
        <NumberField label="Width" value={width} min={1} max={2048} onChange={setWidth} suffix="px" />
        <NumberField label="Height" value={height} min={1} max={2048} onChange={setHeight} suffix="px" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SIZES.map(([w, h, label]) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              setWidth(w)
              setHeight(h)
            }}
            className={cx(
              'h-7 rounded-md border px-2.5',
              w === width && h === height
                ? 'border-accent text-accent'
                : 'border-ink-600 text-ink-300 hover:text-ink-100',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-1.5">
        <span className="text-ink-400">Background</span>
        <Choice
          value={background}
          onChange={setBackground}
          options={[
            ['clear', 'Transparent'],
            ['secondary', 'Second colour'],
          ]}
        />
      </div>
      <p className="text-ink-400">It opens in a new tab, with this palette.</p>
    </Modal>
  )
}

export function CanvasSizeDialog({ close }: { close: () => void }) {
  const [width, setWidth] = useState(editor.sprite.width)
  const [height, setHeight] = useState(editor.sprite.height)
  const [anchor, setAnchor] = useState<[number, number]>([0.5, 0.5])

  const apply = () => {
    editor.resizeCanvas(width, height, anchor[0], anchor[1])
    editor.set('view', fitView(editor.area.width, editor.area.height))
    close()
  }

  return (
    <Modal
      title="Canvas size"
      close={close}
      onSubmit={apply}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" primary>
            Resize
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-6">
        <div className="space-y-3">
          <NumberField label="Width" value={width} min={1} max={2048} onChange={setWidth} suffix="px" />
          <NumberField label="Height" value={height} min={1} max={2048} onChange={setHeight} suffix="px" />
        </div>
        <div className="space-y-1.5">
          <span className="text-ink-400">Keep the art at</span>
          <div className="grid w-fit grid-cols-3 gap-1">
            {[0, 0.5, 1].flatMap((y) =>
              [0, 0.5, 1].map((x) => (
                <button
                  key={`${x}-${y}`}
                  type="button"
                  title="Anchor"
                  onClick={() => setAnchor([x, y])}
                  className={cx(
                    'size-7 rounded-md border',
                    anchor[0] === x && anchor[1] === y
                      ? 'border-accent bg-accent'
                      : 'border-ink-600 hover:border-ink-400',
                  )}
                />
              )),
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function ExportDialog({ close }: { close: () => void }) {
  const frames = editor.sprite.frames.length
  const tags = editor.sprite.tags
  const { width, height } = editor.sprite
  const [o, setO] = useState<ExportOptions>({
    kind: frames > 1 ? 'gif' : 'png',
    scale: Math.max(1, Math.min(8, Math.floor(512 / Math.max(width, height)))),
    columns: frames,
    json: true,
    from: 0,
    to: frames - 1,
  })
  const set = (change: Partial<ExportOptions>) => setO({ ...o, ...change })
  const count = o.kind === 'png' ? 1 : o.to - o.from + 1
  const columns = Math.max(1, Math.min(o.columns, count))
  const size =
    o.kind === 'sheet'
      ? [width * columns * o.scale, height * Math.ceil(count / columns) * o.scale]
      : [width * o.scale, height * o.scale]
  const range =
    tags.find((t) => t.from === o.from && t.to === o.to)?.id ??
    (o.from === 0 && o.to === frames - 1 ? 'all' : 'custom')

  return (
    <Modal
      title="Export"
      close={close}
      onSubmit={() => {
        void exportImage(editor, o)
        close()
      }}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" primary>
            Export
          </Button>
        </>
      }
    >
      <Choice
        value={o.kind}
        onChange={(kind) => set({ kind })}
        options={[
          ['png', 'PNG'],
          ['gif', 'GIF'],
          ['sheet', 'Sprite sheet'],
          ['frames', 'Frames'],
        ]}
      />
      <p className="text-ink-400">
        {
          {
            png: 'The frame you are on, as a PNG image.',
            gif: 'An animated GIF that loops. Partly transparent pixels become solid or clear.',
            sheet: 'Every frame on one PNG, with a JSON file of where each frame sits, for game engines.',
            frames: 'A zip with a PNG for each frame.',
          }[o.kind]
        }
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <NumberField
          label="Scale"
          value={o.scale}
          min={1}
          max={32}
          onChange={(scale) => set({ scale })}
          suffix="×"
        />
        {o.kind !== 'png' && (
          <label className="flex items-center gap-1.5">
            <span className="text-ink-400">Frames</span>
            <select
              value={range}
              onChange={(e) => {
                const tag = tags.find((t) => t.id === e.target.value)
                set(
                  tag
                    ? { from: tag.from, to: tag.to, columns: tag.to - tag.from + 1 }
                    : { from: 0, to: frames - 1, columns: frames },
                )
              }}
              className="h-7 rounded-md border border-ink-600 bg-ink-850 px-1.5 text-ink-100 outline-none"
            >
              <option value="all">All {frames}</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.from + 1}–{t.to + 1})
                </option>
              ))}
              {range === 'custom' && <option value="custom">Custom</option>}
            </select>
          </label>
        )}
        {o.kind === 'sheet' && (
          <>
            <NumberField
              label="Columns"
              value={columns}
              min={1}
              max={count}
              onChange={(c) => set({ columns: c })}
            />
            <Check checked={o.json} onChange={(json) => set({ json })}>
              JSON data
            </Check>
          </>
        )}
      </div>
      <p className="text-ink-300 tabular-nums">
        {size[0]} × {size[1]} px{o.kind === 'frames' && ` × ${count}`}
      </p>
    </Modal>
  )
}

function makeAccent(color: number) {
  const rest = editor.sprite.palette.filter((c) => (c | 0xff000000) >>> 0 !== color)
  editor.setPalette([color, ...rest], 'hwfetch accent')
}

export function HwfetchDialog({ close }: { close: () => void }) {
  const match = useEditor((e) => e.sprite.match)
  const version = useEditor((e) => e.version)
  const [copied, setCopied] = useState(false)
  const big = useEditor((e) => e.sprite.width > LOGO_LIMIT || e.sprite.height > LOGO_LIMIT)
  const result = useMemo(() => {
    void version
    if (big) return { text: '', colors: [], warnings: [], error: null }
    try {
      return { ...logoText(editor), error: null }
    } catch (e) {
      return { text: '', colors: [], warnings: [], error: (e as Error).message }
    }
  }, [version, big])

  if (big)
    return (
      <Modal title="hwfetch logo" close={close} footer={<Button onClick={close}>Done</Button>}>
        <TooBigForLogo />
      </Modal>
    )

  return (
    <Modal title="hwfetch logo" close={close} wide footer={<Button onClick={close}>Done</Button>}>
      <p className="text-ink-400">
        hwfetch draws two pixels per character, in up to {MAX_COLORS} colours. The first colour is its accent,
        used for the labels; palette order decides it.
      </p>
      <TerminalPreview version={version} />
      <div className="grid gap-4 md:grid-cols-[1fr_15rem]">
        <div className="min-w-0 space-y-2">
          {result.error ? (
            <p className="rounded-md border border-[#ff8f8f55] bg-[#ff8f8f14] p-3 text-[#ffb3b3]">
              {result.error}
            </p>
          ) : (
            <pre className="max-h-48 overflow-auto rounded-md bg-ink-950 p-3 font-mono text-[12px] leading-snug text-ink-200 select-text">
              {result.text}
            </pre>
          )}
          {result.warnings.map((w) => (
            <p key={w} className="text-[#ffd479]">
              {w}
            </p>
          ))}
        </div>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-ink-400">Colours</span>
            <ol className="space-y-1">
              {result.colors.map((c, i) => (
                <li key={c}>
                  <button
                    type="button"
                    disabled={i === 0}
                    title={i === 0 ? undefined : 'Make this the accent'}
                    onClick={() => makeAccent(c)}
                    className="group flex h-6 w-full items-center gap-2 rounded px-1 font-mono text-[12px] hover:bg-ink-700 disabled:hover:bg-transparent"
                  >
                    <span className="w-3 text-ink-400">{i + 1}</span>
                    <span
                      className="size-4 rounded-sm border border-ink-600"
                      style={{ background: css(c) }}
                    />
                    {toHex(c, false)}
                    {i === 0 ? (
                      <span className="ml-auto font-sans text-accent">accent</span>
                    ) : (
                      <span className="ml-auto hidden font-sans text-ink-400 group-hover:inline">
                        make accent
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <label className="block space-y-1.5">
            <span className="text-ink-400">Distro IDs it stands for</span>
            <input
              key={match.join(' ')}
              defaultValue={match.join(' ')}
              placeholder="fedora"
              spellCheck={false}
              onBlur={(e) => {
                const ids = e.target.value.split(/[\s,]+/).filter(Boolean)
                if (ids.join(' ') !== match.join(' ')) editor.setMatch(ids)
              }}
              className="h-8 w-full rounded-md border border-ink-600 bg-ink-850 px-2 font-mono text-ink-100 outline-none placeholder:text-ink-500 focus:border-accent"
            />
            <span className="block text-[12px] text-ink-400">
              The ID= and ID_LIKE= values from os-release.
            </span>
          </label>
          <div className="flex flex-col gap-1.5">
            <Button
              disabled={!!result.error}
              onClick={() => {
                void navigator.clipboard.writeText(result.text).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                })
              }}
            >
              <span className="flex items-center justify-center gap-2">
                {copied ? <CheckIcon size={15} /> : <Copy size={15} />}
                {copied ? 'Copied' : 'Copy text'}
              </span>
            </Button>
            <Button disabled={!!result.error} onClick={() => void exportLogo(editor)}>
              <span className="flex items-center justify-center gap-2">
                <Save size={15} /> Save .txt
              </span>
            </Button>
            <Button
              onClick={() =>
                void pickFile('.txt').then((file) => {
                  if (file) void openAny(editor, file)
                })
              }
            >
              <span className="flex items-center justify-center gap-2">
                <FolderOpen size={15} /> Open a logo…
              </span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

const GROUPS: [string, (keyof Commands)[]][] = [
  [
    'Tools',
    [
      'pencil',
      'eraser',
      'fill',
      'picker',
      'line',
      'rect',
      'ellipse',
      'select',
      'wand',
      'move',
      'pan',
      'swap',
      'smaller',
      'bigger',
    ],
  ],
  ['File', ['new', 'open', 'save', 'saveAs', 'rename', 'export', 'hwfetch']],
  ['Edit', ['undo', 'redo', 'cut', 'copy', 'paste', 'pasteImage', 'clear', 'selectAll', 'deselect']],
  ['Rotate and flip', ['turnCw', 'turnCcw', 'turnFlipH', 'turnFlipV', 'transform']],
  [
    'Frames and layers',
    ['newFrame', 'duplicateFrame', 'previousFrame', 'nextFrame', 'play', 'onion', 'newLayer', 'mergeDown'],
  ],
  ['View', ['zoomIn', 'zoomOut', 'fit', 'grid', 'focus']],
]

export function ShortcutsDialog({ close, commands }: { close: () => void; commands: Commands }) {
  return (
    <Modal title="Keyboard shortcuts" close={close} wide>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {GROUPS.map(([group, ids]) => (
          <section key={group}>
            <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-400 uppercase">
              {group}
            </h3>
            <dl className="space-y-1">
              {ids.map((id) => {
                const c = commands[id]
                return (
                  <div key={id} className="flex justify-between gap-4">
                    <dt className="text-ink-200">{c.label}</dt>
                    <dd>
                      <kbd className="rounded border border-ink-600 bg-ink-900 px-1.5 py-0.5 font-sans text-[11px] text-ink-300">
                        {c.keys}
                      </kbd>
                    </dd>
                  </div>
                )
              })}
            </dl>
          </section>
        ))}
        <section>
          <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-400 uppercase">Mouse</h3>
          <dl className="space-y-1 text-ink-200">
            <div className="flex justify-between gap-4">
              <dt>Second colour</dt>
              <dd className="text-ink-400">Right button</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Pan</dt>
              <dd className="text-ink-400">Space or middle button</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Zoom</dt>
              <dd className="text-ink-400">Wheel</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Straight line from the last point</dt>
              <dd className="text-ink-400">Shift-click</dd>
            </div>
          </dl>
        </section>
      </div>
    </Modal>
  )
}

type Colours = 'keep' | 'reduce' | 'palette'

/** A picture from outside, sized and tidied before it's pasted or made a sprite. */
export function PasteDialog({ source, close }: { source: Raster; close: () => void }) {
  const canvas = editor.sprite
  const ratio = source.width / source.height
  const fit = (w: number, h: number) => {
    const k = Math.min(w / source.width, h / source.height, 1)
    return [Math.max(1, Math.round(source.width * k)), Math.max(1, Math.round(source.height * k))] as const
  }
  const [size, setSize] = useState<readonly [number, number]>(() => fit(canvas.width, canvas.height))
  const [locked, setLocked] = useState(true)
  const [smooth, setSmooth] = useState(true)
  const [hard, setHard] = useState(true)
  const [colors, setColors] = useState<Colours>('keep')
  const [count, setCount] = useState(MAX_COLORS)
  const ref = useRef<HTMLCanvasElement>(null)

  const setWidth = (w: number) => setSize([w, locked ? Math.max(1, Math.round(w / ratio)) : size[1]])
  const setHeight = (h: number) => setSize([locked ? Math.max(1, Math.round(h * ratio)) : size[0], h])

  const result = useMemo(() => {
    let r = resample(source, size[0], size[1], smooth)
    if (hard) r = hardEdges(r)
    if (colors === 'reduce') r = reduceColors(r, count)
    if (colors === 'palette') r = toPalette(r, editor.sprite.palette)
    return r
  }, [source, size, smooth, hard, colors, count])
  const used = useMemo(() => colorsOf(result).length, [result])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = result.width
    c.height = result.height
    const bytes = new Uint8ClampedArray(result.data.buffer.slice(0))
    c.getContext('2d')!.putImageData(new ImageData(bytes, result.width, result.height), 0, 0)
  }, [result])

  const zoom = Math.min(320 / result.width, 220 / result.height)
  const shown = zoom >= 1 ? Math.floor(zoom) : zoom

  const paste = () => {
    const x = Math.floor((canvas.width - result.width) / 2)
    const y = Math.floor((canvas.height - result.height) / 2)
    editor.place(result, x, y)
    close()
  }
  const newSprite = () => {
    editor.open(spriteFrom(result), editor.untitled())
    close()
  }

  return (
    <Modal
      title="Paste image"
      close={close}
      onSubmit={paste}
      wide
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button onClick={newSprite}>New sprite</Button>
          <Button type="submit" primary>
            Paste
          </Button>
        </>
      }
    >
      <p className="text-ink-400 tabular-nums">
        A {source.width} × {source.height} picture; the canvas is {canvas.width} × {canvas.height}.
      </p>
      <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
        <div className="checker grid min-h-56 place-items-center overflow-hidden rounded-md">
          <canvas
            ref={ref}
            className="[image-rendering:pixelated]"
            style={{ width: result.width * shown, height: result.height * shown }}
          />
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <NumberField label="Width" value={size[0]} min={1} max={2048} onChange={setWidth} />
              <NumberField
                label="Height"
                value={size[1]}
                min={1}
                max={2048}
                onChange={setHeight}
                suffix="px"
              />
            </div>
            <Check checked={locked} onChange={setLocked}>
              Keep the proportions
            </Check>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['Fit the canvas', fit(canvas.width, canvas.height)],
                  ['Original', fit(2048, 2048)],
                  ['Half', [Math.max(1, Math.round(size[0] / 2)), Math.max(1, Math.round(size[1] / 2))]],
                ] as const
              ).map(([label, s]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setSize(s)}
                  className="h-7 rounded-md border border-ink-600 px-2.5 text-ink-300 hover:text-ink-100"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-ink-400">Scaling</span>
            <Choice
              value={smooth ? 'smooth' : 'sharp'}
              onChange={(v) => setSmooth(v === 'smooth')}
              options={[
                ['smooth', 'Smooth'],
                ['sharp', 'Sharp'],
              ]}
            />
            <p className="text-[12px] text-ink-400">
              {smooth
                ? 'Averages the pixels each one covers, for pictures.'
                : 'Keeps one pixel from each area, for pixel art that was scaled up.'}
            </p>
          </div>
          <div className="space-y-1.5">
            <span className="text-ink-400">Colours</span>
            <Choice
              value={colors}
              onChange={setColors}
              options={[
                ['keep', 'Keep'],
                ['reduce', 'Reduce'],
                ['palette', 'Palette'],
              ]}
            />
            {colors === 'reduce' && (
              <NumberField label="To" value={count} min={2} max={256} onChange={setCount} suffix="colours" />
            )}
            <p className="text-[12px] text-ink-400 tabular-nums">
              {colors === 'palette' ? 'Each pixel takes the closest palette colour. ' : ''}
              {used} colour{used === 1 ? '' : 's'}
              {used > MAX_COLORS ? `, more than an hwfetch logo's ${MAX_COLORS}` : ''}
            </p>
          </div>
          <Check checked={hard} onChange={setHard}>
            Solid or clear pixels, nothing in between
          </Check>
        </div>
      </div>
    </Modal>
  )
}

export function TileDialog({ close }: { close: () => void }) {
  const [w, setW] = useState(editor.sprite.tile.w)
  const [h, setH] = useState(editor.sprite.tile.h)
  return (
    <Modal
      title="Tile grid"
      close={close}
      onSubmit={() => {
        editor.setTile(w, h)
        editor.set('tileGrid', true)
        close()
      }}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" primary>
            Show
          </Button>
        </>
      }
    >
      <div className="flex gap-4">
        <NumberField label="Width" value={w} min={1} max={512} onChange={setW} suffix="px" />
        <NumberField label="Height" value={h} min={1} max={512} onChange={setH} suffix="px" />
      </div>
      <p className="text-ink-400">
        A line every {w} × {h} pixels, kept with the sprite.
      </p>
    </Modal>
  )
}

export function BackupsDialog({ close }: { close: () => void }) {
  const [list, setList] = useState<Backup[] | null>(null)
  const refresh = () => void listBackups(editor).then(setList)
  useEffect(refresh, [])
  return (
    <Modal title="Backups" close={close} wide footer={<Button onClick={close}>Done</Button>}>
      <p className="text-ink-400">
        Every tab is kept in this browser as you work. These are the ones that are closed, newest first; the
        last {40} stay.
      </p>
      {list === null ? (
        <p className="text-ink-400">Looking…</p>
      ) : list.length === 0 ? (
        <p className="text-ink-300">Nothing yet. Closing a tab puts it here.</p>
      ) : (
        <ul className="divide-y divide-ink-700 rounded-md border border-ink-700">
          {list.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink-100">{b.name}</p>
                <p className="text-[12px] text-ink-400 tabular-nums">
                  {b.width} × {b.height} · {new Date(b.updated).toLocaleString()}
                </p>
              </div>
              <Button
                onClick={() => {
                  void openBackup(editor, b.id).then(close)
                }}
              >
                Open
              </Button>
              <IconButton
                icon={Trash2}
                label={`Delete ${b.name}`}
                onClick={() => {
                  void deleteBackup(b.id).then(refresh)
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function PenDialog({ close }: { close: () => void }) {
  const on = useEditor((e) => e.pressure)
  const s = useEditor((e) => e.pressureSettings)
  const brush = useEditor((e) => e.brushSize)
  const change = (next: Partial<PressureSettings>) => editor.set('pressureSettings', { ...s, ...next })
  const preset = Object.entries(PRESETS).find(([, c]) =>
    c.every((v, i) => Math.abs(v - s.curve[i]) < 0.005),
  )?.[0]
  const percent = (v: number) => `${Math.round(v * 100)}%`

  return (
    <Modal
      title="Pen pressure"
      close={close}
      footer={
        <>
          <Button
            onClick={() =>
              editor.set('pressureSettings', { ...DEFAULT_PRESSURE, curve: [...DEFAULT_PRESSURE.curve] })
            }
          >
            Reset
          </Button>
          <Button primary onClick={close}>
            Done
          </Button>
        </>
      }
    >
      <Check checked={on} onChange={(v) => editor.set('pressure', v)}>
        Pressing harder draws bigger, up to the brush size ({brush} px)
      </Check>
      <div className={cx('space-y-4', !on && 'pointer-events-none opacity-40')}>
        <Choice
          value={preset ?? ''}
          options={Object.keys(PRESETS).map((name) => [name, name] as [string, string])}
          onChange={(name) => change({ curve: [...PRESETS[name as keyof typeof PRESETS]] })}
        />
        <CurveEditor settings={s} onChange={(curve) => change({ curve })} />
        <Slider
          label="Smallest brush"
          value={s.min}
          show={percent(s.min)}
          onChange={(min) => change({ min, max: Math.max(min, s.max) })}
        />
        <Slider
          label="Largest brush"
          value={s.max}
          show={percent(s.max)}
          onChange={(max) => change({ max, min: Math.min(max, s.min) })}
        />
        <Slider
          label="Ignore pressure below"
          value={s.threshold}
          max={0.9}
          show={percent(s.threshold)}
          onChange={(threshold) => change({ threshold, ceiling: Math.max(s.ceiling, threshold + 0.05) })}
        />
        <Slider
          label="Full pressure at"
          value={s.ceiling}
          show={percent(s.ceiling)}
          onChange={(ceiling) => change({ ceiling: Math.max(ceiling, s.threshold + 0.05) })}
        />
        <Slider
          label="Smoothing"
          value={s.smoothing}
          max={0.9}
          show={percent(s.smoothing)}
          onChange={(smoothing) => change({ smoothing })}
        />
        <TestPad settings={s} brush={Math.max(brush, 8)} />
      </div>
    </Modal>
  )
}

function Slider({
  label,
  value,
  show,
  onChange,
  max = 1,
}: {
  label: string
  value: number
  show: string
  onChange: (v: number) => void
  max?: number
}) {
  return (
    <label className="grid grid-cols-[9.5rem_1fr_3rem] items-center gap-3">
      <span className="text-ink-300">{label}</span>
      <input
        type="range"
        min={0}
        max={max}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-accent"
      />
      <span className="text-right text-ink-400 tabular-nums">{show}</span>
    </label>
  )
}

/** The curve from lightest to firmest press, with its two handles to drag. */
function CurveEditor({
  settings,
  onChange,
}: {
  settings: PressureSettings
  onChange: (curve: PressureSettings['curve']) => void
}) {
  const box = useRef<SVGSVGElement>(null)
  const [held, setHeld] = useState<0 | 1 | null>(null)
  const [x1, y1, x2, y2] = settings.curve
  const S = 200
  const at = (x: number, y: number) => [6 + x * S, 6 + (1 - y) * S] as const
  const path = Array.from({ length: 41 }, (_, i) =>
    at(i / 40, curveAt(i / 40, settings.curve)).join(','),
  ).join(' ')
  const move = (e: React.PointerEvent) => {
    if (held === null || !box.current) return
    const r = box.current.getBoundingClientRect()
    const scale = (S + 12) / r.width
    const x = Math.min(1, Math.max(0, ((e.clientX - r.left) * scale - 6) / S))
    const y = Math.min(1, Math.max(0, 1 - ((e.clientY - r.top) * scale - 6) / S))
    onChange(held === 0 ? [x, y, x2, y2] : [x1, y1, x, y])
  }
  const handle = (i: 0 | 1, x: number, y: number) => {
    const [cx, cy] = at(x, y)
    return (
      <circle
        cx={cx}
        cy={cy}
        r={7}
        className="cursor-grab fill-ink-900 stroke-accent active:cursor-grabbing"
        strokeWidth={2}
        onPointerDown={(e) => {
          e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId)
          setHeld(i)
        }}
      />
    )
  }
  const [ox, oy] = at(0, 0)
  const [ex, ey] = at(1, 1)
  return (
    <div className="flex items-center gap-4">
      <svg
        ref={box}
        viewBox={`0 0 ${S + 12} ${S + 12}`}
        className="w-44 shrink-0 touch-none rounded-lg bg-ink-900"
        onPointerMove={move}
        onPointerUp={() => setHeld(null)}
        onPointerCancel={() => setHeld(null)}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} className="stroke-white/6">
            <line x1={at(g, 0)[0]} y1={oy} x2={at(g, 0)[0]} y2={ey} />
            <line x1={ox} y1={at(0, g)[1]} x2={ex} y2={at(0, g)[1]} />
          </g>
        ))}
        <line x1={ox} y1={oy} x2={at(x1, y1)[0]} y2={at(x1, y1)[1]} className="stroke-ink-500" />
        <line x1={ex} y1={ey} x2={at(x2, y2)[0]} y2={at(x2, y2)[1]} className="stroke-ink-500" />
        <polyline points={path} fill="none" className="stroke-accent" strokeWidth={2.5} />
        {handle(0, x1, y1)}
        {handle(1, x2, y2)}
      </svg>
      <p className="text-[12px] text-ink-400">
        Left to right is how hard you press, bottom to top how big the brush gets. Drag the two handles to
        bend it.
      </p>
    </div>
  )
}

/** A strip to draw on with the pen, showing what the settings do. */
function TestPad({ settings, brush }: { settings: PressureSettings; brush: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [reading, setReading] = useState<string | null>(null)
  const felt = useRef(0)
  const unit = 4
  const last = useRef<[number, number] | null>(null)
  // Drawn at the size it's shown, so pixels stay square however wide the window is.
  const attach = useCallback((c: HTMLCanvasElement | null) => {
    ref.current = c
    if (!c) return
    const fit = () => {
      const dpr = window.devicePixelRatio || 1
      const w = Math.round(c.clientWidth * dpr)
      const h = Math.round(c.clientHeight * dpr)
      if (c.width === w && c.height === h) return
      c.width = w
      c.height = h
      c.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const watch = new ResizeObserver(fit)
    watch.observe(c)
    fit()
    return () => watch.disconnect()
  }, [])
  const dab = (e: React.PointerEvent<HTMLCanvasElement>, start: boolean) => {
    const c = ref.current
    if (!c || !e.buttons) return
    const pen = e.pointerType === 'pen'
    const raw = pen ? e.pressure : 1
    felt.current = start ? raw : felt.current + (raw - felt.current) * (1 - settings.smoothing)
    const size = pen ? stampSize(felt.current, brush, settings) : brush
    const r = c.getBoundingClientRect()
    const ctx = c.getContext('2d')!
    // In the pad's own pixels, each `unit` screen pixels square, like a zoomed-in sprite.
    const cx = Math.floor((e.clientX - r.left) / unit)
    const cy = Math.floor((e.clientY - r.top) / unit)
    const from = start || !last.current ? ([cx, cy] as [number, number]) : last.current
    ctx.fillStyle = '#4cc9f0'
    const tip = footprint(size, editor.roundBrush)
    line(from[0], from[1], cx, cy, (px, py) => {
      for (const [dx, dy] of tip) ctx.fillRect((px + dx) * unit, (py + dy) * unit, unit, unit)
    })
    last.current = [cx, cy]
    setReading(
      e.pointerType === 'pen'
        ? `Pressure ${Math.round(raw * 100)}% → ${size} of ${brush} px`
        : 'That was not a pen, so the size stays as it is',
    )
  }
  return (
    <div className="space-y-1.5">
      <canvas
        ref={attach}
        className="checker h-28 w-full touch-none rounded-lg"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          dab(e, true)
        }}
        onPointerMove={(e) => dab(e, false)}
      />
      <div className="flex items-center justify-between text-[12px] text-ink-400">
        <span>{reading ?? 'Try it here with your pen'}</span>
        <button
          type="button"
          className="text-ink-300 hover:text-ink-100"
          onClick={() => {
            const c = ref.current
            c?.getContext('2d')!.clearRect(0, 0, c.clientWidth, c.clientHeight)
            setReading(null)
          }}
        >
          Clear
        </button>
      </div>
    </div>
  )
}

export function RenameDialog({ close }: { close: () => void }) {
  const [name, setName] = useState(editor.name)
  return (
    <Modal
      title="Rename"
      close={close}
      onSubmit={() => {
        editor.rename(name)
        close()
      }}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" primary>
            Rename
          </Button>
        </>
      }
    >
      <NameField value={name} onChange={setName} />
    </Modal>
  )
}

import {
  Check as Check2,
  Circle,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Focus,
  Ghost,
  Grid3x3,
  Hand,
  Maximize,
  Minus,
  PanelRight,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Plus,
  Redo2,
  SlidersHorizontal,
  Slash,
  Square,
  SquareDashed,
  WandSparkles,
  X,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useEditor } from '@/hooks/useEditor'
import type { ToolId } from '@/lib/editor'
import { editor } from '@/lib/store'
import type { Commands } from './commands'
import { Check, cx, IconButton, NumberField, wheelSideways } from './ui'

export const TOOLS: [ToolId, LucideIcon, keyof Commands][] = [
  ['pencil', Pencil, 'pencil'],
  ['eraser', Eraser, 'eraser'],
  ['fill', PaintBucket, 'fill'],
  ['picker', Pipette, 'picker'],
  ['line', Slash, 'line'],
  ['rect', Square, 'rect'],
  ['ellipse', Circle, 'ellipse'],
  ['select', SquareDashed, 'select'],
  ['wand', WandSparkles, 'wand'],
  ['move', Move, 'move'],
  ['pan', Hand, 'pan'],
]

export function ToolButtons({
  commands,
  big,
  skip = [],
  onAgain,
}: {
  commands: Commands
  big?: boolean
  skip?: ToolId[]
  /** Tapping the tool that's already chosen. */
  onAgain?: () => void
}) {
  const tool = useEditor((e) => e.tool)
  return (
    <>
      {TOOLS.filter(([id]) => !skip.includes(id)).map(([id, icon, command]) => (
        <IconButton
          key={id}
          icon={icon}
          size={17}
          big={big}
          label={`${commands[command].label} (${commands[command].keys})`}
          active={tool === id}
          onClick={() => (tool === id && onAgain ? onAgain() : editor.set('tool', id))}
        />
      ))}
    </>
  )
}

/**
 * The two colours as overlapping squares. Their corners follow the 12px rounding of the bar or pill they
 * sit in, 4px further in; the front one is cut out of the back one in the colour of that surface.
 */
export function Swatches({ label, onClick }: { label: string; onClick: () => void }) {
  const primary = useEditor((e) => e.primary)
  const secondary = useEditor((e) => e.secondary)
  const square = 'checker absolute size-6 rounded-lg ring-1 ring-white/20'
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="relative grid size-9 shrink-0 transition duration-150 active:scale-90"
    >
      <span className={cx(square, 'right-0 bottom-0')}>
        <span className="absolute inset-0 rounded-[inherit]" style={{ background: css(secondary) }} />
      </span>
      <span className={cx(square, 'top-0 left-0 shadow-[0_0_0_3px_var(--surface)]')}>
        <span className="absolute inset-0 rounded-[inherit]" style={{ background: css(primary) }} />
      </span>
    </button>
  )
}

export function Toolbar({ commands }: { commands: Commands }) {
  return (
    <aside className="no-scrollbar flex w-11 shrink-0 flex-col items-center gap-0.5 overflow-y-auto card p-1">
      <ToolButtons commands={commands} big />
      <span className="mt-auto pt-2">
        <Swatches label="Swap colours (X)" onClick={commands.swap.run} />
      </span>
    </aside>
  )
}

export function UndoRedo({ commands, big }: { commands: Commands; big?: boolean }) {
  useEditor((e) => e.version)
  return (
    <>
      <IconButton
        icon={Undo2}
        big={big}
        label="Undo (Ctrl+Z)"
        disabled={!editor.history.canUndo}
        onClick={commands.undo.run}
      />
      <IconButton
        icon={Redo2}
        big={big}
        label="Redo (Ctrl+Y)"
        disabled={!editor.history.canRedo}
        onClick={commands.redo.run}
      />
    </>
  )
}

export function ToolName({ commands }: { commands: Commands }) {
  const tool = useEditor((e) => e.tool)
  return <span className="shrink-0 font-medium text-ink-100">{commands[tool].label}</span>
}

/** Whether the tool has settings to show. */
export function hasOptions(tool: ToolId) {
  return !['fill', 'picker', 'move', 'pan'].includes(tool)
}

/** The chosen tool's settings, laid out by whatever holds them. */
export function ToolOptions({
  transform = true,
  commands,
  stacked = false,
}: {
  transform?: boolean
  commands?: Commands
  /** Laid out top to bottom, as in the floating tool settings. */
  stacked?: boolean
}) {
  const tool = useEditor((e) => e.tool)
  const size = useEditor((e) => e.brushSize)
  const round = useEditor((e) => e.roundBrush)
  const perfect = useEditor((e) => e.pixelPerfect)
  const fill = useEditor((e) => e.fillShapes)
  const mirrorX = useEditor((e) => e.mirrorX)
  const mirrorY = useEditor((e) => e.mirrorY)
  const mode = useEditor((e) => e.selectMode)
  const tolerance = useEditor((e) => e.tolerance)
  const contiguous = useEditor((e) => e.contiguous)
  const sampleAll = useEditor((e) => e.sampleAll)
  const pressure = useEditor((e) => e.pressure)

  const brushed = tool === 'pencil' || tool === 'eraser' || tool === 'line'
  return (
    <>
      {brushed && (
        <>
          <NumberField
            label="Size"
            value={size}
            min={1}
            max={64}
            onChange={(v) => editor.set('brushSize', v)}
            suffix="px"
          />
          <Check checked={round} onChange={(v) => editor.set('roundBrush', v)}>
            Round
          </Check>
        </>
      )}
      {tool === 'pencil' && (
        <Check checked={perfect} onChange={(v) => editor.set('pixelPerfect', v)}>
          Pixel-perfect
        </Check>
      )}
      {(tool === 'rect' || tool === 'ellipse') && (
        <Check checked={fill} onChange={(v) => editor.set('fillShapes', v)}>
          Filled
        </Check>
      )}
      {(brushed || tool === 'rect' || tool === 'ellipse') && (
        <div className="flex items-center gap-0.5">
          <span className="mr-1 text-ink-400">Mirror</span>
          <IconButton
            icon={FlipHorizontal}
            label="Mirror left and right"
            active={mirrorX}
            onClick={() => editor.set('mirrorX', !mirrorX)}
          />
          <IconButton
            icon={FlipVertical}
            label="Mirror top and bottom"
            active={mirrorY}
            onClick={() => editor.set('mirrorY', !mirrorY)}
          />
        </div>
      )}
      {(tool === 'pencil' || tool === 'eraser') && (
        <>
          <span className={cx('shrink-0 border-white/10', stacked ? 'w-full border-t' : 'h-5 border-l')} />
          <div className={cx('flex gap-2', stacked ? 'flex-col items-start' : 'items-center')}>
            <Check checked={pressure} onChange={(v) => editor.set('pressure', v)}>
              Pen pressure
            </Check>
            {commands && (
              <button
                type="button"
                onClick={commands.penSettings.run}
                className={cx(
                  'flex h-7 items-center gap-1.5 rounded-lg px-2 text-ink-300 transition-colors hover:bg-ink-700 hover:text-ink-100',
                  stacked && '-ml-2',
                )}
              >
                <SlidersHorizontal size={14} strokeWidth={1.75} />
                Adjust pressure
              </button>
            )}
          </div>
        </>
      )}
      {(tool === 'select' || tool === 'wand') && (
        <div className="flex shrink-0 rounded-md bg-ink-900 p-0.5">
          {(
            [
              ['replace', 'New'],
              ['add', 'Add'],
              ['subtract', 'Subtract'],
              ['intersect', 'Intersect'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => editor.set('selectMode', id)}
              className={cx(
                'h-6 rounded px-2 text-[12px]',
                mode === id ? 'bg-ink-600 text-ink-100' : 'text-ink-400 hover:text-ink-100',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tool === 'wand' && (
        <>
          <NumberField
            label="Tolerance"
            value={tolerance}
            min={0}
            max={255}
            onChange={(v) => editor.set('tolerance', v)}
          />
          <Check checked={contiguous} onChange={(v) => editor.set('contiguous', v)}>
            Connected only
          </Check>
          <Check checked={sampleAll} onChange={(v) => editor.set('sampleAll', v)}>
            All layers
          </Check>
        </>
      )}
      {transform && <TransformControls />}
    </>
  )
}

/** The live transform's angle and scale, with Apply and Cancel. */
export function TransformControls() {
  const tool = useEditor((e) => e.tool)
  useEditor((e) => e.version)
  const transform = editor.transform
  if (tool !== 'move' || !transform) return null
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-ink-300 tabular-nums">
        {Math.round(((((transform.angle * 180) / Math.PI) % 360) + 360) % 360)}° ·{' '}
        {Math.round(transform.sx * 100)}% × {Math.round(transform.sy * 100)}%
      </span>
      <IconButton icon={Check2} label="Apply (Enter)" onClick={() => editor.apply()} />
      <IconButton icon={X} label="Cancel (Esc)" onClick={() => editor.cancelTransform()} />
    </div>
  )
}

/** The transform controls floating over the canvas while something is being transformed. */
export function TransformPill() {
  const tool = useEditor((e) => e.tool)
  useEditor((e) => e.version)
  if (tool !== 'move' || !editor.transform) return null
  return (
    <div className="pointer-events-auto animate-pop rounded-xl glass px-2 py-1">
      <TransformControls />
    </div>
  )
}

export function css(c: number) {
  return `rgba(${c & 0xff}, ${(c >>> 8) & 0xff}, ${(c >>> 16) & 0xff}, ${(c >>> 24) / 255})`
}

export function OptionsBar({ commands, onPanels }: { commands: Commands; onPanels: () => void }) {
  const tool = useEditor((e) => e.tool)
  const grid = useEditor((e) => e.grid)
  const onion = useEditor((e) => e.onion)
  const zoom = useEditor((e) => e.view.zoom)
  useEditor((e) => e.version)
  const transform = editor.transform

  const hint: Partial<Record<ToolId, string>> = {
    fill: 'Alt-click fills that colour everywhere',
    picker: 'Right-click picks the second colour; Alt picks from this layer only',
    select: 'Shift adds to the selection, Alt takes away, both keep the overlap',
    wand: 'Click a colour to select it; Shift adds, Alt takes away',
    move: 'Drag inside to move, a handle to scale (Shift keeps proportions), outside to turn (Shift snaps)',
    pan: 'Or hold Space, or drag with the middle button',
  }

  return (
    <div className="mx-1.5 flex h-9 shrink-0 items-center overflow-hidden card">
      <div
        onWheel={wheelSideways}
        className="no-scrollbar flex h-full min-w-0 flex-1 items-center gap-4 overflow-x-auto px-1 whitespace-nowrap"
      >
        <div className="flex shrink-0 items-center gap-0.5">
          <UndoRedo commands={commands} />
        </div>
        <span className="hidden w-24 shrink-0 font-medium text-ink-100 sm:inline">
          {commands[tool].label}
        </span>
        <ToolOptions commands={commands} />
        {hint[tool] && !(tool === 'move' && transform) && (
          <span className="hidden text-ink-400 xl:inline">{hint[tool]}</span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <IconButton icon={Grid3x3} label="Pixel grid" active={grid} onClick={commands.grid.run} />
          <IconButton icon={Ghost} label="Onion skin (O)" active={onion} onClick={commands.onion.run} />
          <span className="mx-2 h-5 border-l border-white/8" />
          <IconButton icon={Minus} label="Zoom out (-)" onClick={commands.zoomOut.run} />
          <span className="w-12 text-center text-ink-300 tabular-nums">{Math.round(zoom * 100)}%</span>
          <IconButton icon={Plus} label="Zoom in (+)" onClick={commands.zoomIn.run} />
          <IconButton icon={Maximize} label="Fit to window (0)" onClick={commands.fit.run} />
          <IconButton icon={Focus} label="Focus mode (F)" onClick={commands.focus.run} />
        </div>
      </div>
      <span className="flex h-full shrink-0 items-center border-l border-white/6 px-1 lg:hidden">
        <IconButton icon={PanelRight} label="Panels" onClick={onPanels} />
      </span>
    </div>
  )
}

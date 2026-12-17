import {
  Check as Check2,
  Circle,
  Eraser,
  FlipHorizontal,
  FlipVertical,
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
import { Check, cx, IconButton, NumberField } from './ui'

const TOOLS: [ToolId, LucideIcon, keyof Commands][] = [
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

export function Toolbar({ commands }: { commands: Commands }) {
  const tool = useEditor((e) => e.tool)
  const primary = useEditor((e) => e.primary)
  const secondary = useEditor((e) => e.secondary)
  return (
    <aside className="flex w-11 shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-ink-700 bg-ink-850 py-2">
      {TOOLS.map(([id, icon, command]) => (
        <IconButton
          key={id}
          icon={icon}
          size={17}
          label={`${commands[command].label} (${commands[command].keys})`}
          active={tool === id}
          onClick={() => editor.set('tool', id)}
        />
      ))}
      <button
        type="button"
        title="Swap colours (X)"
        onClick={commands.swap.run}
        className="relative mt-auto size-8 shrink-0"
      >
        <span className="checker absolute right-0 bottom-0 size-5 rounded-sm border border-ink-500">
          <span className="block size-full rounded-sm" style={{ background: css(secondary) }} />
        </span>
        <span className="checker absolute top-0 left-0 size-5 rounded-sm border border-ink-300">
          <span className="block size-full rounded-sm" style={{ background: css(primary) }} />
        </span>
      </button>
    </aside>
  )
}

export function css(c: number) {
  return `rgba(${c & 0xff}, ${(c >>> 8) & 0xff}, ${(c >>> 16) & 0xff}, ${(c >>> 24) / 255})`
}

export function OptionsBar({ commands, onPanels }: { commands: Commands; onPanels: () => void }) {
  const tool = useEditor((e) => e.tool)
  const size = useEditor((e) => e.brushSize)
  const round = useEditor((e) => e.roundBrush)
  const perfect = useEditor((e) => e.pixelPerfect)
  const fill = useEditor((e) => e.fillShapes)
  const mirrorX = useEditor((e) => e.mirrorX)
  const mirrorY = useEditor((e) => e.mirrorY)
  const grid = useEditor((e) => e.grid)
  const onion = useEditor((e) => e.onion)
  const zoom = useEditor((e) => e.view.zoom)
  const mode = useEditor((e) => e.selectMode)
  const tolerance = useEditor((e) => e.tolerance)
  const contiguous = useEditor((e) => e.contiguous)
  const sampleAll = useEditor((e) => e.sampleAll)
  useEditor((e) => e.version)
  const canUndo = editor.history.canUndo
  const canRedo = editor.history.canRedo
  const transform = editor.transform

  const brushed = tool === 'pencil' || tool === 'eraser' || tool === 'line'
  const hint: Partial<Record<ToolId, string>> = {
    fill: 'Alt-click fills that colour everywhere',
    picker: 'Right-click picks the second colour; Alt picks from this layer only',
    select: 'Shift adds to the selection, Alt takes away, both keep the overlap',
    wand: 'Click a colour to select it; Shift adds, Alt takes away',
    move: 'Drag inside to move, a handle to scale (Shift keeps proportions), outside to turn (Shift snaps)',
    pan: 'Or hold Space, or drag with the middle button',
  }

  return (
    <div className="flex h-10 shrink-0 items-center border-b border-ink-700 bg-ink-850">
      <div className="flex h-full min-w-0 flex-1 items-center gap-4 overflow-x-auto px-3 whitespace-nowrap">
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton icon={Undo2} label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={commands.undo.run} />
          <IconButton icon={Redo2} label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={commands.redo.run} />
        </div>
        <span className="hidden w-24 shrink-0 font-medium text-ink-100 sm:inline">
          {commands[tool].label}
        </span>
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
        {tool === 'move' && transform && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-ink-300 tabular-nums">
              {Math.round(((((transform.angle * 180) / Math.PI) % 360) + 360) % 360)}° ·{' '}
              {Math.round(transform.sx * 100)}% × {Math.round(transform.sy * 100)}%
            </span>
            <IconButton icon={Check2} label="Apply (Enter)" onClick={() => editor.apply()} />
            <IconButton icon={X} label="Cancel (Esc)" onClick={() => editor.cancelTransform()} />
          </div>
        )}
        {hint[tool] && !(tool === 'move' && transform) && (
          <span className="hidden text-ink-400 xl:inline">{hint[tool]}</span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <IconButton icon={Grid3x3} label="Pixel grid" active={grid} onClick={commands.grid.run} />
          <IconButton icon={Ghost} label="Onion skin (O)" active={onion} onClick={commands.onion.run} />
          <span className="mx-2 h-5 border-l border-ink-700" />
          <IconButton icon={Minus} label="Zoom out (-)" onClick={commands.zoomOut.run} />
          <span className="w-12 text-center text-ink-300 tabular-nums">{zoom * 100}%</span>
          <IconButton icon={Plus} label="Zoom in (+)" onClick={commands.zoomIn.run} />
          <IconButton icon={Maximize} label="Fit to window (0)" onClick={commands.fit.run} />
        </div>
      </div>
      <span className="flex h-full shrink-0 items-center border-l border-ink-700 px-1.5 lg:hidden">
        <IconButton icon={PanelRight} label="Panels" onClick={onPanels} />
      </span>
    </div>
  )
}

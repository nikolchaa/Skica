import { Download, Minus, Plus, Sparkles, Upload } from 'lucide-react'
import { useEditor } from '@/hooks/useEditor'
import { toHex } from '@/lib/color'
import { exportPalette, openFile } from '@/lib/files'
import { editor } from '@/lib/store'
import { css } from './Toolbar'
import { cx, IconButton, Panel } from './ui'

/** Every colour the sprite uses, in the order it first appears. */
function usedColors() {
  const seen = new Set<number>()
  for (let i = 0; i < editor.sprite.frames.length; i++) {
    for (const c of editor.flatten(i)) if (c >>> 24 === 255) seen.add(c)
  }
  return [...seen].slice(0, 256)
}

export function PalettePanel() {
  const palette = useEditor((e) => e.sprite.palette)
  const primary = useEditor((e) => e.primary)
  const secondary = useEditor((e) => e.secondary)
  const inPalette = palette.indexOf(primary)

  return (
    <Panel
      title="Palette"
      actions={
        <>
          <IconButton
            icon={Plus}
            label="Add the colour"
            disabled={inPalette >= 0}
            onClick={() => editor.setPalette([...palette, primary], 'Add colour')}
          />
          <IconButton
            icon={Minus}
            label="Remove the colour"
            disabled={inPalette < 0}
            onClick={() =>
              editor.setPalette(
                palette.filter((_, i) => i !== inPalette),
                'Remove colour',
              )
            }
          />
          <IconButton
            icon={Sparkles}
            label="Use the sprite's colours"
            onClick={() => editor.setPalette(usedColors(), 'Palette from sprite')}
          />
          <IconButton
            icon={Upload}
            label="Load a palette (.gpl, .hex, .pal)"
            onClick={() => void openFile(editor)}
          />
          <IconButton
            icon={Download}
            label="Save the palette (.gpl)"
            onClick={() => void exportPalette(editor, 'gpl')}
          />
        </>
      }
    >
      <div className="grid grid-cols-8 gap-1 px-3 pb-3">
        {palette.map((c, i) => (
          <button
            key={`${i}-${c}`}
            type="button"
            title={`${i + 1}  ${toHex(c)}`}
            onClick={() => editor.set('primary', c)}
            onContextMenu={(e) => {
              e.preventDefault()
              editor.set('secondary', c)
            }}
            className={cx(
              'checker aspect-square overflow-hidden rounded-sm border',
              c === primary
                ? 'border-accent ring-1 ring-accent'
                : c === secondary
                  ? 'border-ink-200'
                  : 'border-ink-700',
            )}
          >
            <span className="block size-full" style={{ background: css(c) }} />
          </button>
        ))}
      </div>
    </Panel>
  )
}

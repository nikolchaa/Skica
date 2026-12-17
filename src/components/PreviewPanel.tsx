import { Terminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { alpha } from '@/lib/color'
import { MAX_COLORS } from '@/lib/io/hwfetch'
import { editor } from '@/lib/store'
import { css } from './Toolbar'
import { cx, IconButton, Panel } from './ui'

export function PreviewPanel({ onLogo }: { onLogo: () => void }) {
  const [mode, setMode] = useState<'sprite' | 'terminal'>('sprite')
  const version = useEditor((e) => e.version)

  return (
    <Panel
      title="Preview"
      className="border-b-0"
      actions={
        <>
          <button
            type="button"
            onClick={() => setMode('sprite')}
            className={cx(
              'h-6 rounded px-2 text-[12px]',
              mode === 'sprite' ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100',
            )}
          >
            Sprite
          </button>
          <button
            type="button"
            onClick={() => setMode('terminal')}
            className={cx(
              'h-6 rounded px-2 text-[12px]',
              mode === 'terminal' ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100',
            )}
          >
            hwfetch
          </button>
          <IconButton icon={Terminal} label="hwfetch logo… (Ctrl+Shift+E)" onClick={onLogo} />
        </>
      }
    >
      <div className="px-3 pb-3">
        {mode === 'sprite' ? (
          <SpritePreview version={version} />
        ) : (
          <TerminalPreview version={version} fit={264} />
        )}
      </div>
    </Panel>
  )
}

function SpritePreview({ version }: { version: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = ref.current
      if (!canvas) return
      const { width, height } = editor.sprite
      const scale = Math.max(1, Math.min(8, Math.floor(232 / Math.max(width, height))))
      canvas.width = width
      canvas.height = height
      canvas.style.width = `${width * scale}px`
      canvas.style.height = `${height * scale}px`
      const pixels = editor.flatten()
      canvas
        .getContext('2d')!
        .putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0)
    })
    return () => cancelAnimationFrame(raf)
  }, [version])
  return (
    <div className="grid min-h-24 place-items-center rounded-md bg-ink-950 p-3">
      <canvas ref={ref} className="checker [image-rendering:pixelated]" />
    </div>
  )
}

const INFO: [string, string][] = [
  ['OS', 'Linux'],
  ['Kernel', '7.3.8'],
  ['Shell', 'zsh 5.9'],
  ['CPU', '16 threads'],
  ['Memory', '9.6 / 31 GiB'],
  ['Disk', '412 / 931 GiB'],
]

/** The logo beside sample info lines, the way hwfetch prints it, scaled to fit `fit` pixels. */
export function TerminalPreview({ version, fit }: { version: number; fit: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState({ width: 1, lines: 1, colors: 0, accent: null as number | null })

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = ref.current
      if (!canvas) return
      const { width, height } = editor.sprite
      const pixels = editor.flatten().map((c) => (alpha(c) >= 128 ? (c | 0xff000000) >>> 0 : 0))
      const lines = Math.ceil(height / 2)
      canvas.width = width
      canvas.height = lines * 2
      const image = new ImageData(width, lines * 2)
      new Uint32Array(image.data.buffer).set(pixels)
      canvas.getContext('2d')!.putImageData(image, 0, 0)

      const used = new Set(pixels.filter((c) => c !== 0))
      const accent = editor.sprite.palette.map((c) => (c | 0xff000000) >>> 0).find((c) => used.has(c))
      setState({ width, lines, colors: used.size, accent: accent ?? used.values().next().value ?? null })
    })
    return () => cancelAnimationFrame(raf)
  }, [version])

  const accent = state.accent === null ? '#e5e7eb' : css(state.accent)
  const fontSize = Math.max(4, Math.min(13, (fit - 24) / ((state.width + 23) * 0.62)))
  return (
    <div className="space-y-2">
      <div
        className="flex gap-[2ch] overflow-hidden rounded-md bg-[#0c0c0c] p-3 font-mono leading-[1.2] text-[#d4d4d4]"
        style={{ fontSize }}
      >
        <canvas
          ref={ref}
          className="shrink-0 [image-rendering:pixelated]"
          style={{ width: `${state.width}ch`, height: `${state.lines * 1.2}em` }}
        />
        <div className="whitespace-pre">
          <div className="font-bold" style={{ color: accent }}>
            user@host
          </div>
          <div>---------</div>
          {INFO.map(([key, value]) => (
            <div key={key}>
              <span className="font-bold" style={{ color: accent }}>
                {key.padEnd(8)}
              </span>
              {value}
            </div>
          ))}
        </div>
      </div>
      <p className={cx('text-[12px]', state.colors > MAX_COLORS ? 'text-[#ff8f8f]' : 'text-ink-400')}>
        {state.colors} of {MAX_COLORS} colours
        {state.colors > MAX_COLORS && ', too many for an hwfetch logo'} · {state.width} × {state.lines} cells
      </p>
    </div>
  )
}

import { Moon, Sun, Terminal } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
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
        {mode === 'sprite' ? <SpritePreview version={version} /> : <TerminalPreview version={version} />}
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
      // Whole steps when the sprite is small enough to grow; big ones shrink to fit.
      const fit = 232 / Math.max(width, height)
      const scale = fit >= 1 ? Math.min(8, Math.floor(fit)) : fit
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

type Platform = 'linux' | 'macos' | 'windows'

/** What the preview shows, kept between visits and shared by every preview. */
const settings = (() => {
  const saved = JSON.parse(localStorage.getItem('skica.preview') ?? '{}') as {
    platform?: Platform
    light?: boolean
  }
  let value = { platform: saved.platform ?? ('linux' as Platform), light: saved.light ?? false }
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(change: Partial<typeof value>) {
      value = { ...value, ...change }
      localStorage.setItem('skica.preview', JSON.stringify(value))
      listeners.forEach((l) => l())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
})()

/** Lines like hwfetch's defaults on each system, with made-up values. */
const SAMPLES: Record<Platform, { title: string; lines: [string, string][] }> = {
  linux: {
    title: 'user@linux',
    lines: [
      ['OS', 'Linux 6.17 x86_64'],
      ['Host', 'Framework Laptop 13'],
      ['Kernel', '6.17.4'],
      ['Uptime', '2 hours, 14 mins'],
      ['Packages', '2104 (rpm), 12 (flatpak)'],
      ['Shell', 'zsh 5.9'],
      ['Display', '2880x1920 @ 120 Hz [Built-in]'],
      ['DE', 'GNOME 49'],
      ['Terminal', 'kitty'],
      ['CPU', 'AMD Ryzen 7 7840U (16) @ 5.13 GHz'],
      ['GPU', 'AMD Radeon 780M [Integrated]'],
      ['Memory', '9.62 GiB / 31.20 GiB (31%)'],
      ['Disk (/)', '412 GiB / 931 GiB (44%)'],
    ],
  },
  macos: {
    title: 'user@macbook',
    lines: [
      ['OS', 'macOS 15.2 (Sequoia) arm64'],
      ['Host', 'Apple MacBook Air'],
      ['Kernel', '24.2.0'],
      ['Uptime', '3 days, 2 hours'],
      ['Packages', '142 (brew)'],
      ['Shell', 'zsh 5.9'],
      ['Display', '2560x1664 @ 60 Hz [Built-in]'],
      ['DE', 'Aqua'],
      ['Terminal', 'iTerm2'],
      ['CPU', 'Apple M3 (8) @ 4.05 GHz'],
      ['GPU', 'Apple M3 [Integrated]'],
      ['Memory', '11.20 GiB / 16.00 GiB (70%)'],
      ['Disk (/)', '238 GiB / 460 GiB (52%)'],
    ],
  },
  windows: {
    title: 'user@desktop',
    lines: [
      ['OS', 'Windows 11 Pro 24H2 x86_64'],
      ['Host', 'Micro-Star MS-7D75'],
      ['Kernel', '26100'],
      ['Uptime', '1 day, 4 hours'],
      ['Packages', '35 (scoop)'],
      ['Display', '2560x1440 @ 165 Hz [External]'],
      ['Theme', 'Windows (Dark)'],
      ['Terminal', 'Windows Terminal'],
      ['CPU', 'Intel Core i7-14700K (28) @ 5.60 GHz'],
      ['GPU', 'NVIDIA GeForce RTX 4070 [Discrete]'],
      ['Memory', '14.20 GiB / 31.80 GiB (45%)'],
      ['Disk (C:\\)', '512 GiB / 953 GiB (54%)'],
    ],
  },
}

/** A dark and a light terminal: background, text, then the 16 palette colours. */
const TERMINALS = {
  dark: {
    bg: '#1c1c1f',
    fg: '#ffffff',
    palette:
      '#241f31 #c01c28 #2ec27e #f5c211 #1e78e4 #9841bb #0ab9dc #c0bfbc #5e5c64 #ed333b #57e389 #f8e45c #51a1ff #c061cb #4fd2fd #f6f5f4',
  },
  light: {
    bg: '#ffffff',
    fg: '#1d1d20',
    palette:
      '#1d1d20 #c01c28 #26a269 #a2734c #12488b #a347ba #2aa1b3 #cfcfcf #5d5d5d #f66151 #33d17a #e9ad0c #2a7bde #c061cb #33c7de #ffffff',
  },
}

/** hwfetch's usage colours: green below 50%, yellow below 80%, red above. */
function Value({ text, palette }: { text: string; palette: string[] }) {
  const match = text.match(/^(.*\()(\d+)(%\).*)$/)
  if (!match) return <>{text}</>
  const percent = Number(match[2])
  const color = palette[percent < 50 ? 2 : percent < 80 ? 3 : 1]
  return (
    <>
      {match[1]}
      <span style={{ color }}>{match[2]}%</span>
      {match[3].slice(1)}
    </>
  )
}

let measured = 0

/** WCAG contrast between a colour and a `#rrggbb` background. */
function contrast(color: number, background: string) {
  const luminance = (r: number, g: number, b: number) => {
    const f = (v: number) => {
      const c = v / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const n = parseInt(background.slice(1), 16)
  const a = luminance(color & 0xff, (color >>> 8) & 0xff, (color >>> 16) & 0xff)
  const b = luminance(n >> 16, (n >> 8) & 0xff, n & 0xff)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** How wide a character of the monospace font is, as a share of its size. */
function charWidth() {
  if (!measured) {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-mono') || 'monospace'
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = `100px ${family}`
    measured = ctx.measureText('0'.repeat(10)).width / 1000 || 0.6
  }
  return measured
}

/** The logo beside lines like hwfetch's, filling the width it's given. */
/** Beyond this, a logo would be far wider than a terminal has room for beside the system details. */
export const LOGO_LIMIT = 64

export function TooBigForLogo() {
  const width = useEditor((e) => e.sprite.width)
  const height = useEditor((e) => e.sprite.height)
  return (
    <div className="space-y-1 rounded-md bg-ink-950 p-3 text-[12px] text-ink-400">
      <p className="text-ink-200">
        Too big for an hwfetch logo at {width} × {height}
      </p>
      <p>
        hwfetch draws two pixels per character, so logos look best up to 40 × 40 and the preview stops at{' '}
        {LOGO_LIMIT} × {LOGO_LIMIT}. Sprite → Canvas size or Scale brings it down.
      </p>
    </div>
  )
}

export function TerminalPreview({ version }: { version: number }) {
  const big = useEditor((e) => e.sprite.width > LOGO_LIMIT || e.sprite.height > LOGO_LIMIT)
  return big ? <TooBigForLogo /> : <LogoPreview version={version} />
}

function LogoPreview({ version }: { version: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const { platform, light } = useSyncExternalStore(settings.subscribe, settings.get)
  const [state, setState] = useState({ width: 1, lines: 1, colors: 0, accent: null as number | null })
  const [room, setRoom] = useState(260)
  const ratio = charWidth()

  useEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => setRoom(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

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

  const term = TERMINALS[light ? 'light' : 'dark']
  const palette = term.palette.split(' ')
  const sample = SAMPLES[platform]
  const accent = state.accent === null ? term.fg : css(state.accent)
  const text = sample.lines.map(([k, v]) => `${k}: ${v}`)
  const columns = state.width + 3 + Math.max(sample.title.length, ...text.map((t) => t.length), 24)
  // 12px of padding on each side.
  const fontSize = Math.max(3, Math.min(15, (room - 24) / (columns * ratio)))

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        {(
          [
            ['linux', 'Linux'],
            ['macos', 'macOS'],
            ['windows', 'Windows'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => settings.set({ platform: id })}
            className={cx(
              'h-6 rounded px-2 text-[12px]',
              platform === id ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100',
            )}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto">
          <IconButton
            icon={light ? Sun : Moon}
            size={14}
            label={light ? 'Light terminal' : 'Dark terminal'}
            onClick={() => settings.set({ light: !light })}
          />
        </span>
      </div>
      <div
        ref={box}
        className="flex overflow-hidden rounded-md p-3 font-mono leading-[1.2] whitespace-pre"
        style={{ fontSize, background: term.bg, color: term.fg }}
      >
        <canvas
          ref={ref}
          className="shrink-0 [image-rendering:pixelated]"
          style={{ width: `${state.width}ch`, height: `${state.lines * 1.2}em`, marginRight: '3ch' }}
        />
        <div>
          <div className="font-bold" style={{ color: accent }}>
            {sample.title}
          </div>
          <div>{'-'.repeat(sample.title.length)}</div>
          {sample.lines.map(([key, value]) => (
            <div key={key}>
              <span className="font-bold" style={{ color: accent }}>
                {key}
              </span>
              : <Value text={value} palette={palette} />
            </div>
          ))}
          <div>&nbsp;</div>
          {[0, 8].map((row) => (
            <div key={row} className="flex">
              {palette.slice(row, row + 8).map((c) => (
                <span key={c + row} style={{ background: c }}>
                  {'   '}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      {state.accent !== null && contrast(state.accent, term.bg) < 1.6 && (
        <p className="text-[12px] text-[#ffd479]">
          The labels take the logo's first colour, which barely shows on a {light ? 'light' : 'dark'}{' '}
          terminal.
        </p>
      )}
      <p className={cx('text-[12px]', state.colors > MAX_COLORS ? 'text-[#ff8f8f]' : 'text-ink-400')}>
        {state.colors} of {MAX_COLORS} colours
        {state.colors > MAX_COLORS && ', too many for an hwfetch logo'} · {state.width} × {state.lines} cells
      </p>
    </div>
  )
}

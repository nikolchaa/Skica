import type { LucideIcon } from 'lucide-react'
import { type ReactNode, useRef, useState, type WheelEvent } from 'react'
import { SIDEWAYS, useMedia } from '@/hooks/useMedia'

/** Lets a plain mouse wheel scroll a row that only scrolls sideways. */
/** Sets which edges of a scrolling box fade, from whether there's more to scroll past them. */
export function fadeEdges(el: HTMLElement) {
  const more = el.scrollHeight - el.clientHeight - el.scrollTop
  el.style.setProperty('--fade-top', el.scrollTop > 1 ? '12px' : '0px')
  el.style.setProperty('--fade-bottom', more > 1 ? '16px' : '0px')
}

/** For a ref: fades a scrolling box's edges now and whenever its size or contents change. */
export function fade(el: HTMLElement | null) {
  if (!el) return
  const update = () => fadeEdges(el)
  const watch = new ResizeObserver(update)
  watch.observe(el)
  for (const child of el.children) watch.observe(child)
  update()
  return () => watch.disconnect()
}

export function wheelSideways(e: WheelEvent<HTMLElement>) {
  const row = e.currentTarget
  if (e.deltaY && !e.deltaX && row.scrollWidth > row.clientWidth) row.scrollLeft += e.deltaY
}

export function cx(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(' ')
}

export function IconButton({
  icon: Icon,
  label,
  onClick,
  active = false,
  disabled = false,
  size = 16,
  big = false,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  size?: number
  /** A finger-sized target. */
  big?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'grid shrink-0 place-items-center rounded-lg transition duration-150 active:scale-90 disabled:opacity-30 disabled:active:scale-100',
        big ? 'size-9' : 'size-7',
        active ? 'bg-accent-soft text-accent' : 'text-ink-300 hover:bg-ink-700 hover:text-ink-100',
      )}
    >
      <Icon size={big ? Math.max(size, 19) : size} strokeWidth={1.75} />
    </button>
  )
}

export function Panel({
  title,
  actions,
  children,
  className,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('shrink-0 card pb-1', className)}>
      <header className="flex h-8 items-center justify-between px-3">
        <h2 className="text-[11px] font-semibold tracking-wider text-ink-400 uppercase">{title}</h2>
        <div className="flex items-center gap-0.5">{actions}</div>
      </header>
      {children}
    </section>
  )
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  suffix,
  className,
  label,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  suffix?: string
  className?: string
  label?: string
}) {
  // What's typed, while it's being typed: it can be empty or past the limits until the field is left.
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (n: number) => Math.min(max ?? n, Math.max(min ?? n, n))
  return (
    <label className={cx('flex items-center gap-1.5', className)}>
      {label && <span className="text-ink-400">{label}</span>}
      <input
        type="number"
        inputMode="numeric"
        value={draft ?? value}
        min={min}
        max={max}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(clamp(n))
        }}
        onBlur={() => {
          if (draft !== null && (draft.trim() === '' || !Number.isFinite(Number(draft))))
            onChange(min ?? value)
          setDraft(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-7 w-14 rounded-lg border border-ink-600 bg-ink-900 px-2 text-ink-100 tabular-nums transition-colors outline-none focus:border-accent"
      />
      {suffix && <span className="text-ink-400">{suffix}</span>}
    </label>
  )
}

export function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-ink-300 hover:text-ink-100">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-accent"
      />
      {children}
    </label>
  )
}

export function Button({
  children,
  onClick,
  primary = false,
  disabled = false,
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  primary?: boolean
  disabled?: boolean
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'h-8 rounded-lg px-3 font-medium transition duration-150 active:scale-[0.97] disabled:opacity-40',
        primary ? 'bg-accent text-ink-950 hover:bg-[#6fd6f5]' : 'bg-ink-700 text-ink-100 hover:bg-ink-600',
      )}
    >
      {children}
    </button>
  )
}

/** Slides up from the bottom, or in from the right on a phone held sideways. Drag the handle down to close it. */
export function Sheet({
  label,
  close,
  children,
  bottom = false,
  dim = true,
}: {
  label: string
  close: () => void
  children: ReactNode
  /** Rises from the bottom across the whole width even on a phone held sideways. */
  bottom?: boolean
  /** Darkens what's behind; without it the canvas stays in full view. */
  dim?: boolean
}) {
  const short = useMedia(SIDEWAYS)
  const sideways = short && !bottom
  const [leaving, setLeaving] = useState(false)
  const [pull, setPull] = useState<{ from: number; by: number } | null>(null)
  const moved = useRef(false)
  const leave = () => setLeaving(true)

  return (
    <>
      <div
        className={cx(
          'fixed inset-0 z-30',
          dim && 'bg-black/50 backdrop-blur-[2px]',
          leaving ? 'animate-fade-out' : 'animate-fade',
        )}
        onClick={leave}
      />
      <div
        aria-label={label}
        onAnimationEnd={(e) => leaving && e.target === e.currentTarget && close()}
        style={pull ? { transform: `translateY(${pull.by}px)` } : undefined}
        className={cx(
          'fixed z-40 flex flex-col overflow-hidden glass',
          !pull && 'transition-transform duration-200',
          sideways
            ? cx(
                'inset-y-2 right-2 w-72 max-w-[85vw] rounded-[20px]',
                leaving ? 'animate-drawer-out' : 'animate-drawer',
              )
            : cx(
                'inset-x-2 bottom-2 rounded-[20px]',
                short ? 'max-h-[86dvh]' : 'max-h-[72dvh]',
                leaving ? 'animate-sheet-out' : 'animate-sheet',
              ),
        )}
      >
        {!sideways && (
          <button
            type="button"
            aria-label="Close"
            onClick={() => !moved.current && leave()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              moved.current = false
              setPull({ from: e.clientY, by: 0 })
            }}
            onPointerMove={(e) => {
              if (!pull) return
              const by = Math.max(0, e.clientY - pull.from)
              if (by > 4) moved.current = true
              setPull({ ...pull, by })
            }}
            onPointerUp={() => {
              // Past the line it slides away from where it was let go; short of it, it springs back.
              if (pull && pull.by > 80) leave()
              else setPull(null)
            }}
            onPointerCancel={() => setPull(null)}
            className="grid h-7 shrink-0 cursor-grab touch-none place-items-center"
          >
            <span className="h-1 w-10 rounded-full bg-ink-500" />
          </button>
        )}
        <div
          ref={fade}
          onScroll={(e) => fadeEdges(e.currentTarget)}
          className={cx('flex min-h-0 flex-col gap-2 overflow-y-auto scroll-fade p-2', !sideways && 'pt-0')}
        >
          {children}
        </div>
      </div>
    </>
  )
}

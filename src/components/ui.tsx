import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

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
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  size?: number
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
        'grid size-7 shrink-0 place-items-center rounded-md transition-colors disabled:opacity-30',
        active ? 'bg-accent-soft text-accent' : 'text-ink-300 hover:bg-ink-700 hover:text-ink-100',
      )}
    >
      <Icon size={size} strokeWidth={1.75} />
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
    <section className={cx('border-b border-ink-700', className)}>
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
  return (
    <label className={cx('flex items-center gap-1.5', className)}>
      {label && <span className="text-ink-400">{label}</span>}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (Number.isFinite(n)) onChange(Math.min(max ?? n, Math.max(min ?? n, n)))
        }}
        className="h-7 w-14 rounded-md border border-ink-600 bg-ink-850 px-2 text-ink-100 tabular-nums outline-none focus:border-accent"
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
        'h-8 rounded-md px-3 font-medium transition-colors disabled:opacity-40',
        primary ? 'bg-accent text-ink-950 hover:bg-[#6fd6f5]' : 'bg-ink-700 text-ink-100 hover:bg-ink-600',
      )}
    >
      {children}
    </button>
  )
}

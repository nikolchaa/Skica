import { useEffect } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { editor } from '@/lib/store'
import { cx } from './ui'

/** The status bar's messages, for screens without one. */
export function Toast({ className }: { className?: string }) {
  const message = useEditor((e) => e.message)

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => editor.set('message', ''), 2600)
    return () => clearTimeout(t)
  }, [message])

  if (!message) return null
  return (
    <div
      className={cx(
        'pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4',
        className ?? 'bottom-3',
      )}
    >
      <span
        key={message}
        className="animate-toast truncate rounded-full glass px-3.5 py-1.5 text-[12px] text-ink-100 motion-reduce:animate-none"
      >
        {message}
      </span>
    </div>
  )
}

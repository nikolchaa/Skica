import { useEffect } from 'react'
import { useEditor } from '@/hooks/useEditor'
import { editor } from '@/lib/store'

export function StatusBar() {
  const hover = useEditor((e) => e.hover)
  const width = useEditor((e) => e.sprite.width)
  const height = useEditor((e) => e.sprite.height)
  const frame = useEditor((e) => e.frameIndex)
  const frames = useEditor((e) => e.sprite.frames.length)
  const selection = useEditor((e) => e.selection)
  const message = useEditor((e) => e.message)

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => editor.set('message', ''), 3500)
    return () => clearTimeout(t)
  }, [message])

  const inside = hover && hover[0] >= 0 && hover[1] >= 0 && hover[0] < width && hover[1] < height
  return (
    <div className="flex h-6 shrink-0 items-center gap-5 border-t border-ink-700 bg-ink-850 px-3 text-[12px] text-ink-400 tabular-nums">
      <span className="w-20">{inside ? `${hover[0]}, ${hover[1]}` : '–'}</span>
      <span>
        {width} × {height}
      </span>
      {selection && (
        <span>
          Selection {selection.w} × {selection.h}
        </span>
      )}
      <span>
        Frame {frame + 1} / {frames}
      </span>
      <span className="ml-auto text-ink-200">{message}</span>
    </div>
  )
}

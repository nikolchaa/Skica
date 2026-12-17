import { useEffect } from 'react'
import { editor } from '@/lib/store'
import { useEditor } from './useEditor'

export function usePlayback() {
  const playing = useEditor((e) => e.playing)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    let carry = 0
    const tick = (now: number) => {
      const before = editor.frameIndex
      carry = editor.advance(carry + now - last)
      last = now
      if (editor.frameIndex !== before) editor.emit('all')
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])
}

import { useSyncExternalStore } from 'react'
import type { Editor } from '@/lib/editor'
import { editor } from '@/lib/store'

/** Re-renders only when what `select` returns changes, so it must return stored values, not new ones. */
export function useEditor<T>(select: (e: Editor) => T): T {
  return useSyncExternalStore(editor.subscribe, () => select(editor))
}

import type { Editor } from './editor'
import { sanitize } from './pressure'

const KEY = 'skica.settings'

const KEPT = [
  'tool',
  'brushSize',
  'roundBrush',
  'pixelPerfect',
  'fillShapes',
  'mirrorX',
  'mirrorY',
  'selectMode',
  'tolerance',
  'contiguous',
  'sampleAll',
  'primary',
  'secondary',
  'grid',
  'onion',
  'rulers',
  'tileGrid',
  'centre',
  'focus',
  'pressure',
  'pressureSettings',
] as const satisfies readonly (keyof Editor)[]

type Saved = Partial<Record<(typeof KEPT)[number], unknown>>

function pick(editor: Editor) {
  return Object.fromEntries(KEPT.map((key) => [key, editor[key]])) as Saved
}

/** Puts back the tools and preferences of the last visit. A phone keeps its own view of rulers and focus mode. */
export function loadSettings(editor: Editor, phone: boolean) {
  let saved: Saved
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved
  } catch {
    return
  }
  // Settings 0.2.0 kept on their own.
  if (saved.focus === undefined && localStorage.getItem('skica.focus') === '1') saved.focus = true
  const target = editor as unknown as Record<string, unknown>
  for (const key of KEPT) {
    if (phone && (key === 'rulers' || key === 'focus')) continue
    const value = saved[key]
    if (value === undefined) continue
    if (key === 'pressureSettings') target[key] = sanitize(value)
    else if (typeof value === typeof target[key]) target[key] = value
  }
  editor.brushSize = Math.min(64, Math.max(1, Math.round(editor.brushSize)))
}

/** Saves the settings shortly after any of them changes. */
export function keepSettings(editor: Editor) {
  let last = JSON.stringify(pick(editor))
  let timer = 0
  const unsubscribe = editor.subscribe(() => {
    const now = JSON.stringify(pick(editor))
    if (now === last) return
    last = now
    clearTimeout(timer)
    timer = window.setTimeout(() => localStorage.setItem(KEY, now), 300)
  })
  return () => {
    clearTimeout(timer)
    unsubscribe()
  }
}

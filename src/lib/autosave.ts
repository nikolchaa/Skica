import type { Editor } from './editor'
import { parse, serialize } from './io/project'
import type { Sprite } from './sprite'

const DATABASE = 'skica'
const STORE = 'autosave'

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

interface Saved {
  name: string
  text: string
  saved: boolean
}

export async function restore(): Promise<{ sprite: Sprite; name: string; saved: boolean } | null> {
  try {
    const saved = await run<Saved | undefined>('readonly', (s) => s.get('current'))
    return saved ? { sprite: parse(saved.text), name: saved.name, saved: saved.saved ?? true } : null
  } catch {
    return null
  }
}

/** Keeps the open document in IndexedDB, a second after each change. */
export function autosave(editor: Editor) {
  let revision = editor.revision
  let saved = editor.saved
  let timer = 0
  const write = () => {
    clearTimeout(timer)
    timer = 0
    const record: Saved = { name: editor.name, text: serialize(editor.sprite), saved: editor.saved }
    run('readwrite', (s) => s.put(record, 'current')).catch(() => {})
  }
  const hidden = () => document.visibilityState === 'hidden' && timer && write()
  const unsubscribe = editor.subscribe(() => {
    if (editor.revision === revision && editor.saved === saved) return
    revision = editor.revision
    saved = editor.saved
    clearTimeout(timer)
    timer = window.setTimeout(write, 1000)
  })
  document.addEventListener('visibilitychange', hidden)
  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', hidden)
  }
}

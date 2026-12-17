import type { Editor } from './editor'
import { parse, serialize } from './io/project'
import type { Sprite } from './sprite'

const DATABASE = 'skica'
/** Holds the open tabs as `session` (and the single document earlier versions kept). */
const SESSION = 'autosave'
/** One record per document, open or closed; the closed ones are the backups. */
const DOCS = 'docs'
const KEEP = 40

interface Saved {
  id: string
  name: string
  saved: boolean
  text: string
  updated: number
  width: number
  height: number
}

interface Session {
  ids: string[]
  active: string
}

export type Backup = Omit<Saved, 'text' | 'saved'>

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(SESSION)) db.createObjectStore(SESSION)
      if (!db.objectStoreNames.contains(DOCS)) db.createObjectStore(DOCS, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(store, mode).objectStore(store))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Opens the tabs of the last visit, or the one document earlier versions kept. */
export async function restore(editor: Editor): Promise<void> {
  try {
    const session = await run<Session | undefined>(SESSION, 'readonly', (s) => s.get('session'))
    if (session) {
      const records = await Promise.all(
        session.ids.map((id) => run<Saved | undefined>(DOCS, 'readonly', (s) => s.get(id))),
      )
      const docs = records.flatMap((r) => {
        if (!r) return []
        try {
          return [{ id: r.id, name: r.name, saved: r.saved, sprite: parse(r.text) }]
        } catch {
          return []
        }
      })
      editor.restoreTabs(
        docs,
        docs.findIndex((d) => d.id === session.active),
      )
      return
    }
    const old = await run<{ name: string; text: string; saved?: boolean } | undefined>(
      SESSION,
      'readonly',
      (s) => s.get('current'),
    )
    if (old) {
      editor.load(parse(old.text), old.name === 'untitled' ? 'Untitled 1' : old.name)
      editor.saved = old.saved ?? true
    }
  } catch {
    // A first visit, or a browser that keeps no storage.
  }
}

/** Writes changed documents and the open tabs to the browser, a second after each change. */
export function autosave(editor: Editor) {
  type Doc = { id: string; name: string; saved: boolean; sprite: Sprite }
  const live = (): Doc => ({
    id: editor.docId,
    name: editor.name,
    saved: editor.saved,
    sprite: editor.sprite,
  })
  let seen = { doc: live(), revision: editor.revision, tabs: editor.tabs }
  const pending = new Map<string, Doc>(editor.docs.map((d) => [d.id, d]))
  pending.set(editor.docId, live())
  let timer = 0

  const write = () => {
    clearTimeout(timer)
    timer = 0
    const now = Date.now()
    const records: Saved[] = [...pending.values()].map((d) => ({
      id: d.id,
      name: d.name,
      saved: d.saved,
      text: serialize(d.sprite),
      updated: now,
      width: d.sprite.width,
      height: d.sprite.height,
    }))
    pending.clear()
    const session: Session = { ids: editor.docs.map((d) => d.id), active: editor.docId }
    void (async () => {
      for (const r of records) await run(DOCS, 'readwrite', (s) => s.put(r))
      await run(SESSION, 'readwrite', (s) => s.put(session, 'session'))
      await prune(session.ids)
    })().catch(() => {})
  }
  const schedule = () => {
    clearTimeout(timer)
    timer = window.setTimeout(write, 1000)
  }

  const unsubscribe = editor.subscribe(() => {
    const doc = live()
    const now = { doc, revision: editor.revision, tabs: editor.tabs }
    // The document just left behind may still have changes to keep.
    if (doc.id !== seen.doc.id) pending.set(seen.doc.id, seen.doc)
    const edited =
      now.revision !== seen.revision || doc.saved !== seen.doc.saved || doc.name !== seen.doc.name
    if (edited || doc.id !== seen.doc.id) pending.set(doc.id, doc)
    const changed = edited || doc.id !== seen.doc.id || now.tabs !== seen.tabs
    seen = now
    if (changed) schedule()
  })
  const hidden = () => document.visibilityState === 'hidden' && timer && write()
  document.addEventListener('visibilitychange', hidden)
  schedule()
  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', hidden)
  }
}

async function prune(open: string[]) {
  const all = await run<Saved[]>(DOCS, 'readonly', (s) => s.getAll())
  const closed = all.filter((r) => !open.includes(r.id)).sort((a, b) => b.updated - a.updated)
  for (const r of closed.slice(KEEP)) await run(DOCS, 'readwrite', (s) => s.delete(r.id))
}

/** Documents kept in the browser that no tab has open, newest first. */
export async function listBackups(editor: Editor): Promise<Backup[]> {
  const all = await run<Saved[]>(DOCS, 'readonly', (s) => s.getAll())
  const open = new Set(editor.docs.map((d) => d.id))
  return all
    .filter((r) => !open.has(r.id))
    .sort((a, b) => b.updated - a.updated)
    .map(({ id, name, updated, width, height }) => ({ id, name, updated, width, height }))
}

export async function openBackup(editor: Editor, id: string) {
  const r = await run<Saved | undefined>(DOCS, 'readonly', (s) => s.get(id))
  if (r) editor.open(parse(r.text), r.name, r.id, r.saved)
}

export async function deleteBackup(id: string) {
  await run(DOCS, 'readwrite', (s) => s.delete(id))
}

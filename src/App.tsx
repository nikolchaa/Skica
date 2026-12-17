import { useCallback, useEffect, useMemo, useState } from 'react'
import { Canvas } from '@/components/Canvas'
import { ColorPanel } from '@/components/ColorPanel'
import { commands as makeCommands, type DialogName } from '@/components/commands'
import {
  CanvasSizeDialog,
  ExportDialog,
  HwfetchDialog,
  BackupsDialog,
  NewSpriteDialog,
  PasteDialog,
  ShortcutsDialog,
  TileDialog,
} from '@/components/Dialogs'
import { LayersPanel } from '@/components/LayersPanel'
import { MenuBar } from '@/components/MenuBar'
import { PalettePanel } from '@/components/PalettePanel'
import { PreviewPanel } from '@/components/PreviewPanel'
import { StatusBar } from '@/components/StatusBar'
import { Tabs } from '@/components/Tabs'
import { Timeline } from '@/components/Timeline'
import { OptionsBar, Toolbar } from '@/components/Toolbar'
import { cx } from '@/components/ui'
import { useEditor } from '@/hooks/useEditor'
import { usePlayback } from '@/hooks/usePlayback'
import { useShortcuts } from '@/hooks/useShortcuts'
import { autosave, restore } from '@/lib/autosave'
import { openAny } from '@/lib/files'
import { editor } from '@/lib/store'

export function App() {
  const [dialog, setDialog] = useState<DialogName>(null)
  const [dragging, setDragging] = useState(false)
  const [panels, setPanels] = useState(false)
  const close = useCallback(() => setDialog(null), [])
  const commands = useMemo(() => makeCommands(setDialog), [])
  const incoming = useEditor((e) => e.incoming)
  const closePaste = useCallback(() => editor.set('incoming', null), [])

  useShortcuts(commands, dialog === null && incoming === null)
  usePlayback()

  useEffect(() => {
    let stop = () => {}
    let cancelled = false
    void restore(editor).then(() => {
      if (!cancelled) stop = autosave(editor)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  return (
    <div
      className="flex h-full flex-col"
      onMouseDown={(e) => (e.target as HTMLElement).closest('button') && e.preventDefault()}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => e.relatedTarget === null && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file) void openAny(editor, file)
      }}
    >
      <MenuBar commands={commands} />
      <Tabs onNew={() => setDialog('new')} />
      <OptionsBar commands={commands} onPanels={() => setPanels((open) => !open)} />
      <div className="flex min-h-0 flex-1">
        <Toolbar commands={commands} />
        <main className="flex min-w-0 flex-1 flex-col">
          <Canvas />
          <Timeline commands={commands} />
        </main>
        {panels && (
          <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setPanels(false)} />
        )}
        <aside
          className={cx(
            'w-72 max-w-[85vw] shrink-0 flex-col overflow-y-auto border-l border-ink-700 bg-ink-850',
            panels ? 'fixed inset-y-0 right-0 z-40 flex shadow-2xl shadow-black/60' : 'hidden',
            'lg:static lg:z-auto lg:flex lg:shadow-none',
          )}
        >
          <ColorPanel />
          <PalettePanel />
          <LayersPanel />
          <PreviewPanel onLogo={() => setDialog('hwfetch')} />
        </aside>
      </div>
      <StatusBar />

      {dialog === 'new' && <NewSpriteDialog close={close} />}
      {dialog === 'canvas' && <CanvasSizeDialog close={close} />}
      {dialog === 'export' && <ExportDialog close={close} />}
      {dialog === 'hwfetch' && <HwfetchDialog close={close} />}
      {dialog === 'shortcuts' && <ShortcutsDialog close={close} commands={commands} />}
      {dialog === 'tile' && <TileDialog close={close} />}
      {dialog === 'backups' && <BackupsDialog close={close} />}
      {incoming && <PasteDialog source={incoming} close={closePaste} />}
      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft">
          <p className="rounded-lg bg-ink-900 px-4 py-2 text-ink-100">Drop to open</p>
        </div>
      )}
    </div>
  )
}

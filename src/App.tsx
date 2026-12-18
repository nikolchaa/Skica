import { Focus, Layers } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Canvas } from '@/components/Canvas'
import { ColorPanel } from '@/components/ColorPanel'
import { commands as makeCommands, type DialogName } from '@/components/commands'
import {
  BackupsDialog,
  CanvasSizeDialog,
  ExportDialog,
  HwfetchDialog,
  Leaving,
  PenDialog,
  RenameDialog,
  NewSpriteDialog,
  PasteDialog,
  ShortcutsDialog,
  TileDialog,
} from '@/components/Dialogs'
import { DocSwitcher } from '@/components/DocSwitcher'
import { FloatingTools } from '@/components/FloatingTools'
import { LayersPanel } from '@/components/LayersPanel'
import { MenuBar } from '@/components/MenuBar'
import { MobileMenu } from '@/components/MobileMenu'
import { PalettePanel } from '@/components/PalettePanel'
import { PreviewPanel } from '@/components/PreviewPanel'
import { StatusBar } from '@/components/StatusBar'
import { Tabs } from '@/components/Tabs'
import { FrameStrip, Timeline } from '@/components/Timeline'
import { Toast } from '@/components/Toast'
import { OptionsBar, Swatches, Toolbar, TransformPill, UndoRedo } from '@/components/Toolbar'
import { cx, IconButton, Sheet } from '@/components/ui'
import { useEditor } from '@/hooks/useEditor'
import { PHONE, SIDEWAYS, useMedia } from '@/hooks/useMedia'
import { usePresence } from '@/hooks/usePresence'
import { usePlayback } from '@/hooks/usePlayback'
import { useShortcuts } from '@/hooks/useShortcuts'
import { autosave, restore } from '@/lib/autosave'
import { openAny } from '@/lib/files'
import { keepSettings, loadSettings } from '@/lib/settings'
import { editor } from '@/lib/store'

// A phone's canvas has no room to spare for rulers; View brings them back.
if (matchMedia(PHONE).matches) editor.rulers = false
loadSettings(editor, matchMedia(PHONE).matches)

export function App() {
  const [dialog, setDialog] = useState<DialogName>(null)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const panels = usePresence()
  const [sheet, setSheet] = useState<'colours' | 'layers' | 'timeline' | null>(null)
  const phone = useMedia(PHONE)
  const focus = useEditor((e) => e.focus)
  // Focus mode on a computer floats colours, layers and the timeline as panels that stay open while you draw.
  const side = usePresence()
  const [which, setWhich] = useState<'colours' | 'layers'>('colours')
  const strip = usePresence()
  const sideways = useMedia(SIDEWAYS)
  const openDialog = useCallback((name: DialogName) => {
    setLeaving(false)
    setDialog(name)
  }, [])
  // Dialogs close by animating away first; `gone` removes them once they have.
  const close = useCallback(() => setLeaving(true), [])
  const gone = useCallback(() => {
    setLeaving(false)
    setDialog(null)
    editor.set('incoming', null)
  }, [])
  const presence = useMemo(() => ({ leaving, gone }), [leaving, gone])
  const closeSheet = useCallback(() => setSheet(null), [])
  const commands = useMemo(() => makeCommands(openDialog), [openDialog])
  const incoming = useEditor((e) => e.incoming)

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

  useEffect(() => keepSettings(editor), [])

  const openPanel = (name: 'colours' | 'layers') => {
    if (phone) return setSheet(name)
    strip.hide()
    if (side.open && which === name) return side.hide()
    setWhich(name)
    side.show()
  }
  const openTimeline = () => {
    if (phone) return setSheet('timeline')
    side.hide()
    strip.toggle()
  }
  const newSprite = () => openDialog('new')
  const preview = <PreviewPanel onLogo={() => openDialog('hwfetch')} />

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
      {phone || focus ? (
        <main className="relative flex min-h-0 flex-1">
          <Canvas />
          <Toast className="bottom-16" />
          <div className="absolute top-2 left-2 flex max-w-[calc(100%-6.5rem)] items-center gap-0.5 rounded-xl glass p-1">
            <MobileMenu commands={commands} />
            <DocSwitcher onNew={newSprite} onRename={() => openDialog('rename')} />
          </div>
          <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-xl glass p-1">
            <UndoRedo commands={commands} />
            {!phone && (
              <>
                <span className="mx-0.5 h-5 border-l border-white/10" />
                <IconButton icon={Focus} active label="Leave focus mode (F)" onClick={commands.focus.run} />
              </>
            )}
          </div>
          <FloatingTools commands={commands} />
          <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center">
            <TransformPill />
          </div>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-xl glass p-1">
            <FrameStrip commands={commands} onOpen={openTimeline} />
          </div>
          <div className={cx('absolute right-2 bottom-2 flex items-center gap-2', !sideways && 'flex-col')}>
            <div className="rounded-xl glass p-1">
              <Swatches label="Colours" onClick={() => openPanel('colours')} />
            </div>
            <div className="rounded-xl glass p-1">
              <IconButton
                icon={Layers}
                big
                label="Layers"
                active={!phone && side.open && which === 'layers'}
                onClick={() => openPanel('layers')}
              />
            </div>
          </div>
        </main>
      ) : (
        <>
          <MenuBar commands={commands} />
          <Tabs onNew={newSprite} />
          <OptionsBar commands={commands} onPanels={panels.toggle} />
          <div className="flex min-h-0 flex-1 gap-1.5 p-1.5">
            <Toolbar commands={commands} />
            <main className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl ring-1 ring-white/6">
                <Canvas />
              </div>
              <Timeline commands={commands} />
            </main>
            {panels.shown && (
              <div
                className={cx(
                  'fixed inset-0 z-30 bg-black/50 lg:hidden',
                  panels.leaving ? 'animate-fade-out' : 'animate-fade',
                )}
                onClick={panels.hide}
              />
            )}
            <aside
              onAnimationEnd={panels.gone}
              className={cx(
                'w-72 max-w-[85vw] shrink-0 flex-col gap-1.5 overflow-y-auto',
                panels.shown
                  ? cx(
                      'fixed inset-y-2 right-2 z-40 flex rounded-[20px] glass p-2',
                      panels.leaving ? 'animate-drawer-out' : 'animate-drawer',
                    )
                  : 'hidden',
                'lg:static lg:z-auto lg:flex lg:animate-none lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none',
              )}
            >
              <ColorPanel />
              <PalettePanel />
              <LayersPanel />
              {preview}
            </aside>
          </div>
          <StatusBar />
        </>
      )}

      {!phone && focus && side.shown && (
        <div
          onAnimationEnd={side.gone}
          className={cx(
            'fixed right-15 bottom-2 z-30 flex max-h-[calc(100dvh-1rem)] w-80 origin-bottom-right flex-col gap-2 overflow-y-auto rounded-[20px] glass p-2',
            side.leaving ? 'animate-pop-out' : 'animate-pop',
          )}
        >
          {which === 'colours' ? (
            <>
              <ColorPanel />
              <PalettePanel />
            </>
          ) : (
            <>
              <LayersPanel />
              {preview}
            </>
          )}
        </div>
      )}
      {!phone && focus && strip.shown && (
        <div
          onAnimationEnd={strip.gone}
          className={cx(
            'fixed right-15 bottom-2 left-2 z-30 rounded-[20px] glass p-2',
            strip.leaving ? 'animate-sheet-out' : 'animate-sheet',
          )}
        >
          <Timeline commands={commands} onClose={strip.hide} />
        </div>
      )}
      {phone && sheet === 'colours' && (
        <Sheet label="Colours" close={closeSheet}>
          <ColorPanel />
          <PalettePanel />
        </Sheet>
      )}
      {phone && sheet === 'layers' && (
        <Sheet label="Layers" close={closeSheet}>
          <LayersPanel />
          {preview}
        </Sheet>
      )}
      {phone && sheet === 'timeline' && (
        <Sheet label="Timeline" close={closeSheet} bottom dim={false}>
          <Timeline commands={commands} phone />
        </Sheet>
      )}

      <Leaving.Provider value={presence}>
        {dialog === 'new' && <NewSpriteDialog close={close} />}
        {dialog === 'canvas' && <CanvasSizeDialog close={close} />}
        {dialog === 'export' && <ExportDialog close={close} />}
        {dialog === 'hwfetch' && <HwfetchDialog close={close} />}
        {dialog === 'shortcuts' && <ShortcutsDialog close={close} commands={commands} />}
        {dialog === 'tile' && <TileDialog close={close} />}
        {dialog === 'backups' && <BackupsDialog close={close} />}
        {dialog === 'pen' && <PenDialog close={close} />}
        {dialog === 'rename' && <RenameDialog close={close} />}
        {incoming && <PasteDialog source={incoming} close={close} />}
      </Leaving.Provider>
      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-40 grid animate-fade place-items-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft">
          <p className="rounded-lg bg-ink-900 px-4 py-2 text-ink-100">Drop to open</p>
        </div>
      )}
    </div>
  )
}

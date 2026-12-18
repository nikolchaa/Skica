import { exportLogo, openFile, pasteImage, saveProject, shareClipboard } from '@/lib/files'
import { editor } from '@/lib/store'
import { PHONE } from '@/hooks/useMedia'
import { canInstall, install } from '@/lib/install'
import type { ToolId } from '@/lib/editor'
import { fitView, zoomAt } from './Canvas'

export type DialogName =
  'new' | 'export' | 'canvas' | 'hwfetch' | 'shortcuts' | 'tile' | 'backups' | 'pen' | 'rename' | null

export interface Command {
  label: string
  keys?: string
  run: () => void
  enabled?: () => boolean
  checked?: () => boolean
  /** Left out of the menus where it means nothing. */
  hidden?: () => boolean
}

const tool = (id: ToolId, label: string, keys: string): Command => ({
  label,
  keys,
  run: () => editor.set('tool', id),
  checked: () => editor.tool === id,
})

export function commands(open: (dialog: DialogName) => void) {
  const e = editor
  const list = {
    new: { label: 'New sprite…', keys: 'Alt+N', run: () => open('new') },
    open: { label: 'Open…', keys: 'Ctrl+O', run: () => void openFile(e) },
    save: { label: 'Save', keys: 'Ctrl+S', run: () => void saveProject(e) },
    saveAs: { label: 'Save as…', keys: 'Ctrl+Shift+S', run: () => void saveProject(e, true) },
    export: { label: 'Export…', keys: 'Ctrl+E', run: () => open('export') },
    hwfetch: { label: 'hwfetch logo…', keys: 'Ctrl+Shift+E', run: () => open('hwfetch') },
    exportLogo: { label: 'Save hwfetch logo', run: () => void exportLogo(e) },
    backups: { label: 'Backups…', run: () => open('backups') },
    rename: { label: 'Rename…', keys: 'F2', run: () => open('rename') },
    closeTab: { label: 'Close tab', run: () => e.close(e.current) },
    penSettings: { label: 'Pen pressure…', run: () => open('pen') },
    install: { label: 'Install app…', run: () => void install(), hidden: () => !canInstall() },

    undo: { label: 'Undo', keys: 'Ctrl+Z', run: () => e.undo(), enabled: () => e.history.canUndo },
    redo: { label: 'Redo', keys: 'Ctrl+Y', run: () => e.redo(), enabled: () => e.history.canRedo },
    cut: {
      label: 'Cut',
      keys: 'Ctrl+X',
      run: () => {
        e.cut()
        shareClipboard(e)
      },
    },
    copy: {
      label: 'Copy',
      keys: 'Ctrl+C',
      run: () => {
        e.copy()
        shareClipboard(e)
      },
    },
    paste: { label: 'Paste', keys: 'Ctrl+V', run: () => e.paste(), enabled: () => e.clipboard !== null },
    pasteImage: { label: 'Paste image…', keys: 'Ctrl+Shift+V', run: () => void pasteImage(e) },
    clear: { label: 'Clear', keys: 'Delete', run: () => e.clearSelection() },
    selectAll: { label: 'Select all', keys: 'Ctrl+A', run: () => e.selectAll() },
    deselect: {
      label: 'Deselect',
      keys: 'Ctrl+D',
      run: () => e.deselect(),
      enabled: () => e.selection !== null,
    },
    escape: {
      label: 'Deselect',
      keys: 'Escape',
      run: () => (e.transform ? e.cancelTransform() : e.deselect()),
      enabled: () => e.selection !== null || e.transform !== null,
    },

    canvasSize: { label: 'Canvas size…', run: () => open('canvas') },
    scaleUp: { label: 'Scale ×2', run: () => e.scaleSprite(2) },
    scaleDown: { label: 'Scale ×½', run: () => e.scaleSprite(0.5) },
    flipH: { label: 'Flip sprite horizontally', run: () => e.flip(true, true) },
    flipV: { label: 'Flip sprite vertically', run: () => e.flip(false, true) },
    rotateSpriteCw: { label: 'Rotate sprite 90° clockwise', run: () => e.rotateSprite(true) },
    rotateSpriteCcw: { label: 'Rotate sprite 90° anticlockwise', run: () => e.rotateSprite(false) },
    turnCw: { label: 'Rotate 90° clockwise', keys: 'Shift+R', run: () => e.turn('cw') },
    turnCcw: { label: 'Rotate 90° anticlockwise', keys: 'Alt+Shift+R', run: () => e.turn('ccw') },
    turnHalf: { label: 'Rotate 180°', run: () => e.turn('half') },
    turnFlipH: { label: 'Flip horizontally', keys: 'Shift+H', run: () => e.turn('flipH') },
    turnFlipV: { label: 'Flip vertically', keys: 'Shift+V', run: () => e.turn('flipV') },
    transform: { label: 'Free transform', keys: 'Shift+T', run: () => e.set('tool', 'move') },

    newLayer: { label: 'New layer', keys: 'Shift+N', run: () => e.addLayer() },
    duplicateLayer: { label: 'Duplicate layer', run: () => e.duplicateLayer() },
    deleteLayer: { label: 'Delete layer', run: () => e.removeLayer() },
    mergeDown: {
      label: 'Merge down',
      keys: 'Ctrl+M',
      run: () => e.mergeDown(),
      enabled: () => e.layerIndex > 0,
    },
    flipLayerH: { label: 'Flip layer horizontally', run: () => e.flip(true, false) },
    flipLayerV: { label: 'Flip layer vertically', run: () => e.flip(false, false) },

    newFrame: { label: 'New frame', keys: 'Alt+F', run: () => e.addFrame(false) },
    duplicateFrame: { label: 'Duplicate frame', keys: 'Alt+D', run: () => e.addFrame(true) },
    deleteFrame: { label: 'Delete frame', run: () => e.removeFrame() },
    moveFrameLeft: { label: 'Move frame left', run: () => e.moveFrame(-1), enabled: () => e.frameIndex > 0 },
    moveFrameRight: {
      label: 'Move frame right',
      run: () => e.moveFrame(1),
      enabled: () => e.frameIndex < e.sprite.frames.length - 1,
    },
    previousFrame: {
      label: 'Previous frame',
      keys: ',',
      run: () => e.set('frameIndex', (e.frameIndex + e.sprite.frames.length - 1) % e.sprite.frames.length),
    },
    nextFrame: {
      label: 'Next frame',
      keys: '.',
      run: () => e.set('frameIndex', (e.frameIndex + 1) % e.sprite.frames.length),
    },
    play: {
      label: 'Play',
      keys: 'Enter',
      // Enter puts down floating pixels first.
      run: () => (e.transform ? e.apply() : e.set('playing', !e.playing)),
      checked: () => e.playing,
    },
    newTag: { label: 'Tag this frame', run: () => e.addTag(e.frameIndex, e.frameIndex) },

    grid: { label: 'Pixel grid', keys: "Ctrl+'", run: () => e.set('grid', !e.grid), checked: () => e.grid },
    onion: { label: 'Onion skin', keys: 'O', run: () => e.set('onion', !e.onion), checked: () => e.onion },
    tileGrid: { label: 'Tile grid', run: () => e.set('tileGrid', !e.tileGrid), checked: () => e.tileGrid },
    tileSize: { label: 'Tile grid size…', run: () => open('tile') },
    rulers: { label: 'Rulers and guides', run: () => e.set('rulers', !e.rulers), checked: () => e.rulers },
    centre: { label: 'Centre lines', run: () => e.set('centre', !e.centre), checked: () => e.centre },
    focus: {
      label: 'Focus mode',
      keys: 'F',
      // A phone always has its floating controls.
      hidden: () => matchMedia(PHONE).matches,
      run: () => !matchMedia(PHONE).matches && e.set('focus', !e.focus),
      checked: () => e.focus,
    },
    clearGuides: {
      label: 'Clear guides',
      run: () => e.clearGuides(),
      enabled: () => e.sprite.guides.length > 0,
    },
    zoomIn: { label: 'Zoom in', keys: '+', run: () => zoomAt(1, e.area.width / 2, e.area.height / 2) },
    zoomOut: { label: 'Zoom out', keys: '-', run: () => zoomAt(-1, e.area.width / 2, e.area.height / 2) },
    fit: {
      label: 'Fit to window',
      keys: '0',
      run: () => e.set('view', fitView(e.area.width, e.area.height)),
    },

    shortcuts: { label: 'Keyboard shortcuts', keys: '?', run: () => open('shortcuts') },

    pencil: tool('pencil', 'Pencil', 'B'),
    eraser: tool('eraser', 'Eraser', 'E'),
    fill: tool('fill', 'Fill', 'G'),
    picker: tool('picker', 'Colour picker', 'I'),
    line: tool('line', 'Line', 'L'),
    rect: tool('rect', 'Rectangle', 'R'),
    ellipse: tool('ellipse', 'Ellipse', 'C'),
    select: tool('select', 'Select', 'M'),
    wand: tool('wand', 'Magic wand', 'W'),
    move: tool('move', 'Move', 'V'),
    pan: tool('pan', 'Hand', 'H'),
    swap: {
      label: 'Swap colours',
      keys: 'X',
      run: () => {
        ;[e.primary, e.secondary] = [e.secondary, e.primary]
        e.emit()
      },
    },
    smaller: {
      label: 'Smaller brush',
      keys: '[',
      run: () => e.set('brushSize', Math.max(1, e.brushSize - 1)),
    },
    bigger: {
      label: 'Bigger brush',
      keys: ']',
      run: () => e.set('brushSize', Math.min(64, e.brushSize + 1)),
    },
  } satisfies Record<string, Command>
  return list as Record<keyof typeof list, Command>
}

export type Commands = ReturnType<typeof commands>

export const MENUS: { label: string; items: (keyof Commands | '-')[] }[] = [
  {
    label: 'File',
    items: [
      'new',
      'open',
      '-',
      'save',
      'saveAs',
      '-',
      'export',
      'hwfetch',
      'exportLogo',
      '-',
      'backups',
      'rename',
      'closeTab',
      '-',
      'install',
    ],
  },
  {
    label: 'Edit',
    items: [
      'undo',
      'redo',
      '-',
      'cut',
      'copy',
      'paste',
      'pasteImage',
      'clear',
      '-',
      'turnCw',
      'turnCcw',
      'turnHalf',
      'turnFlipH',
      'turnFlipV',
      'transform',
      '-',
      'selectAll',
      'deselect',
    ],
  },
  {
    label: 'Sprite',
    items: ['canvasSize', 'scaleUp', 'scaleDown', '-', 'rotateSpriteCw', 'rotateSpriteCcw', 'flipH', 'flipV'],
  },
  {
    label: 'Layer',
    items: ['newLayer', 'duplicateLayer', 'deleteLayer', '-', 'mergeDown', '-', 'flipLayerH', 'flipLayerV'],
  },
  {
    label: 'Frame',
    items: [
      'newFrame',
      'duplicateFrame',
      'deleteFrame',
      '-',
      'moveFrameLeft',
      'moveFrameRight',
      '-',
      'previousFrame',
      'nextFrame',
      'play',
      '-',
      'newTag',
    ],
  },
  {
    label: 'View',
    items: [
      'grid',
      'tileGrid',
      'tileSize',
      'onion',
      '-',
      'rulers',
      'centre',
      'clearGuides',
      '-',
      'zoomIn',
      'zoomOut',
      'fit',
      '-',
      'focus',
    ],
  },
  { label: 'Help', items: ['shortcuts'] },
]

/** `Ctrl+Shift+S` style, the way `keys` are written. */
export function keyName(ev: KeyboardEvent) {
  const parts: string[] = []
  if (ev.ctrlKey || ev.metaKey) parts.push('Ctrl')
  if (ev.altKey) parts.push('Alt')
  // Option on a Mac turns letters into other characters.
  const key =
    ev.altKey && ev.code.startsWith('Key')
      ? ev.code.slice(3)
      : ev.key.length === 1
        ? ev.key.toUpperCase()
        : ev.key
  if (ev.shiftKey && !['+', '?', '{', '}'].includes(key)) parts.push('Shift')
  parts.push(key === '=' ? '+' : key === 'Backspace' ? 'Delete' : key)
  return parts.join('+')
}

/** A menu's items without the ones hidden here, and without the separators that would leave. */
export function shown(items: (keyof Commands | '-')[], commands: Commands) {
  const kept = items.filter((id) => id === '-' || !commands[id].hidden?.())
  return kept.filter((id, i) => id !== '-' || (i > 0 && i < kept.length - 1 && kept[i - 1] !== '-'))
}

import { useEffect } from 'react'
import { pasteEvent } from '@/lib/files'
import { editor } from '@/lib/store'
import { type Command, type Commands, keyName } from '@/components/commands'

const ALIASES: Record<string, string> = { 'Ctrl+Shift+Z': 'Ctrl+Y', '=': '+', 'Shift+?': '?' }

export function useShortcuts(commands: Commands, active: boolean) {
  useEffect(() => {
    if (!active) return
    const byKeys = new Map<string, Command>()
    for (const [id, c] of Object.entries(commands) as [string, Command][]) {
      if (c.keys && id !== 'paste') byKeys.set(c.keys, c)
    }

    const keydown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement
      if (target.closest('input, textarea, select')) return
      const name = keyName(ev)
      if (target.closest('button') && (ev.key === 'Enter' || ev.key === ' ')) return
      const command = byKeys.get(ALIASES[name] ?? name)
      if (!command || (command.enabled && !command.enabled())) return
      ev.preventDefault()
      command.run()
    }
    const paste = (ev: ClipboardEvent) => {
      if ((ev.target as HTMLElement).closest?.('input, textarea')) return
      ev.preventDefault()
      void pasteEvent(editor, ev.clipboardData)
    }

    window.addEventListener('keydown', keydown)
    document.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', keydown)
      document.removeEventListener('paste', paste)
    }
  }, [commands, active])
}

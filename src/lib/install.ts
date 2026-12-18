import { editor } from './store'

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let offer: InstallPrompt | null = null

// Chrome and Edge say when Skica can go on the home screen or desktop; we keep that to offer it from the menu.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  offer = event as InstallPrompt
  editor.emit()
})

window.addEventListener('appinstalled', () => {
  offer = null
  editor.say('Skica is installed')
  editor.emit()
})

export function canInstall() {
  return offer !== null
}

export async function install() {
  if (!offer) return
  await offer.prompt()
  const { outcome } = await offer.userChoice
  if (outcome === 'accepted') offer = null
  editor.emit()
}

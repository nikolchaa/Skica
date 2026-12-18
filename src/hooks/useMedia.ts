import { useSyncExternalStore } from 'react'

/** Phones, held either way. */
export const PHONE = '(max-width: 639px), (max-height: 499px)'
export const SIDEWAYS = '(max-height: 499px)'

export function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => matchMedia(query).matches,
  )
}

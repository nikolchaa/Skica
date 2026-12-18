import { type AnimationEvent, useMemo, useState } from 'react'

type Phase = 'closed' | 'open' | 'closing'

/** Something that animates away before it's gone: `shown` stays true until its leaving animation ends. */
export function usePresence() {
  const [phase, setPhase] = useState<Phase>('closed')
  const actions = useMemo(
    () => ({
      show: () => setPhase('open'),
      hide: () => setPhase((p) => (p === 'closed' ? p : 'closing')),
      toggle: () => setPhase((p) => (p === 'open' ? 'closing' : 'open')),
      /** For onAnimationEnd on the element that leaves. */
      gone: (e: AnimationEvent) => {
        if (e.target === e.currentTarget) setPhase((p) => (p === 'closing' ? 'closed' : p))
      },
    }),
    [],
  )
  return { ...actions, shown: phase !== 'closed', open: phase === 'open', leaving: phase === 'closing' }
}

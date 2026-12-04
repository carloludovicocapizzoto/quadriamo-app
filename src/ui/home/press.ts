// Una riga della Home che si tocca (anche da tastiera): role=button sul suo elemento, senza cambiare la griglia della riga.
import type { KeyboardEvent } from 'react'
import { tap } from '../kit/motion'

export const press = (go: () => void) => ({
  role: 'button' as const, tabIndex: 0, className: 'w-press',
  onClick: () => { tap(); go() },
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); go() } },
})

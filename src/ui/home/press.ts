// Il pulsante nativo gestisce anche Invio e Spazio.
import { tap } from '../kit/motion'

export const press = (go: () => void) => ({
  type: 'button' as const, className: 'w-press',
  onClick: () => { tap(); go() },
})

// Ponte tra le pillole «Chiedi a Quadrino» sparse nell'app e la sua pagina: la pillola lascia la domanda adatta a dove
// sei (es. nel Capitale: «Ho un fondo per le emergenze?») e la pagina la mostra già fatta. E la festa: celebrate() fa
// comparire Quadrino intero per un attimo (stipendio arrivato, obiettivo raggiunto).
import type { Question } from '../../engine'

let pending: Question | null = null
export const askLater = (q: Question | null) => { pending = q }
export const pendingQuestion = () => pending
export const clearPending = () => { pending = null }

export type Party = { kind: 'income' } | { kind: 'goal'; name: string }
const listeners = new Set<(p: Party) => void>()
export const celebrate = (p: Party) => listeners.forEach(f => f(p))
export const onCelebrate = (f: (p: Party) => void) => { listeners.add(f); return () => { listeners.delete(f) } }

/** Piccole reazioni della testina (es. annuisce quando segni una spesa). */
export type Reaction = 'nod'
const reactors = new Set<(r: Reaction) => void>()
export const react = (r: Reaction) => reactors.forEach(f => f(r))
export const onReact = (f: (r: Reaction) => void) => { reactors.add(f); return () => { reactors.delete(f) } }

/** Il giro della Home la prima volta: si fa una volta sola (si può rivedere da «Chiedi a Quadrino»). */
export const TOUR_KEY = 'quadriamo.tour.home'

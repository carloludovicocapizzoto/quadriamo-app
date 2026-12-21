// "Nuovo movimento" / "Modifica movimento": si apre da qualsiasi schermata con openComposer().
import { useSyncExternalStore } from 'react'
import type { Transaction } from '../engine'
import { currentScope, onScopeChange } from '../store/scope'

export interface ComposerState { tx?: Transaction; prefill?: { amount?: string; description?: string; category?: string } }
// open: visibile; key: cambia a ogni apertura, così il modulo riparte pulito; il contenuto resta mentre il pannello scende
let state: { open: boolean; key: number; value: ComposerState } = { open: false, key: 0, value: {} }
const listeners = new Set<() => void>()
const set = (s: typeof state) => { state = s; listeners.forEach(f => f()) }
onScopeChange(() => set({ open: false, key: state.key + 1, value: {} }))

export const openComposer = (value: ComposerState = {}) => set({ open: true, key: state.key + 1, value })
export const closeComposer = () => set({ ...state, open: false })
export const composerSnapshot = () => state
export const useComposer = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f) } }, composerSnapshot)

/** Scorciatoia «Aggiungi spesa» del manifest e di Comandi Rapidi. I parametri
 * precompilano il modulo una sola volta, con le normali verifiche al salvataggio. */
export function openExpenseShortcut(entry: URLSearchParams) {
  if (entry.get('add') !== '1') return
  const prefill = {
    amount: entry.get('amount') ?? undefined,
    description: entry.get('desc') ?? undefined,
    category: entry.get('cat') ?? undefined,
  }
  for (const key of ['add', 'amount', 'desc', 'cat']) entry.delete(key)
  const { kind } = currentScope().scope
  if (kind === 'account' || kind === 'local') openComposer({ prefill })
}

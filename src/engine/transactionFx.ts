import type { Transaction } from './types'

/** Un tasso registrato in una valuta non è utilizzabile in un'altra. Lo conserviamo per un eventuale ritorno. */
export function rebaseTransaction(tx: Transaction, from: string, to: string): Transaction {
  if (from === to || !tx.currency || (tx.fxRate == null && !tx.fxHistory)) return tx
  const history = { ...tx.fxHistory }
  if (tx.fxRate != null) history[from] = tx.fxRate
  const rate = history[to]
  delete history[to]
  const next = { ...tx, fxRate: Number.isFinite(rate) && rate > 0 ? rate : null }
  if (Object.keys(history).length) next.fxHistory = history
  else delete next.fxHistory
  return next
}

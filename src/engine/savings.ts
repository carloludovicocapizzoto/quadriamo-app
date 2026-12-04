// I risparmi: il capitale messo da parte (engine/capital) meno le spese pagate con i risparmi (paidFrom = SAVINGS)
// dalla data dell'ultimo saldo. Calcolati, mai scritti da soli: il saldo lo aggiorna solo la persona.
import { capitalSummary, partInterest } from './capital'
import { classify } from './month'
import { SAVINGS, type ClassifiedTx, type Settings, type Transaction } from './types'

export interface Savings {
  start: number              // il saldo messo da parte (l'ultimo aggiornamento)
  since: string | null       // la data di quel saldo
  spent: number              // spese pagate con i risparmi da allora
  interest: number           // interessi maturati da allora (parti con un tasso)
  balance: number            // quanto resta: saldo + interessi − spese
  txs: ClassifiedTx[]        // quelle spese, dalla più recente
}

export function savingsOf(all: Transaction[], s: Settings, today: string): Savings {
  const start = s.capital?.parts.length ? capitalSummary(s.capital).total : 0
  const since = s.capital?.parts.length ? s.capital.date : null
  const txs = all.filter(t => t.paidFrom === SAVINGS && t.date && t.date <= today && (!since || t.date >= since))
    .map(t => classify(t, s)).filter(t => t.type === 'expense')
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const spent = Math.round(txs.reduce((a, t) => a + (t.amountIn ?? 0), 0) * 100) / 100
  const interest = since ? Math.round(s.capital!.parts.reduce((a, p) => a + partInterest(p, since, today), 0) * 100) / 100 : 0
  return { start, since, spent, interest, balance: Math.round((start + interest - spent) * 100) / 100, txs }
}

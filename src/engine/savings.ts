// I risparmi: il capitale messo da parte (engine/capital) meno le spese pagate con i risparmi (paidFrom = SAVINGS)
// dalla data dell'ultimo saldo. Calcolati, mai scritti da soli: il saldo lo aggiorna solo la persona.
import { capitalSummary, partInterest } from './capital'
import { isIsoDate } from './dates'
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

const r2 = (n: number) => Math.round(n * 100) / 100
/** Un valore letto dai dati (backup vecchi, importazioni): se non è un numero vero vale zero, mai NaN nel saldo. */
const finite = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) ? n : 0

export function savingsOf(all: Transaction[], s: Settings, today: string): Savings {
  if (!isIsoDate(today)) throw Error('invalid savings date')
  const parts = s.capital?.parts ?? []
  const start = parts.length ? r2(finite(capitalSummary(s.capital!).total)) : 0
  // una data del saldo non valida non filtra niente in modo sbagliato: si contano tutte le spese fino a oggi
  const since = parts.length && isIsoDate(s.capital!.date) ? s.capital!.date : null
  const txs = all.filter(t => t.paidFrom === SAVINGS && !!t.date && isIsoDate(t.date) && t.date <= today && (!since || t.date >= since))
    .map(t => classify(t, s)).filter(t => t.type === 'expense')
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const spent = r2(txs.reduce((a, t) => a + Math.max(0, finite(t.amountIn)), 0))
  const interest = since ? r2(parts.reduce((a, p) => a + finite(partInterest(p, since, today)), 0)) : 0
  return { start, since, spent, interest, balance: r2(start + interest - spent), txs }
}

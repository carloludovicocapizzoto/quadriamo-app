// Il numero del giorno: quanto si è speso oggi e quanto si poteva spendere stamattina.
import { safeToSpend } from './spend'
import type { MonthResult, Settings } from './types'


/** Quanto si è speso oggi (spese variabili, non i ricorrenti) e quanto si poteva spendere stamattina. */
export function todayBudget(r: MonthResult, s: Settings, today: string) {
  const safe = safeToSpend(r, s, today)
  const ids = new Set(safe.map(x => x.bucketId))
  let spent = 0
  for (const t of r.transactions) {
    if (t.type === 'expense' && !t.upcoming && !t.recurring && t.date === today && t.amountIn != null && t.bucket && ids.has(t.bucket)) spent += t.amountIn
  }
  // il numero del mattino: quello di adesso più quanto speso oggi, diviso i giorni che restavano stamattina
  const allowance = safe.reduce((a, x) => a + Math.max(0, x.free + (spentOn(r, x.bucketId, today))) / x.daysLeft, 0)
  const left = safe.reduce((a, x) => a + x.perDay, 0)
  return { spent: round(spent), allowance: round(allowance), left: round(left), parts: safe }
}
const spentOn = (r: MonthResult, bucket: string, day: string) => r.transactions
  .filter(t => t.type === 'expense' && !t.upcoming && !t.recurring && t.date === day && t.bucket === bucket)
  .reduce((a, t) => a + (t.amountIn ?? 0), 0)
const round = (n: number) => Math.round(n * 100) / 100

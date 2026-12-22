// Il numero del giorno: quanto si è speso oggi e quanto si poteva spendere stamattina.
import { safeToSpend } from './spend'
import { shownAmount } from './bankNumbers'
import type { MonthResult, Settings } from './types'


/** Quanto si è speso oggi (spese variabili, non i ricorrenti) e quanto si poteva spendere stamattina. */
export function todayBudget(r: MonthResult, s: Settings, today: string) {
  const safe = safeToSpend(r, s, today)
  const byBucket = new Map<string, number>()
  for (const t of r.transactions) {
    if (t.type !== 'expense' || t.upcoming || t.recurring || t.linkedDue || t.date !== today || t.amountIn == null || !t.bucket) continue
    byBucket.set(t.bucket, (byBucket.get(t.bucket) ?? 0) + t.amountIn)
  }
  const spent = safe.reduce((a, x) => a + (byBucket.get(x.bucketId) ?? 0), 0)
  // il numero del mattino: quello di adesso più quanto speso oggi, diviso i giorni che restavano stamattina
  const allowance = safe.reduce((a, x) => a + Math.max(0, x.free + (byBucket.get(x.bucketId) ?? 0)) / x.daysLeft, 0)
  const left = safe.reduce((a, x) => a + x.perDay, 0)
  const round = (n: number) => shownAmount(n, s.currency)
  return { spent: round(spent), allowance: round(allowance), left: round(left), parts: safe }
}

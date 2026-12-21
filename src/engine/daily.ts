// Spese giorno per giorno nel periodo del mese (per il grafico della home): uscite reali, non quelle in arrivo.
import { addDays, daysBetween } from './dates'
import { budgetDate } from './month'
import { shownAmount } from './bankNumbers'
import { SAVINGS, type MonthResult } from './types'

export interface DayPoint { day: string; spent: number; cumulative: number }

export function dailySpending(r: MonthResult): DayPoint[] {
  const n = daysBetween(r.period.start, r.period.end) + 1
  const byDay = new Map<string, number>()
  for (const t of r.transactions) {
    if (t.type !== 'expense' || t.bucket === SAVINGS || t.upcoming || t.amountIn == null) continue
    const day = budgetDate(t, r.period)
    if (day) byDay.set(day, (byDay.get(day) ?? 0) + t.amountIn)
  }
  let cum = 0
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(r.period.start, i)
    const spent = byDay.get(day) ?? 0
    cum += spent
    return { day, spent, cumulative: shownAmount(cum, r.currency) }
  })
}

import { addDays, addMonths, daysBetween } from './dates'
import { partInterest, type Compound } from './capital'
import { fxRate } from './month'
import type { MonthResult, Settings } from './types'

export interface Holding {
  id: string
  name: string
  type?: string
  ticker?: string
  currency?: string | null     // valuta del titolo; vuota = la tua
  units: number | null
  avgPrice: number | null      // nella valuta del titolo
  livePrice?: number | null
  manualPrice?: number | null
  trades?: Trade[]             // acquisti (quote > 0) e vendite (quote < 0): se ci sono, quote e prezzo medio si calcolano da qui
  prices?: PricePoint[]        // un punto per ogni volta che aggiorni il prezzo (al massimo uno al giorno)
}

/** Un acquisto o una vendita: data, quote (negative = vendita), prezzo di una quota nella valuta del titolo. */
export interface Trade { id: string; date: string; units: number; price: number }
export interface PricePoint { date: string; price: number }

/**
 * Quote e prezzo medio da acquisti e vendite (costo medio: una vendita toglie quote al prezzo medio del momento).
 * Ogni vendita ha il suo guadagno (o perdita): quanto hai incassato meno quanto ti erano costate quelle quote.
 * `realized` è la somma, `soldCost` quanto ti erano costate le quote vendute, `gains` il guadagno di ogni vendita.
 * Senza movimenti restano quelli scritti a mano.
 */
export function position(h: Holding): { units: number | null; avgPrice: number | null; realized: number; soldCost: number; gains: Record<string, number> } {
  if (!h.trades?.length) return { units: h.units, avgPrice: h.avgPrice, realized: 0, soldCost: 0, gains: {} }
  let units = 0, cost = 0, realized = 0, soldCost = 0
  const gains: Record<string, number> = {}
  for (const t of [...h.trades].sort((a, b) => a.date.localeCompare(b.date))) {
    if (t.units >= 0) { units += t.units; cost += t.units * t.price }
    else {
      const out = Math.min(units, -t.units), basis = units ? cost * out / units : 0
      gains[t.id] = Math.round((out * t.price - basis) * 100) / 100
      realized += out * t.price - basis; soldCost += basis
      cost -= basis; units -= out
    }
  }
  units = Math.round(units * 1e6) / 1e6
  return { units, avgPrice: units > 0 ? cost / units : null, realized: Math.round(realized * 100) / 100, soldCost, gains }
}

/**
 * L'andamento del prezzo: i prezzi degli acquisti e quelli che hai aggiornato, in ordine di data (uno al giorno, vince
 * l'aggiornamento). Serve per il grafico e per "da quando l'hai comprato".
 */
export function priceHistory(h: Holding): PricePoint[] {
  const by = new Map<string, number>()
  for (const t of h.trades ?? []) if (t.price > 0) by.set(t.date, t.price)
  for (const p of h.prices ?? []) if (p.price > 0) by.set(p.date, p.price)
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([date, price]) => ({ date, price }))
}

/** Nuovo prezzo: diventa il prezzo attuale e un punto dell'andamento (lo stesso giorno sostituisce il precedente). */
export function withPrice(h: Holding, price: number | null, today: string): Holding {
  const prices = (h.prices ?? []).filter(p => p.date !== today)
  return { ...h, manualPrice: price, prices: price != null && price > 0 ? [...prices, { date: today, price }] : prices }
}

/** Cambio verso la tua valuta: 1 se è la tua, null se manca. */
const rateTo = fxRate

/**
 * Valore di un titolo. `gain` è tutto il guadagno: quello delle quote che hai ancora (`open`) più quello delle vendite
 * (`realized`). Il rendimento è sul costo di tutto quello che hai comprato, vendute comprese.
 * Un titolo venduto tutto vale 0 e resta solo il guadagno delle vendite.
 */
export function valueHolding(h: Holding, s: Settings) {
  const price = h.manualPrice ?? h.livePrice ?? null
  const rate = rateTo(h.currency, s)
  const { units, avgPrice, realized: r0, soldCost: c0 } = position(h)
  const closed = units === 0
  const invested = closed && rate != null ? 0 : units != null && avgPrice != null && rate != null ? units * avgPrice * rate : null
  const value = closed && rate != null ? 0 : units != null && price != null && rate != null ? units * price * rate : null
  const realized = rate != null ? r0 * rate : 0, soldCost = rate != null ? c0 * rate : 0
  const open = invested != null && value != null ? value - invested : null
  const gain = open != null ? open + realized : null
  const base = invested != null ? invested + soldCost : null
  const ret = gain != null && base ? gain / base : null
  return { price, rate, units, avgPrice, invested, value, open, realized, soldCost, gain, return: ret, missingValue: units != null && value == null }
}

export interface Deposit {
  id: string; name: string; amount: number; yearlyRate: number; start: string; termMonths?: number | null
  compound?: Compound | null   // ogni quanto gli interessi si aggiungono al saldo; vuoto = interesse semplice
}

/** Interesse lordo maturato fino a oggi o alla scadenza: semplice, o composto se gli interessi si aggiungono al saldo. */
export function depositInterest(d: Deposit, today: string) {
  const maturity = d.termMonths ? addMonths(d.start, d.termMonths) : null
  const end = maturity && maturity < today ? maturity : today
  const interest = d.compound
    ? partInterest({ amount: d.amount, rate: d.yearlyRate * 100, compound: d.compound }, d.start, end)
    : d.amount * d.yearlyRate * Math.max(0, daysBetween(d.start, end)) / 365
  return { interest, value: d.amount + interest, maturity }
}

/** Valore futuro di un PAC mensile (come FV di Excel con versamenti a fine mese). */
export function pacFutureValue(monthly: number, yearlyReturn: number, years: number): number {
  const i = yearlyReturn / 12, n = years * 12
  return i === 0 ? monthly * n : monthly * ((1 + i) ** n - 1) / i
}

export interface PacPlan { monthly: number; yearlyReturn: number; years: number }

export interface Investments {
  holdings: Holding[]
  deposits: Deposit[]
  pac: PacPlan
  portfolioValues: Record<string, number>   // "YYYY-MM" -> valore del portafoglio a fine mese (scritto dall'utente)
}

export const emptyInvestments = (): Investments => ({
  holdings: [], deposits: [], pac: { monthly: 100, yearlyReturn: 0.06, years: 10 }, portfolioValues: {},
})

export function portfolioSummary(inv: Investments, s: Settings, today: string) {
  const hs = inv.holdings.map(h => ({ holding: h, ...valueHolding(h, s) }))
  const ds = inv.deposits.map(d => ({ deposit: d, ...depositInterest(d, today) }))
  const invested = hs.some(h => h.invested == null) ? null
    : hs.reduce((a, h) => a + h.invested!, 0) + ds.reduce((a, d) => a + d.deposit.amount, 0)
  const missing = hs.filter(h => h.value == null).length
  const value = missing ? null : hs.reduce((a, h) => a + h.value!, 0) + ds.reduce((a, d) => a + d.value, 0)
  // il guadagno comprende quello delle vendite; il rendimento è su tutto quello che hai messo, vendute comprese
  const realized = hs.reduce((a, h) => a + h.realized, 0), soldCost = hs.reduce((a, h) => a + h.soldCost, 0)
  const gain = value != null && invested != null ? value - invested + realized : null
  const base = invested != null ? invested + soldCost : 0
  return { holdings: hs, deposits: ds, invested, value, gain, realized,
           return: gain != null && base ? gain / base : null, missing }
}

/**
 * Come è cambiato il portafoglio nel tempo: un punto a settimana (e oggi) dal primo acquisto o deposito.
 * Il valore usa le quote possedute quel giorno e l'ultimo prezzo noto fino a quel giorno; "investito" è quanto ci hai messo.
 * Un titolo senza prezzi o senza quote non entra; con meno di due punti non c'è niente da disegnare.
 */
export function portfolioHistory(inv: Investments, s: Settings, today: string, stepDays = 7): { date: string; value: number; invested: number }[] {
  const starts = [...inv.holdings.flatMap(h => (h.trades ?? []).map(t => t.date)), ...inv.deposits.map(d => d.start)].filter(d => d <= today).sort()
  if (!starts.length) return []
  const dates: string[] = []
  for (let d = starts[0]; d < today; d = addDays(d, stepDays)) dates.push(d)
  dates.push(today)
  return dates.map(date => {
    let value = 0, invested = 0
    for (const h of inv.holdings) {
      const rate = rateTo(h.currency, s)
      const trades = (h.trades ?? []).filter(t => t.date <= date)
      if (rate == null || !trades.length) continue
      const pos = position({ ...h, trades })
      const last = priceHistory(h).filter(p => p.date <= date).pop()
      if (!pos.units || pos.avgPrice == null || !last) continue
      value += pos.units * last.price * rate; invested += pos.units * pos.avgPrice * rate
    }
    for (const d of inv.deposits) if (d.start <= date) { value += depositInterest(d, date).value; invested += d.amount }
    return { date, value: Math.round(value * 100) / 100, invested: Math.round(invested * 100) / 100 }
  }).filter((p, i, a) => p.invested > 0 || i === a.length - 1)
}

/** Proiezione del PAC anno per anno: versato e valore atteso. */
export function pacProjection(p: PacPlan) {
  return Array.from({ length: Math.max(0, Math.round(p.years)) }, (_, i) => ({
    year: i + 1, putIn: p.monthly * 12 * (i + 1), value: pacFutureValue(p.monthly, p.yearlyReturn, i + 1),
  }))
}

/**
 * Piano contro realtà nell'anno: "investito" è quanto è uscito dal bucket Investimenti nei mesi
 * (come nell'Excel); il valore del portafoglio lo scrive l'utente a fine mese.
 */
export function pacTracker(months: MonthResult[], plan: PacPlan, values: Record<string, number>, bucketId = 'investments') {
  let total = 0
  return months.map(m => {
    const key = `${m.ym.year}-${String(m.ym.month).padStart(2, '0')}`
    const invested = m.buckets.find(b => b.bucket.id === bucketId)?.spent ?? 0
    total += invested
    const value = values[key]
    return { key, month: m.ym.month, planned: plan.monthly, invested, difference: invested ? invested - plan.monthly : null,
             totalInvested: invested ? total : null, value: value ?? null,
             gain: value != null && total ? value - total : null }
  })
}

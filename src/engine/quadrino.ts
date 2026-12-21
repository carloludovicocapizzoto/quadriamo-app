// Quadrino, l'aiutante dell'app: solo regole fisse («se succede questo, allora dico quest'altro»), niente che impara da
// solo e nessuna intelligenza artificiale (scelta di Carlo, 3 dicembre 2026). Due cose:
// - checkup: guarda il mese e trova i problemi (una parte finita sotto zero, il mese che va sotto, pagamenti in ritardo,
//   niente cuscinetto per le emergenze, obiettivi indietro…), in ordine di gravità;
// - answer: risponde a domande fisse con i numeri veri della persona e porta nel punto giusto dell'app.
// Il motore restituisce solo chiavi e numeri: le frasi stanno nei dizionari (it, en, fr, es). Mai consigli d'investimento.
import { addDays, daysBetween } from './dates'
import { agenda, KIND_SIDE, nextOccurrence, yearlyCost } from './calendar'
import { goalStatus, type Goal } from './goals'
import { forecastMonth } from './reports'
import { safeToSpend } from './spend'
import type { Category, MonthResult, Settings } from './types'

/** Dove porta il pulsante sotto una risposta o un problema (la UI lo traduce in una pagina). */
export type QuadrinoGo =
  | 'month' | 'calendar' | 'transactions' | 'yearCost' | 'capital' | 'goals' | 'budget' | 'shared'
  | 'addIncome' | 'addExpense' | 'recurring'

export type Level = 'bad' | 'warn' | 'info' | 'good'

export type Finding =
  | { id: 'noIncome' }
  | { id: 'shortfall'; amount: number }                         // Piano del mese (Alpha): le entrate previste non bastano
  | { id: 'overPart'; bucketId: string; amount: number }        // la parte è sotto zero di `amount`
  | { id: 'pace'; leftOver: number }                             // a questo ritmo il mese finisce sotto zero
  | { id: 'late'; n: number }                                    // pagamenti da seguire già scaduti
  | { id: 'tight'; bucketId: string; amount: number }            // i pagamenti in arrivo superano quello che resta
  | { id: 'noFund' }                                             // nessun fondo per le emergenze nel capitale
  | { id: 'lowFund'; have: number; target: number; months: number }
  | { id: 'goalBehind'; name: string; perMonth: number }
  | { id: 'subs'; n: number; yearly: number }                    // quanto costano in un anno gli abbonamenti
  | { id: 'allGood' }

export const FINDING_LEVEL: Record<Finding['id'], Level> = {
  noIncome: 'warn', shortfall: 'bad', overPart: 'bad', pace: 'bad', late: 'bad', tight: 'warn',
  noFund: 'info', lowFund: 'info', goalBehind: 'warn', subs: 'info', allGood: 'good',
}
export const FINDING_GO: Record<Finding['id'], QuadrinoGo | null> = {
  noIncome: 'addIncome', shortfall: 'month', overPart: 'month', pace: 'month', late: 'calendar', tight: 'calendar',
  noFund: 'capital', lowFund: 'capital', goalBehind: 'goals', subs: 'yearCost', allGood: null,
}

export interface QuadrinoInput {
  r: MonthResult
  s: Settings
  goals?: Goal[]
  today: string
  /** le volte già pagate da un movimento collegato (month.linkedOccurrences): non sono «in ritardo» */
  paid?: Set<string>
  /** il Piano del mese, dove è acceso (Alpha): quanto manca, come l'avviso della Home */
  plan?: { shortfall: number } | null
}

/** Mesi di spese essenziali che un fondo per le emergenze dovrebbe coprire (regola comune e prudente, non un consiglio personale). */
export const FUND_MONTHS = 3
const r2 = (n: number) => Math.round(n * 100) / 100
/** Un importo letto dai dati: un valore non numerico (dati vecchi, importazioni) vale zero e non diventa NaN nelle frasi. */
const amt = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) ? n : 0

/** Quanto costa un mese di cose necessarie: quello che entra negli Essenziali più quello pagato prima delle parti (l'affitto). */
function essentialsMonth(r: MonthResult): number {
  const ess = r.buckets.find(b => b.bucket.id === 'essentials')
  return r2((ess?.fromIncome ?? 0) + r.paidFirst)
}

function fund(i: QuadrinoInput): { have: number; target: number; months: number } | null {
  const month = essentialsMonth(i.r)
  if (month <= 0) return null
  const have = r2((i.s.capital?.parts ?? []).filter(p => p.kind === 'emergency').reduce((a, p) => a + Math.max(0, amt(p.amount)), 0))
  return { have, target: r2(month * FUND_MONTHS), months: Math.floor((have / month) * 10) / 10 }
}

/** Il controllo del mese: i problemi in ordine di gravità; se non c'è niente, «tutto in ordine». */
export function checkup(i: QuadrinoInput): Finding[] {
  const { r, s, today } = i
  const out: Finding[] = []
  // con il piano (planVersion 1) il mese d'inizio ha già i saldi di partenza: non manca un'entrata, come nella Home
  const noIncome = r.income <= 0 && s.planVersion !== 1
  if (noIncome) out.push({ id: 'noIncome' })
  else {
    for (const b of r.buckets) if (b.remaining < -0.005) out.push({ id: 'overPart', bucketId: b.bucket.id, amount: r2(-b.remaining) })
    const f = i.plan ? null : forecastMonth(r, today)
    if (f && f.projectedLeftOver < 0) out.push({ id: 'pace', leftOver: f.projectedLeftOver })
    for (const x of safeToSpend(r, s, today))
      if (x.remaining >= 0 && x.free < -0.005) out.push({ id: 'tight', bucketId: x.bucketId, amount: r2(-x.free) })
  }
  if (i.plan && amt(i.plan.shortfall) > 0) out.push({ id: 'shortfall', amount: r2(i.plan.shortfall) })
  const late = agenda(s.events, addDays(today, -7), addDays(today, -1), i.paid)
    .filter(x => x.event.nag && KIND_SIDE[x.event.kind] === 'out' && !x.done).length
  if (late) out.push({ id: 'late', n: late })
  for (const g of i.goals ?? []) {
    if (g.removed) continue
    const st = goalStatus(g, today)
    if (!st.done && (st.late || st.onTrack === false)) out.push({ id: 'goalBehind', name: g.name, perMonth: amt(st.perMonth ?? st.left) })
  }
  if (!noIncome) {
    const fd = fund(i)
    if (fd && fd.have <= 0) out.push({ id: 'noFund' })
    else if (fd && fd.have < fd.target) out.push({ id: 'lowFund', ...fd })
  }
  const subs = subscriptions(s, today)
  if (subs.n >= 3) out.push({ id: 'subs', ...subs })
  const rank: Record<Finding['id'], number> = { shortfall: 0, overPart: 1, late: 2, pace: 3, tight: 4, noIncome: 5, goalBehind: 6, noFund: 7, lowFund: 8, subs: 9, allGood: 10 }
  out.sort((a, b) => rank[a.id] - rank[b.id])
  // gli abbonamenti e il fondo sono informazioni: se c'è solo quello, il mese va comunque bene
  if (!out.some(x => FINDING_LEVEL[x.id] === 'bad' || FINDING_LEVEL[x.id] === 'warn')) out.unshift({ id: 'allGood' })
  return out
}

function subscriptions(s: Settings, today: string): { n: number; yearly: number } {
  const subs = s.events.filter(e => e.active && e.kind === 'subscription' && e.repeat && amt(e.amount) > 0 && nextOccurrence(e, today))
  return { n: subs.length, yearly: r2(subs.reduce((a, e) => a + yearlyCost(e), 0)) }
}

/** Le domande che si possono fare: prima sui soldi, poi su come si usa l'app. */
export const QUESTIONS = {
  money: ['canSpend', 'endMonth', 'topSpend', 'subs', 'fund', 'rule'],
  app: ['bigNumber', 'addIncome', 'goal', 'import', 'shared', 'red'],
} as const
export type Question = typeof QUESTIONS.money[number] | typeof QUESTIONS.app[number]

export interface Answer {
  key: string                          // la frase nei dizionari: qd.a.<key>
  money?: Record<string, number>       // importi da scrivere nella valuta della persona
  num?: Record<string, number>         // numeri semplici (giorni, mesi, quante cose)
  bucketId?: string                    // una parte da nominare ({part})
  category?: Category                  // una categoria da nominare ({cat})
  go?: QuadrinoGo
}

/** La risposta a una domanda fissa, con i numeri di adesso. Ogni ramo è una regola: se… allora… */
export function answer(q: Question, i: QuadrinoInput): Answer {
  const { r, s, today } = i
  const part = (id: string) => r.buckets.find(b => b.bucket.id === id)
  const inPeriod = today >= r.period.start && today <= r.period.end
  const days = inPeriod ? daysBetween(today, r.period.end) + 1 : 0
  switch (q) {
    case 'canSpend': {
      if (!inPeriod) return { key: 'canSpendOutside', go: 'month' }
      if (r.income <= 0 && s.planVersion !== 1) return { key: 'needIncome', go: 'addIncome' }
      const available = safeToSpend(r, s, today)
      const ess = available.find(x => x.bucketId === 'essentials')
      const qol = available.find(x => x.bucketId === 'qualityOfLife')
      const essFree = ess?.free ?? 0
      if (essFree <= 0) return { key: 'canSpendNone', money: { ess: essFree }, go: 'month' }
      return { key: 'canSpend', money: { ess: essFree, qol: Math.max(0, qol?.free ?? 0) }, num: { days }, go: 'month' }
    }
    case 'endMonth': {
      if (r.income <= 0) return { key: 'needIncome', go: 'addIncome' }
      const f = forecastMonth(r, today)
      if (!f) return { key: 'endMonthPast', money: { left: r.leftOver }, go: 'month' }
      return { key: f.projectedLeftOver < 0 ? 'endMonthBad' : 'endMonthOk', money: { left: f.projectedLeftOver, perDay: f.variablePerDay }, num: { days: f.daysLeft }, go: 'month' }
    }
    case 'topSpend': {
      const top = r.byCategory.filter(c => c.category.type === 'expense' && c.amount > 0).sort((a, b) => b.amount - a.amount)[0]
      if (!top) return { key: 'topSpendNone', go: 'addExpense' }
      return { key: 'topSpend', category: top.category, money: { amount: top.amount }, num: { pct: r.spent > 0 ? Math.round(top.amount / r.spent * 100) : 0 }, go: 'month' }
    }
    case 'subs': {
      const x = subscriptions(s, today)
      if (!x.n) return { key: 'subsNone', go: 'recurring' }
      return { key: 'subs', num: { n: x.n }, money: { yearly: x.yearly, monthly: r2(x.yearly / 12) }, go: 'yearCost' }
    }
    case 'fund': {
      const fd = fund(i)
      if (!fd) return { key: 'fundNoPlan', num: { months: FUND_MONTHS }, go: 'addIncome' }
      if (fd.have >= fd.target) return { key: 'fundOk', money: fd, num: { months: fd.months }, go: 'capital' }
      return { key: fd.have > 0 ? 'fundLow' : 'fundNone', money: { have: fd.have, target: fd.target }, num: { months: FUND_MONTHS, now: fd.months }, go: 'capital' }
    }
    case 'rule': {
      if (r.income <= 0) return { key: 'ruleNoIncome', go: 'budget' }
      const assigned = (id: string) => part(id)?.fromIncome ?? 0
      return { key: 'rule', money: { ess: assigned('essentials'), qol: assigned('qualityOfLife'), safe: assigned('safetyFund'), inv: assigned('investments') }, go: 'budget' }
    }
    case 'bigNumber': {
      const ess = part('essentials')
      return r.income > 0 || s.planVersion === 1 ? { key: 'bigNumber', money: { left: ess?.remaining ?? 0 } } : { key: 'needIncome', go: 'addIncome' }
    }
    case 'addIncome': return { key: 'addIncome', go: 'addIncome' }
    case 'goal': return { key: 'goal', go: 'goals' }
    case 'import': return { key: 'import', go: 'transactions' }
    case 'shared': return { key: 'shared', go: 'shared' }
    case 'red': return { key: 'red', go: 'month' }
  }
}

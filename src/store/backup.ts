// Backup (JSON) e esportazione dei movimenti (CSV).
import { KIND_SIDE } from '../engine/calendar'
import { CAPITAL_KINDS, CAPITAL_POLICIES, COMPOUNDS, type Capital } from '../engine/capital'
import { isIsoDate } from '../engine/dates'
import { isPlanMonth } from '../engine/planContract'
import type { AppData } from './types'
import { csvCell } from '../csv'
import { migrate } from './migrate'
import { supportedData } from './persist'
import { validateSettings } from './validate'

function uniqueIds(items: { id: string }[]): boolean {
  if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || !item.id)) return false
  return new Set(items.map(item => item.id)).size === items.length
}

const strings = (items: unknown) => Array.isArray(items) && items.every(item => typeof item === 'string')
const record = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value)
const rates = (map: Record<string, number>) => record(map) && Object.values(map).every(n => Number.isFinite(n) && n > 0)

function validCapital(capital: Capital): boolean {
  return isIsoDate(capital.date) && uniqueIds(capital.parts)
    && capital.parts.every(p => typeof p.name === 'string' && Number.isFinite(p.amount)
      && CAPITAL_KINDS.includes(p.kind) && CAPITAL_POLICIES.includes(p.policy)
      && (p.rate == null || Number.isFinite(p.rate)) && (p.compound == null || COMPOUNDS.includes(p.compound))
      && (p.bigPurchases == null || strings(p.bigPurchases)))
    && Array.isArray(capital.history) && capital.history.every(h => h && isIsoDate(h.date) && Number.isFinite(h.total))
}

function validBackup(d: AppData): boolean {
  const s = d.settings, first = s.firstMonth
  if (!first || !Number.isInteger(first.year) || first.year < 1000 || first.year > 9999
    || !Number.isInteger(first.month) || first.month < 1 || first.month > 12
    || typeof s.currency !== 'string' || !/^[A-Z]{3}$/.test(s.currency) || (d.demo !== undefined && typeof d.demo !== 'boolean')) return false
  if (s.buckets.length !== 4 || !uniqueIds(s.buckets) || s.buckets.some(b => !Number.isFinite(b.startingBalance))
    || !uniqueIds(s.categories) || !uniqueIds(s.events) || validateSettings(s).length) return false
  // Anche i ricorrenti migrati devono mantenere la loro presenza nel calendario e nei conti.
  if (s.events.some(e => typeof e.kind !== 'string' || !Object.hasOwn(KIND_SIDE, e.kind) || typeof e.active !== 'boolean'
    || (e.repeat != null && !['day', 'week', 'month', 'year'].includes(e.repeat.unit))
    || !Array.isArray(e.done) || !e.done.every(isIsoDate)
    || (e.amount != null && !Number.isFinite(e.amount)) || (e.until != null && !isIsoDate(e.until)))) return false
  if (s.rules != null && (!uniqueIds(s.rules) || s.rules.some(r => typeof r.keyword !== 'string'))) return false
  if (s.fxRates != null && !rates(s.fxRates) || s.fxManual != null && !rates(s.fxManual)) return false
  if (s.homeWidgets != null && !strings(s.homeWidgets) || s.homeFavs != null && !strings(s.homeFavs)) return false
  if (!uniqueIds(d.transactions) || d.transactions.some(t => typeof t.description !== 'string'
    || (t.fxRate != null && (!Number.isFinite(t.fxRate) || t.fxRate <= 0)) || (t.fxHistory != null && !rates(t.fxHistory))
    || (t.date != null && !isIsoDate(t.date)) || (t.amount != null && !Number.isFinite(t.amount))
    || (t.occurrence != null && (typeof t.occurrence.eventId !== 'string' || !isIsoDate(t.occurrence.date))))) return false
  if (d.inbox != null && (!uniqueIds(d.inbox) || d.inbox.some(i => !isIsoDate(i.date) || !Number.isFinite(i.amount)
    || typeof i.fingerprint !== 'string' || typeof i.description !== 'string'))) return false
  if (d.goals != null && (!uniqueIds(d.goals) || d.goals.some(g => typeof g.name !== 'string' || !g.name.trim()
    || !Number.isFinite(g.target) || g.target <= 0 || !isIsoDate(g.createdAt)
    || (g.deadline != null && (typeof g.deadline !== 'string' || !isPlanMonth(g.deadline)))
    || (g.removed != null && typeof g.removed !== 'boolean') || !uniqueIds(g.contributions)
    || g.contributions.some(c => !isIsoDate(c.date) || !Number.isFinite(c.amount))))) return false
  if (d.activity != null && (!Array.isArray(d.activity) || !d.activity.every(isIsoDate))) return false
  if (d.payday != null && (!record(d.payday) || !Object.values(d.payday).every(strings))) return false
  if ([d.deleted, d.importDone].some(map => map != null && (!record(map) || !strings(Object.values(map))))) return false
  if (d.profile != null && ![d.profile.goals, d.profile.cards, d.profile.investWhere].every(strings)) return false
  if (s.capital != null && !validCapital(s.capital)) return false
  const inv = d.investments
  if (inv != null && (!uniqueIds(inv.holdings) || !uniqueIds(inv.deposits) || !inv.pac || !inv.portfolioValues
    || (inv.ledgerSchema !== undefined && inv.ledgerSchema !== 1)
    || inv.holdings.some(h => h.tradeLedgerVersion !== undefined && h.tradeLedgerVersion !== 1))) return false
  return true
}

/** Legge un backup JSON; lancia un errore se non è un backup valido di Quadriamo. */
export function parseBackup(text: string): AppData {
  const raw: unknown = JSON.parse(text)
  if (!supportedData(raw) || !Number.isInteger(raw.settings.schema ?? 0) || (raw.settings.schema ?? 0) < 0) throw new Error('invalid backup')
  // Anteprima delle perdite, impostazioni e salvataggio devono usare gli stessi eventi, anche per gli archivi pre-v5.
  const d = migrate(raw)
  if (!d || !validBackup(d)) throw new Error('invalid backup')
  return { ...d, settings: { ...d.settings, fxRates: d.settings.fxRates ?? {} },
    deleted: d.deleted ?? {}, inbox: d.inbox ?? [], importDone: d.importDone ?? {}, payday: d.payday ?? {} }
}

/** Cosa sparisce ripristinando `backup` al posto dei dati attuali: movimenti e scadenze che il backup non contiene. */
export function restoreLoss(current: AppData | null, backup: AppData): { transactions: number; events: number } {
  if (!current) return { transactions: 0, events: 0 }
  const txs = new Set(backup.transactions.map(t => t.id)), events = new Set((backup.settings.events ?? []).map(e => e.id))
  return { transactions: current.transactions.filter(t => !txs.has(t.id)).length, events: current.settings.events.filter(e => !events.has(e.id)).length }
}

/** Esporta i movimenti in CSV (separatore ";" e virgola decimale non servono: Excel/Sheets leggono il punto se indicato). */
export function toCsv(d: AppData, names: { category: (id: string | null) => string; bucket: (id: string | null) => string }): string {
  const rows = [['date', 'description', 'category', 'amount', 'currency', 'paid_from'].join(',')]
  const sorted = [...d.transactions].sort((x, y) => (x.date ?? '').localeCompare(y.date ?? ''))
  for (const t of sorted) {
    rows.push([t.date, t.description, names.category(t.category), t.amount, t.currency || d.settings.currency,
               t.paidFrom ? names.bucket(t.paidFrom) : ''].map(v => csvCell(v)).join(','))
  }
  return rows.join('\n') + '\n'
}

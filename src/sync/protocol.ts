import { position, sortedTrades, type Holding, type PricePoint, type Trade } from '../engine'
import { rebaseTransaction } from '../engine/transactionFx'
import type { AppData } from '../store/types'

export interface RemoteDocument { protocol: number; revision: string; mode: 'legacy' | 'protected' | 'paused'; document: AppData | null; activationAllowed?: boolean; portfolioSchema?: number }
export const usesPortfolioLedgerV1 = (data: AppData | null | undefined): boolean => {
  const investments = data?.investments
  return !!investments && (Object.hasOwn(investments, 'ledgerSchema') || Array.isArray(investments.holdings) && investments.holdings.some(holding =>
    !!holding && typeof holding === 'object' && (Object.hasOwn(holding, 'tradeLedgerVersion') || Object.hasOwn(holding, 'opening') || Object.hasOwn(holding, 'deletedTrades'))))
}
export const hasPortfolioLedgerCapability = (remote: RemoteDocument | null | undefined) =>
  remote?.mode === 'protected' && Number.isSafeInteger(remote.portfolioSchema) && (remote.portfolioSchema ?? 0) >= 1
export interface PendingWrite { id: string; expected: string; document: AppData; localAtStart: AppData | null }
export interface DataConflict { id: string; paths: string[]; base: RemoteDocument | null; local: AppData | null; remote: RemoteDocument; cause?: 'revision' | 'expired-receipt' }
export interface RecoveryCopy { id: string; at: string; reason: 'resolution' | 'local-conflict' | 'retry' | 'expired-receipt' | 'restore'; local: AppData | null; remote: AppData | null; base: AppData | null }
export type CloudStatus = 'idle' | 'pending' | 'ok' | 'reconciled' | 'conflict' | 'upgrade' | 'paused'
export interface CloudState {
  format: 1; base: RemoteDocument | null; pending: PendingWrite | null; conflict: DataConflict | null
  recovery: RecoveryCopy[]; status: CloudStatus; lastAck?: { operation: string; revision: string }
  available?: boolean; cooldownUntil?: string
  activationBlocked?: boolean
  portfolioWritesBlocked?: boolean
}
export const canWritePortfolioLedger = (scopeKind: string, cloud?: Pick<CloudState, 'base' | 'portfolioWritesBlocked'> | null) =>
  scopeKind !== 'account' || (hasPortfolioLedgerCapability(cloud?.base) && !cloud?.portfolioWritesBlocked)
export const emptyCloud = (): CloudState => ({ format: 1, base: null, pending: null, conflict: null, recovery: [], status: 'idle' })
export const clone = <T,>(v: T): T => structuredClone(v)
/** UUIDv7 embeds the creation time so the server can reject an unreceipted replay after retention. */
export function createOperationId(now = Date.now()): string {
  if (!Number.isSafeInteger(now) || now < 0 || BigInt(now) >= (1n << 48n)) throw Error('invalid operation time')
  const bytes = crypto.getRandomValues(new Uint8Array(16)), timestamp = BigInt(now)
  for (let i = 5; i >= 0; i--) bytes[i] = Number((timestamp >> BigInt((5 - i) * 8)) & 255n)
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)])) : v
export const equal = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

export const EVENT = '/settings/events/'
/** The user's decision for each conflicting path ('/document', '/transactions/<id>', '/settings/currency', '/settings/events/<id>'…). */
export type Choices = Record<string, 'local' | 'remote'>
type Fields = Record<string, unknown>
interface Merge { paths: string[]; choices: Choices }
const isFields = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v)
/** One field as seen by one copy: [] when absent, [value] when present, so a removal counts as a change. */
const slot = (o: Fields, key: string): unknown[] => Object.hasOwn(o, key) ? [o[key]] : []
/** Three-way choice: the side that changed wins; null when both changed it differently. */
const pick = (b: unknown[], l: unknown[], r: unknown[]): unknown[] | null => equal(l, r) || equal(r, b) ? l : equal(l, b) ? r : null
const put = (out: Fields, key: string, value: unknown[]) => { if (value.length) out[key] = clone(value[0]); else delete out[key] }
const keys = (...objects: Fields[]) => new Set(objects.flatMap(o => Object.keys(o)))
const latest = (l: unknown[], r: unknown[]) => [...l, ...r].map(String).sort().slice(-1)
/** Sets (paid dates, active days): an addition or a removal made on either copy is kept. */
const mergeSet = (before: unknown[], left: unknown[], right: unknown[]) =>
  [...new Set([...left, ...right])].filter(x => left.includes(x) && right.includes(x) || !before.includes(x)).map(String).sort()
/** Lists of records with an `id` that merge item by item, per parent path. */
const BY_ID: Record<string, string[]> = { '': ['goals'], '/settings': ['events', 'categories', 'rules'], '/investments': ['holdings', 'deposits'] }

/** A value changed differently on both copies is asked once, by its path, then taken from the chosen copy. */
function decide(b: unknown[], l: unknown[], r: unknown[], path: string, m: Merge): unknown[] | null {
  const value = pick(b, l, r)
  if (value) return value
  if (m.choices[path]) return m.choices[path] === 'local' ? l : r
  m.paths.push(path); return null
}

/**
 * Field-level three-way merge of everything except `skip` (handled by the caller). Bookkeeping timestamps
 * (`…UpdatedAt`) never conflict; settings and lists with ids merge deeper. Only a field changed differently
 * on both copies becomes a question, for that field alone: everything else is already merged.
 */
function mergeFields(base: Fields, local: Fields, remote: Fields, prefix: string, skip: string[], m: Merge): Fields {
  const out = clone(local)
  for (const key of keys(base, local, remote)) {
    if (skip.includes(key)) continue
    const b = slot(base, key), l = slot(local, key), r = slot(remote, key), path = prefix + '/' + key
    if (key.endsWith('UpdatedAt')) { put(out, key, latest(l, r)); continue }
    if (key === 'settings' && !prefix && [b, l, r].every(s => isFields(s[0]))) { out[key] = mergeSettings(b[0] as Fields, l[0] as Fields, r[0] as Fields, m); continue }
    if (key === 'investments' && !prefix && [b, l, r].every(s => !s.length || isFields(s[0]))) {
      const merged = mergeFields((b[0] ?? {}) as Fields, (l[0] ?? {}) as Fields, (r[0] ?? {}) as Fields, '/investments', [], m)
      if (Object.keys(merged).length) out[key] = merged; else delete out[key]
      continue
    }
    if (BY_ID[prefix]?.includes(key) && [b, l, r].every(s => !s.length || Array.isArray(s[0])) && !pick(b, l, r)) {
      // a list missing on one copy (e.g. no goals yet) counts as empty
      const list = mergeById(...[b, l, r].map(s => (s[0] ?? []) as Fields[]) as [Fields[], Fields[], Fields[]], path, m)
      if (list) { out[key] = list; continue }
    }
    const value = decide(b, l, r, path, m)
    if (value) put(out, key, value)
  }
  return out
}

function mergeSettings(base: Fields, local: Fields, remote: Fields, m: Merge): Fields {
  const differentCurrency = local.currency !== remote.currency
  const skip = differentCurrency ? ['fxRates', 'fxDate', 'currency', 'fxManual'] : ['fxRates', 'fxDate']
  const out = mergeFields(base, local, remote, '/settings', skip, m)
  if (differentCurrency) {
    // Cambiare un tasso manuale e cambiare la valuta su due dispositivi sono scelte incompatibili.
    // La scelta della valuta porta con sé solo i tassi relativi a quella valuta.
    const pair = (s: Fields) => [s.currency, s.fxManual]
    const choice = decide(pair(base), pair(local), pair(remote), '/settings/currency', m)
    const source = choice?.[0] === remote.currency ? remote : local
    out.currency = source.currency
    put(out, 'fxManual', slot(source, 'fxManual'))
  }
  // Automatic exchange rates are a cache of public data, not a choice of the user: they follow the merged
  // currency and the most recent rates win (remote on a tie), so a daily refresh on two devices never conflicts.
  const sides = [remote, local].filter(s => s.currency === out.currency)
  if (!sides.length) return out
  const newest = sides.reduce((a, s) => String(s.fxDate ?? '') > String(a.fxDate ?? '') ? s : a), other = sides.find(s => s !== newest)
  if (sides.some(s => isFields(s.fxRates))) out.fxRates = { ...(isFields(other?.fxRates) ? other.fxRates : {}), ...(isFields(newest.fxRates) ? newest.fxRates : {}) }
  put(out, 'fxDate', slot(newest, 'fxDate'))
  return out
}

/** Calendar events, categories, rules, goals merge one by one, like transactions: an addition or a removal on one copy survives. Null = ids unusable. */
function mergeById(base: Fields[], local: Fields[], remote: Fields[], path: string, m: Merge): Fields[] | null {
  const lists = [base, local, remote]
  if (lists.some(list => list.some(e => !isFields(e) || typeof e.id !== 'string' || !e.id) || new Set(list.map(e => e.id)).size !== list.length)) return null
  const [b, l, r] = lists.map(list => new Map(list.map(e => [e.id as string, e]))), out: Fields[] = []
  for (const id of new Set([...l.keys(), ...r.keys(), ...b.keys()])) {
    const before = b.get(id), left = l.get(id), right = r.get(id), at = path + '/' + id
    let value = pick(before ? [before] : [], left ? [left] : [], right ? [right] : [])
    // Un obiettivo eliminato da una parte e modificato dall'altra richiede una scelta sull'intero obiettivo:
    // mantenere i nuovi versamenti accanto a removed=true li renderebbe invisibili.
    const goalRemoved = path === '/goals' && !!left?.removed !== !!right?.removed
    if (!value && before && left && right && !goalRemoved && !path.endsWith('/contributions')) {
      value = mergeItem(before, left, right, at, m)
    }
    if (!value && m.choices[at]) { const chosen = m.choices[at] === 'local' ? left : right; value = chosen ? [chosen] : [] }
    if (!value) { m.paths.push(at); continue }
    if (value.length) out.push(clone(value[0] as Fields))
  }
  return out
}

/** Fields that follow another field of the same item: the price history follows the amount it explains. */
const FOLLOWS: Record<string, string> = { prices: 'amount' }

type Side = 'local' | 'remote' | 'same' | 'asked'
interface TradeLedger { trades: Trade[]; deletedTrades: Record<string, string>; hasTrades: boolean; hasDeletes: boolean }
function mergeTradeLedger(base: Fields, local: Fields, remote: Fields, at: string, m: Merge): TradeLedger {
  const docs = [base, local, remote], hasTrades = docs.some(d => Object.hasOwn(d, 'trades'))
  const hasDeletes = docs.some(d => Object.hasOwn(d, 'deletedTrades'))
  if (m.choices[at + '/trades']) {
    const source = m.choices[at + '/trades'] === 'local' ? local : remote
    const tombstones = isFields(source.deletedTrades) ? clone(source.deletedTrades) as Record<string, string> : Object.create(null) as Record<string, string>
    return { trades: sortedTrades(Array.isArray(source.trades) ? source.trades as Trade[] : []), deletedTrades: tombstones,
      hasTrades: Object.hasOwn(source, 'trades'), hasDeletes: Object.hasOwn(source, 'deletedTrades') }
  }
  const lists = docs.map(d => Array.isArray(d.trades) ? d.trades as Fields[] : [])
  const tombs = docs.map(d => isFields(d.deletedTrades) ? d.deletedTrades : {})
  const maps = lists.map(() => new Map<string, Fields>())
  let valid = true
  for (let i = 0; i < lists.length; i++) for (const trade of lists[i]) {
    if (!isFields(trade) || typeof trade.id !== 'string' || !trade.id || typeof trade.date !== 'string'
      || typeof trade.units !== 'number' || !Number.isFinite(trade.units) || typeof trade.price !== 'number' || !Number.isFinite(trade.price)
      || Object.hasOwn(trade, 'sequence') && (!Number.isSafeInteger(trade.sequence) || (trade.sequence as number) < 0)) { valid = false; continue }
    if (maps[i].has(trade.id)) valid = false
    maps[i].set(trade.id as string, trade)
  }
  if (!docs.every(d => !Object.hasOwn(d, 'deletedTrades') || isFields(d.deletedTrades)
    && Object.values(d.deletedTrades).every(at => typeof at === 'string' && Number.isFinite(Date.parse(at))))) valid = false
  if (!valid) m.paths.push(at + '/trades')
  const ids = new Set([...maps.flatMap(map => [...map.keys()]), ...tombs.flatMap(t => Object.keys(t))])
  const trades: Trade[] = [], deletedTrades: Record<string, string> = Object.create(null)
  const sameTradeExceptSequence = (a: Fields | null, b: Fields | null) => {
    if (!a || !b) return a === b
    const left = { ...a }, right = { ...b }; delete left.sequence; delete right.sequence
    return equal(left, right)
  }
  for (const id of ids) {
    const state = (side: number) => ({ trade: maps[side].get(id) ?? null, deletedAt: Object.hasOwn(tombs[side], id) ? tombs[side][id] : null })
    const b = state(0), l = state(1), r = state(2), path = at + '/trades/' + id
    const localSequenceOnly = l.deletedAt === b.deletedAt && sameTradeExceptSequence(l.trade, b.trade) && !equal(l.trade, b.trade)
    const remoteSequenceOnly = r.deletedAt === b.deletedAt && sameTradeExceptSequence(r.trade, b.trade) && !equal(r.trade, b.trade)
    let next: ReturnType<typeof state> | null
    if (equal(l, r) || equal(r, b)) next = l
    else if (equal(l, b)) next = r
    else if (remoteSequenceOnly && !localSequenceOnly) next = l
    else if (localSequenceOnly && !remoteSequenceOnly) next = r
    else if (!l.trade && !r.trade && typeof l.deletedAt === 'string' && typeof r.deletedAt === 'string') {
      next = { trade: null, deletedAt: l.deletedAt > r.deletedAt ? l.deletedAt : r.deletedAt }
    } else if (m.choices[path]) next = m.choices[path] === 'local' ? l : r
    else { m.paths.push(path); continue }
    if (typeof next.deletedAt === 'string') deletedTrades[id] = next.deletedAt
    if (next.trade && typeof next.deletedAt !== 'string') trades.push(next.trade as unknown as Trade)
  }
  const byDay = new Map<string, Trade[]>()
  for (const trade of trades) byDay.set(trade.date, [...(byDay.get(trade.date) ?? []), trade])
  for (const [date, group] of byDay) {
    if (!group.some(t => t.units > 0) || !group.some(t => t.units < 0)) continue
    const explicit = group.every(t => Number.isSafeInteger(t.sequence) && (t.sequence ?? -1) >= 0)
      && new Set(group.map(t => t.sequence)).size === group.length
    const inherited = lists[0].filter(t => isFields(t) && t.date === date).length === group.length
      && group.every(t => { const before = maps[0].get(t.id); return before && equal(before, t) })
    if (!explicit && !inherited) m.paths.push(at + '/trades')
  }
  for (const group of byDay.values()) {
    const sequences = group.map(t => t.sequence)
    if (!group.every(t => Number.isSafeInteger(t.sequence) && (t.sequence ?? -1) >= 0)
      || new Set(sequences).size === group.length) continue
    sortedTrades(group).forEach((trade, sequence) => {
      const index = trades.findIndex(item => item.id === trade.id)
      if (index >= 0) trades[index] = { ...trade, sequence }
    })
  }
  return { trades: sortedTrades(trades), deletedTrades, hasTrades, hasDeletes }
}

interface ManualPrice { value: unknown[]; side: Side; date?: string }
function manualPriceDate(document: Fields, value: unknown[]): string | undefined {
  if (!value.length || typeof value[0] !== 'number' || !Number.isFinite(value[0]) || !Array.isArray(document.prices)) return undefined
  return document.prices.filter((point): point is Fields => isFields(point) && typeof point.date === 'string'
    && point.price === value[0]).map(point => point.date as string).sort().at(-1)
}
function selectManualPrice(base: Fields, local: Fields, remote: Fields, at: string, m: Merge) {
  const b = slot(base, 'manualPrice'), l = slot(local, 'manualPrice'), r = slot(remote, 'manualPrice')
  let value: unknown[], side: Side, date: string | undefined
  if (equal(l, r) || equal(r, b)) { value = l; side = equal(l, r) ? 'same' : 'local' }
  else if (equal(l, b)) { value = r; side = 'remote' }
  else {
    const localDate = manualPriceDate(local, l), remoteDate = manualPriceDate(remote, r)
    if (localDate && remoteDate && localDate !== remoteDate) {
      side = localDate > remoteDate ? 'local' : 'remote'; value = side === 'local' ? l : r
    } else {
      if (m.choices[at + '/manualPrice']) { side = m.choices[at + '/manualPrice']; value = side === 'local' ? l : r }
      else { m.paths.push(at + '/manualPrice'); side = 'asked'; value = l }
    }
  }
  if (side === 'local' || side === 'remote') date = manualPriceDate(side === 'local' ? local : remote, value)
  else if (side === 'same') date = manualPriceDate(local, value) ?? manualPriceDate(remote, value)
  else date = manualPriceDate(local, value)
  if (side === 'asked' && m.choices[at + '/manualPrice']) {
    side = m.choices[at + '/manualPrice']; value = side === 'local' ? l : r
    date = manualPriceDate(side === 'local' ? local : remote, value)
  }
  return { value, side, date }
}

/*
 * Manual price and its existing date history form one schema-5 contract. A different-day
 * update can be ordered by that history; two different prices for the same day remain a choice.
 */
function mergePricePoints(base: Fields, local: Fields, remote: Fields, at: string, m: Merge, manual: ManualPrice): PricePoint[] {
  const docs = [base, local, remote], raw = docs.map(d => Array.isArray(d.prices) ? d.prices as Fields[] : [])
  const maps = raw.map(() => new Map<string, Fields>())
  let valid = true
  for (let i = 0; i < raw.length; i++) for (const point of raw[i]) {
    if (!isFields(point) || typeof point.date !== 'string' || typeof point.price !== 'number' || !Number.isFinite(point.price) || point.price <= 0) { valid = false; continue }
    if (maps[i].has(point.date as string)) valid = false
    maps[i].set(point.date as string, point)
  }
  if (!valid) m.paths.push(at + '/prices')
  // The amount is unresolved: history follows that parent decision and must not create
  // a second, independent conflict. resolveConflict reruns this merge with the chosen side.
  if (manual.side === 'asked') return Array.isArray(local.prices) ? clone(local.prices) as PricePoint[] : []
  const chosenSide = manual.side === 'remote' ? 2 : 1
  const source = docs[chosenSide], chosenPoint = manual.date && Array.isArray(source.prices)
    ? (source.prices as Fields[]).find(point => point.date === manual.date && point.price === manual.value[0]) : undefined
  const dates = new Set(maps.flatMap(map => [...map.keys()])), result: PricePoint[] = []
  for (const date of dates) {
    const b = maps[0].get(date), l = maps[1].get(date), r = maps[2].get(date), path = at + '/prices/' + date
    let next: Fields | undefined
    if (date === manual.date && chosenPoint) next = chosenPoint
    else if (equal(l, r) || equal(r, b)) next = l
    else if (equal(l, b)) next = r
    else if (m.choices[path]) next = m.choices[path] === 'local' ? l : r
    else { m.paths.push(path); continue }
    if (next) result.push(next as unknown as PricePoint)
  }
  return result.sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Two edits of the same item combine field by field; the paid dates (`done`) merge as a set. Only a field changed
 * differently on both copies is asked (`<item>/<field>`): the other copy's independent edits to the same item stay.
 * A dependent field (FOLLOWS) is never asked: it comes from the copy whose value of its parent field was kept.
 */
function mergeItem(base: Fields, local: Fields, remote: Fields, at: string, m: Merge): unknown[] {
  const out = clone(local), kept: Record<string, 'local' | 'remote' | 'same' | 'asked'> = {}
  const all = [...keys(base, local, remote)]
  const ledgerAware = [base, local, remote].some(h => h.tradeLedgerVersion === 1 || isFields(h.opening))
  const ledger = all.some(key => key === 'trades' || key === 'deletedTrades') ? mergeTradeLedger(base, local, remote, at, m) : null
  if (ledger) {
    if (ledger.hasTrades) out.trades = ledger.trades; else delete out.trades
    if (ledger.hasDeletes) out.deletedTrades = ledger.deletedTrades; else delete out.deletedTrades
    kept.trades = 'same'
  }
  const hasManualPrice = all.includes('manualPrice')
  const manual = hasManualPrice ? selectManualPrice(base, local, remote, at, m) : null
  const manualPriceHistory = hasManualPrice || [base, local, remote].some(item => Array.isArray(item.prices)
    && (item.prices as unknown[]).some(point => isFields(point) && Object.hasOwn(point, 'price')))
  if (manual) {
    if (manual.value.length) out.manualPrice = manual.value[0]; else delete out.manualPrice
    kept.manualPrice = manual.side
  }
  if (all.includes('prices') && manualPriceHistory) {
    const history = mergePricePoints(base, local, remote, at, m, manual ?? { value: [], side: 'same' })
    if (base.prices || local.prices || remote.prices) out.prices = history; else delete out.prices
  }
  for (const key of [...all.filter(k => !FOLLOWS[k]), ...all.filter(k => FOLLOWS[k])]) {
    if (['trades', 'deletedTrades', 'manualPrice'].includes(key) || key === 'prices' && manualPriceHistory
      || ledgerAware && ['units', 'avgPrice'].includes(key)) continue
    const b = slot(base, key), l = slot(local, key), r = slot(remote, key)
    if (key === 'contributions' && at.startsWith('/goals/') && [b, l, r].every(s => Array.isArray(s[0])) && !pick(b, l, r)) {
      const entries = mergeById(b[0] as Fields[], l[0] as Fields[], r[0] as Fields[], at + '/contributions', m)
      if (entries) {
        out.contributions = entries.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)))
        continue
      }
    }
    if (key === 'done' && [b, l, r].every(s => Array.isArray(s[0]))) { out.done = mergeSet(b[0] as unknown[], l[0] as unknown[], r[0] as unknown[]); continue }
    if (/^updatedAt$|UpdatedAt$/.test(key)) { put(out, key, latest(l, r)); continue }
    const parent = FOLLOWS[key] && kept[FOLLOWS[key]]
    if (parent === 'asked') continue                                     // resolved together with its parent field
    // the copy that gave the parent field gives this one too, even if only the other copy touched it:
    // otherwise the history could keep a price of the discarded version
    if (parent === 'local' || parent === 'remote') { put(out, key, parent === 'local' ? l : r); continue }
    if (parent === 'same' && !pick(b, l, r)) {
      const lists = [b, l, r].map(s => Array.isArray(s[0]) ? s[0] as unknown[] : [])
      put(out, key, [[...new Map([...lists[1], ...lists[2]].map(x => [JSON.stringify(x), x])).values()]
        .filter(x => !lists[0].some(y => equal(x, y)) || lists[1].some(y => equal(x, y)) && lists[2].some(y => equal(x, y)))
        .sort((x, y) => String((x as Fields).date ?? '').localeCompare(String((y as Fields).date ?? '')))])
      continue
    }
    const value = decide(b, l, r, at + '/' + key, m)
    if (!value) { kept[key] = 'asked'; continue }
    kept[key] = equal(l, r) ? 'same' : equal(value, l) ? 'local' : 'remote'
    put(out, key, value)
  }
  if (ledgerAware) {
    const derived = position(out as unknown as Holding)
    out.units = derived.units; out.avgPrice = derived.avgPrice
  }
  return [out]
}

/**
 * A category removed on one copy while the other copy added or changed something that uses it comes back,
 * so the new item never points to a category that no longer exists. Untouched old items do not revive it.
 */
function keepUsedCategories(base: AppData, local: AppData, remote: AppData, document: AppData) {
  const s = document.settings
  if (!Array.isArray(s?.categories) || !Array.isArray(s.events)) return
  const have = new Set(s.categories.map(c => c.id))
  const known = new Map([base, remote, local].flatMap(d => d.settings.categories ?? []).map(c => [c.id, c]))
  const touched = <T extends { id: string }>(items: T[], before: T[] = []) => {
    const previous = new Map(before.map(item => [item.id, item]))
    return items.filter(item => !equal(item, previous.get(item.id)))
  }
  const used = [...touched(s.events, base.settings.events), ...touched(document.transactions, base.transactions), ...touched(s.rules ?? [], base.settings.rules),
    ...touched(Array.isArray(document.inbox) ? document.inbox : [], base.inbox)]   // anche i movimenti importati da confermare
  for (const { category } of used) if (category && !have.has(category) && known.has(category)) { s.categories.push(clone(known.get(category)!)); have.add(category) }
}

/** Concurrent sales that overdraw a shared balance are an explicit conflict; keep both source documents intact. */
function guardPortfolioOverdraw(local: AppData, remote: AppData, document: AppData, m: Merge) {
  for (const holding of document.investments?.holdings ?? []) {
    if (position(holding).oversoldUnits <= 0) continue
    const path = `/investments/holdings/${holding.id}/trades`, choice = m.choices[path]
    if (choice) {
      const source = (choice === 'local' ? local : remote).investments?.holdings.find(h => h.id === holding.id)
      if (source) for (const key of ['opening', 'tradeLedgerVersion', 'trades', 'deletedTrades', 'units', 'avgPrice'] as const) {
        if (Object.hasOwn(source, key)) (holding as unknown as Fields)[key] = clone(source[key])
        else delete (holding as unknown as Fields)[key]
      }
    }
    if (position(holding).oversoldUnits > 0) m.paths.push(path)
  }
}

export function reconcile(base: AppData | null, local: AppData | null, remote: AppData | null, choices: Choices = {}): { document: AppData | null; paths: string[] } {
  if (equal(local, remote) || equal(remote, base)) return { document: clone(local), paths: [] }
  if (equal(local, base)) return { document: clone(remote), paths: [] }
  if (!base || !local || !remote) return { document: null, paths: ['/document'] }
  // Indicizzare una sola volta: la ricerca per ogni id su ciascun archivio era quadratica sugli estratti lunghi.
  const copies = [base, local, remote].map(d => ({
    currency: d.settings.currency,
    transactions: new Map(d.transactions.map(t => [t.id, t])), deleted: d.deleted, count: d.transactions.length,
  }))
  const ids = new Set<string>()
  for (const copy of copies) {
    if (copy.transactions.size !== copy.count) return { document: null, paths: ['/document'] }
    for (const id of copy.transactions.keys()) {
      if (typeof id !== 'string' || !id) return { document: null, paths: ['/document'] }
      ids.add(id)
    }
    for (const id of Object.keys(copy.deleted ?? {})) ids.add(id)
  }
  // La casella è comune ai due dispositivi. Se entrambi hanno preso la stessa decisione, l'ora di
  // conferma è solo un dettaglio. Un client precedente può aver assegnato un altro id al movimento:
  // in quel caso non è sicuro sommare le due copie né scartarne una per somiglianza.
  const confirmed = new Set<string>()
  if (base.inbox?.length && local.importDone && remote.importDone) {
    const left = { ...local.importDone }, right = { ...remote.importDone }
    for (const { id, fingerprint } of base.inbox) {
      if (!Object.hasOwn(left, fingerprint) || !Object.hasOwn(right, fingerprint) || copies[0].transactions.has(id)) continue
      const onDevice = copies[1].transactions.has(id), onServer = copies[2].transactions.has(id)
      if (onDevice !== onServer) return { document: null, paths: ['/document'] }
      if (!onDevice) continue
      confirmed.add(id)
      const at = left[fingerprint] > right[fingerprint] ? left[fingerprint] : right[fingerprint]
      left[fingerprint] = at
      right[fingerprint] = at
    }
    local = { ...local, importDone: left }
    remote = { ...remote, importDone: right }
  }
  const m: Merge = { paths: [], choices }
  const document = mergeFields(base as unknown as Fields, local as unknown as Fields, remote as unknown as Fields, '', ['transactions', 'deleted', 'activity'], m) as unknown as AppData
  const entity = (copy: typeof copies[number], id: string) => {
    const tx = copy.transactions.get(id)
    return { tx: tx && rebaseTransaction(tx, copy.currency, document.settings.currency),
      deleted: copy.deleted && Object.hasOwn(copy.deleted, id) ? copy.deleted[id] : undefined }
  }
  document.transactions = []; document.deleted = Object.create(null)
  for (const id of ids) {
    const b = entity(copies[0], id), l = entity(copies[1], id), r = entity(copies[2], id), path = '/transactions/' + id
    let next: typeof l
    if (equal(l, r) || equal(r, b)) next = l
    else if (equal(l, b)) next = r
    else if (confirmed.has(id) && l.tx && r.tx && l.deleted === r.deleted
      && equal({ ...l.tx, updatedAt: undefined }, { ...r.tx, updatedAt: undefined })) {
      next = (l.tx.updatedAt ?? '') > (r.tx.updatedAt ?? '') ? l : r
    }
    else if (choices[path]) next = choices[path] === 'local' ? l : r
    else { m.paths.push(path); continue }
    if (next.tx) document.transactions.push(clone(next.tx))
    if (next.deleted !== undefined) document.deleted![id] = next.deleted
  }
  if (base.activity || local.activity || remote.activity) document.activity = mergeSet(base.activity ?? [], local.activity ?? [], remote.activity ?? []).slice(-400)
  else delete document.activity
  keepUsedCategories(base, local, remote, document)
  guardPortfolioOverdraw(local, remote, document, m)
  return { document, paths: [...new Set(m.paths)].sort() }
}

/** Selezione esplicita; la versione scartata viene archiviata dal chiamante prima dell'upload. */
export function resolveConflict(conflict: DataConflict, choices: Choices): AppData | null {
  if (conflict.paths.some(path => !['local', 'remote'].includes(choices[path]))) throw Error('incomplete conflict decision')
  if (conflict.paths.includes('/document')) return clone(choices['/document'] === 'local' ? conflict.local : conflict.remote.document)
  const merged = reconcile(conflict.base?.document ?? null, conflict.local, conflict.remote.document, choices)
  if (!merged.document || merged.paths.length) throw Error('invalid conflict')
  return merged.document
}

/** The value at a conflict path inside one copy (lists with ids are addressed by id). Presentation only. */
export function valueAt(document: AppData | null, path: string): unknown {
  let value: unknown = document
  for (const part of path.split('/').slice(1)) {
    if (Array.isArray(value)) value = value.find(item => isFields(item) && item.id === part)
    else value = isFields(value) ? value[part] : undefined
  }
  return value
}

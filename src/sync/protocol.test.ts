import { describe, expect, it } from 'vitest'
import { defaultSettings, deleteTrade, emptyInvestments, position, recordTrade, withPrice } from '../engine'
import type { AppData } from '../store/types'
import { clone, reconcile } from './protocol'
const tx = (id: string, amount = 1) => ({ id, amount, date: '2026-10-18', description: id, category: 'groceries' })
const make = (...ids: string[]): AppData => ({ version: 1, settings: defaultSettings({ firstMonth: { year: 2026, month: 10 } }), transactions: ids.map(id => tx(id)) })
describe('three-way synchronization', () => {
  it('un movimento offline in dollari conserva il tasso originario in euro se il budget passa alle sterline', () => {
    const base = make(), laptop = clone(base), phone = clone(base)
    base.settings.currency = phone.settings.currency = 'EUR'
    laptop.settings.currency = 'GBP'
    phone.transactions.push({ ...tx('cena', 100), currency: 'USD', fxRate: 0.9 })
    for (const result of [reconcile(base, laptop, phone), reconcile(base, phone, laptop)]) {
      expect(result.paths).toEqual([])
      expect(result.document!.transactions[0]).toMatchObject({ currency: 'USD', fxRate: null, fxHistory: { EUR: 0.9 } })
    }
  })
  it('un tasso manuale concorrente richiede di scegliere la valuta di riferimento, salvando le altre modifiche', () => {
    const base = make(), laptop = clone(base), phone = clone(base)
    base.settings.currency = phone.settings.currency = 'EUR'
    laptop.settings.currency = 'GBP'
    phone.settings.fxManual = { USD: 0.9 }
    phone.settings.monthStartDay = 7
    expect(reconcile(base, laptop, phone).paths).toEqual(['/settings/currency'])
    const gbp = reconcile(base, laptop, phone, { '/settings/currency': 'local' }).document!.settings
    expect(gbp).toMatchObject({ currency: 'GBP', monthStartDay: 7 })
    expect(gbp.fxManual).toBeUndefined()
    const eur = reconcile(base, laptop, phone, { '/settings/currency': 'remote' }).document!.settings
    expect(eur).toMatchObject({ currency: 'EUR', fxManual: { USD: 0.9 }, monthStartDay: 7 })
  })
  it('unisce due versamenti offline sullo stesso obiettivo senza duplicare quello iniziale', () => {
    const base = make()
    base.goals = [{ id: 'viaggio', name: 'Viaggio', icon: 'plane', target: 200, deadline: null, createdAt: '2026-10-01',
      updatedAt: '2026-10-01', contributions: [{ id: 'inizio', amount: 50, date: '2026-10-01' }] }]
    const local = clone(base), remote = clone(base)
    local.goals![0].contributions.push({ id: 'phone', amount: 20, date: '2026-10-10' })
    remote.goals![0].contributions.push({ id: 'pc', amount: 30, date: '2026-10-06' })
    for (const merged of [reconcile(base, local, remote), reconcile(base, remote, local)]) {
      expect(merged.paths).toEqual([])
      expect(merged.document!.goals![0].contributions.map(c => c.id)).toEqual(['inizio', 'pc', 'phone'])
    }
  })

  it('la cancellazione di un obiettivo e un nuovo versamento richiedono una scelta sull’obiettivo intero', () => {
    const base = make()
    base.goals = [{ id: 'viaggio', name: 'Viaggio', icon: 'plane', target: 200, deadline: null, createdAt: '2026-10-01',
      updatedAt: '2026-10-01', contributions: [] }]
    const local = clone(base), remote = clone(base)
    local.goals![0].removed = true
    remote.goals![0].contributions.push({ id: 'pc', amount: 30, date: '2026-10-06' })
    expect(reconcile(base, local, remote).paths).toEqual(['/goals/viaggio'])
    expect(reconcile(base, local, remote, { '/goals/viaggio': 'remote' }).document!.goals).toEqual(remote.goals)
    expect(reconcile(base, local, remote, { '/goals/viaggio': 'local' }).document!.goals).toEqual(local.goals)
  })
  it('preserves independent additions and unknown document fields without financial rounding', () => {
    const base = { ...make(), retained: { precision: 0.000123456 } }, a = clone(base), b = clone(base)
    a.transactions.push(tx('one')); b.transactions.push(tx('two'))
    expect(reconcile(base, a, b)).toMatchObject({ paths: [], document: { retained: base.retained, transactions: expect.arrayContaining([tx('one'), tx('two')]) } })
  })
  it('does not invent a common base for different existing archives', () => {
    expect(reconcile(null, make('local'), make('remote')).paths).toEqual(['/document'])
  })
  it('blocks incompatible edits even when a device clock is far in the future', () => {
    const base = make('one'), a = clone(base), b = clone(base)
    a.transactions[0] = { ...tx('one', 20), updatedAt: '2100-01-01' }; b.transactions[0] = { ...tx('one', 30), updatedAt: '1900-01-01' }
    expect(reconcile(base, a, b).paths).toEqual(['/transactions/one'])
  })
  it('blocks modification versus deletion without resurrecting or discarding an edit', () => {
    const base = make('one'), a = clone(base), b = make()
    a.transactions[0].amount = 20; b.deleted = { one: '2100-01-01' }
    expect(reconcile(base, a, b).paths).toEqual(['/transactions/one'])
  })
  it('asks only about incompatible settings and preserves both documents', () => {
    const base = make(), a = clone(base), b = clone(base); a.settings.currency = 'USD'; b.settings.currency = 'GBP'
    expect(reconcile(base, a, b).paths).toEqual(['/settings/currency']); expect(a.settings.currency).toBe('USD')
  })
  it('does not silently collapse duplicate transaction IDs', () => {
    expect(reconcile(make(), make('duplicate', 'duplicate'), make('other')).paths).toEqual(['/document'])
  })
  it('accepts identical archives and an unmodified side, with exact values', () => {
    const a = make('one'); a.transactions[0].amount = 0.000123456
    expect(reconcile(null, a, clone(a))).toEqual({ paths: [], document: a })
    expect(reconcile(a, a, null)).toEqual({ paths: [], document: null })
  })
  it('preserves existing IDs that coincide with JavaScript prototype property names', () => {
    const base = make('__proto__', 'constructor'), local = clone(base), remote = clone(base)
    local.transactions = []; local.deleted = { ['__proto__']: '2026-10-18', constructor: '2026-10-18' }; remote.transactions.push(tx('independent'))
    const result = reconcile(base, local, remote)
    expect(result.paths).toEqual([]); expect(Object.hasOwn(result.document!.deleted!, '__proto__')).toBe(true)
    expect(Object.hasOwn(result.document!.deleted!, 'constructor')).toBe(true)
  })
  it('merges two offline trade additions by ID deterministically in either device order', () => {
    const h = { id: 'legacy', name: 'ETF', units: 10, avgPrice: 100 }, base = make() as AppData
    base.investments = { ...emptyInvestments(), holdings: [h] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = recordTrade(local.investments!.holdings[0], { id: 'buy-a', date: '2026-10-20', units: 1, price: 120 })
    remote.investments!.holdings[0] = recordTrade(remote.investments!.holdings[0], { id: 'buy-b', date: '2026-10-20', units: 1, price: 130 })
    local.investments!.ledgerSchema = remote.investments!.ledgerSchema = 1
    const ab = reconcile(base, local, remote), ba = reconcile(base, remote, local)
    expect(ab.paths).toEqual([]); expect(ba.paths).toEqual([])
    expect(ab.document).toEqual(ba.document)
    const holding = ab.document!.investments!.holdings[0]
    expect(holding.trades!.map(t => t.id)).toEqual(['buy-a', 'buy-b'])
    expect(holding.trades!.map(t => t.sequence)).toEqual([0, 1])
    expect(position(holding)).toMatchObject({ units: 12, costBasis: 1250 })
    expect(position(holding).avgPrice).toBeCloseTo(1250 / 12, 12)
    expect(holding.units).toBe(12) // snapshot legacy coerente col ledger
  })
  it('chiede una scelta per buy/sell offline con lo stesso ordine intragiornaliero', () => {
    const base = make() as AppData
    base.investments = { ...emptyInvestments(), ledgerSchema: 1, holdings: [{ id: 'h', name: 'ETF', units: 0, avgPrice: null,
      tradeLedgerVersion: 1, opening: { units: 0, cost: 0 } }] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = recordTrade(local.investments!.holdings[0], { id: 'a-buy', date: '2026-10-20', units: 1, price: 100 })
    remote.investments!.holdings[0] = recordTrade(remote.investments!.holdings[0], { id: 'z-sell', date: '2026-10-20', units: -1, price: 110 })
    const path = '/investments/holdings/h/trades', conflict = reconcile(base, local, remote)
    expect(conflict.paths).toEqual([path])
    expect(conflict.document!.investments!.holdings[0].trades).toHaveLength(2)
    expect(reconcile(base, local, remote, { [path]: 'local' }).document!.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['a-buy'])
  })
  it('conserva entrambi i lati di vendite concorrenti eccedenti e richiede una scelta', () => {
    const base = make() as AppData
    base.investments = { ...emptyInvestments(), ledgerSchema: 1, holdings: [{ id: 'h', name: 'ETF', units: 10, avgPrice: 100 }] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = recordTrade(local.investments!.holdings[0], { id: 'sell-a', date: '2026-10-20', units: -6, price: 110 })
    remote.investments!.holdings[0] = recordTrade(remote.investments!.holdings[0], { id: 'sell-b', date: '2026-10-20', units: -6, price: 111 })
    const path = '/investments/holdings/h/trades', conflict = reconcile(base, local, remote)
    expect(conflict.paths).toEqual([path])
    expect(conflict.document!.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['sell-a', 'sell-b'])
    expect(local.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['sell-a'])
    expect(remote.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['sell-b'])
    const selected = reconcile(base, local, remote, { [path]: 'remote' })
    expect(selected.paths).toEqual([])
    expect(selected.document!.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['sell-b'])
    expect(position(selected.document!.investments!.holdings[0])).toMatchObject({ units: 4, oversoldUnits: 0 })
  })
  it('un delete trade convergente resta tombstone e non risorge con una terza aggiunta', () => {
    const base = make() as AppData
    const holding = recordTrade({ id: 'h', name: 'ETF', units: 10, avgPrice: 100 }, { id: 'old', date: '2026-10-18', units: 1, price: 120 })
    base.investments = { ...emptyInvestments(), ledgerSchema: 1, holdings: [holding] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = deleteTrade(local.investments!.holdings[0], 'old', '2026-10-21T12:00:00.000Z')
    remote.investments!.holdings[0] = recordTrade(remote.investments!.holdings[0], { id: 'new', date: '2026-10-20', units: 2, price: 90 })
    const merged = reconcile(base, local, remote)
    expect(merged.paths).toEqual([])
    expect(merged.document!.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['new'])
    expect(merged.document!.investments!.holdings[0].deletedTrades).toEqual({ old: '2026-10-21T12:00:00.000Z' })
    expect(reconcile(base, merged.document, remote).document!.investments!.holdings[0].trades!.map(t => t.id)).toEqual(['new'])
  })
  it('unisce lo storico manuale e segue l’aggiornamento più recente senza aggiungere campi schema', () => {
    const base = make() as AppData
    const h = withPrice({ id: 'h', name: 'ETF', units: 1, avgPrice: 100 }, 100, '2026-10-18')
    base.investments = { ...emptyInvestments(), holdings: [h] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = withPrice(local.investments!.holdings[0], 110, '2026-10-19')
    remote.investments!.holdings[0] = withPrice(remote.investments!.holdings[0], 120, '2026-10-20')
    const merged = reconcile(base, local, remote)
    const result = merged.document!.investments!.holdings[0]
    expect(merged.paths).toEqual([])
    expect(result.manualPrice).toBe(120); expect(result).not.toHaveProperty('manualPriceDate')
    expect(result.prices).toEqual([{ date: '2026-10-18', price: 100 }, { date: '2026-10-19', price: 110 }, { date: '2026-10-20', price: 120 }])
  })
  it('stesso giorno con prezzo diverso è conflitto e la scelta mantiene prezzo e storico coerenti', () => {
    const base = make() as AppData
    base.investments = { ...emptyInvestments(), holdings: [withPrice({ id: 'h', name: 'ETF', units: 1, avgPrice: 100 }, 100, '2026-10-18')] }
    const local = clone(base), remote = clone(base)
    local.investments!.holdings[0] = withPrice(local.investments!.holdings[0], 110, '2026-10-20')
    remote.investments!.holdings[0] = withPrice(remote.investments!.holdings[0], 120, '2026-10-20')
    const path = '/investments/holdings/h/manualPrice', first = reconcile(base, local, remote)
    expect(first.paths).toEqual([path])
    const resolved = reconcile(base, local, remote, { [path]: 'remote' })
    expect(resolved.paths).toEqual([])
    expect(resolved.document!.investments!.holdings[0].manualPrice).toBe(120)
    expect(resolved.document!.investments!.holdings[0]).not.toHaveProperty('manualPriceDate')
    expect(resolved.document!.investments!.holdings[0].prices!.at(-1)).toEqual({ date: '2026-10-20', price: 120 })
  })
})

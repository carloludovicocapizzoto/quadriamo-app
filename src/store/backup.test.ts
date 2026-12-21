import { describe, expect, it } from 'vitest'
import { defaultSettings, emptyInvestments, position, priceHistory, recordTrade, withPrice } from '../engine'
import type { AppData } from './types'
import { parseBackup } from './backup'
import { demoAppData } from '../demo'

describe('ripristino di un archivio personale', () => {
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 3 } })
  const tx = { id: 'm1', date: '2026-03-05', amount: 10, description: 'Spesa', category: 'groceries' }
  const source = { version: 1, settings, transactions: [tx] }

  it.each(['it', 'en', 'fr', 'es'] as const)('ricarica la demo completa in %s', lang => {
    const data = demoAppData('2026-03-15', lang)
    expect(parseBackup(JSON.stringify(data))).toMatchObject(data)
  })

  it.each([
    { settings: { ...settings, schema: 6 } },
    { settings: { ...settings, schema: -1 } },
    { settings: { ...settings, firstMonth: { year: -1, month: 1 } } },
    { settings: { ...settings, firstMonth: {} } },
    { settings: { ...settings, firstMonth: { year: 2026, month: 13 } } },
    { settings: { ...settings, buckets: Array(4).fill(settings.buckets[0]) } },
    { settings: { ...settings, recurring: [], events: undefined } },
    { settings: { ...settings, events: [{ id: 'e', date: '2026-03-01' }] } },
    { transactions: [tx, tx] },
    { transactions: [{ ...tx, date: '2026-02-29' }] },
    { transactions: [{ ...tx, amount: '10' }] },
    { inbox: {} },
    { payday: { '2026-03': 'a' } },
    { profile: {} },
    { settings: { ...settings, rules: {} } },
    { goals: [{ id: 'g' }] },
    { investments: {} },
    { investments: { ...emptyInvestments(), ledgerSchema: 2 } },
  ])('rifiuta dati incompatibili prima di sostituire il budget (%#)', patch => {
    expect(() => parseBackup(JSON.stringify({ ...source, ...patch }))).toThrow()
  })

  it('converte i ricorrenti prima di mostrare le scadenze che andrebbero perse', () => {
    const recurring = [{ name: 'Affitto', day: 1, amount: 500, category: 'rent', active: true }]
    const backup = parseBackup(JSON.stringify({ ...source, settings: { ...settings, schema: 4, events: undefined, recurring } }))
    expect(backup.settings.events).toMatchObject([{ id: 'rec1', title: 'Affitto', date: '2026-03-01' }])
    expect(backup.settings.schema).toBe(5)
  })

  it('mantiene movimenti incompleti con valori nulli e la data di cancellazione del profilo', () => {
    const incomplete = { ...tx, date: null, amount: null, category: null }
    const original = { ...source, transactions: [incomplete], profileUpdatedAt: '2026-03-06T15:00:00Z' }
    expect(parseBackup(JSON.stringify(original))).toMatchObject(original)
  })
})

describe('portfolio JSON backup compatibility', () => {
  it('round-trips an undated legacy opening and a trade without changing quantity or cost', () => {
    const holding = recordTrade({ id: 'legacy', name: 'ETF', units: 10, avgPrice: 100 },
      { id: 'buy-1', date: '2026-03-01', units: 1, price: 120 })
    const source: AppData = { version: 1, settings: defaultSettings({ firstMonth: { year: 2026, month: 3 } }), transactions: [],
      investments: { ...emptyInvestments(), ledgerSchema: 1, holdings: [holding] } }
    const backup = parseBackup(JSON.stringify(source))
    expect(backup.investments!.holdings[0].opening).toEqual({ units: 10, cost: 1000 })
    expect(backup.investments!.holdings[0].opening).not.toHaveProperty('date')
    expect(position(backup.investments!.holdings[0])).toMatchObject({ units: 11, costBasis: 1120 })
  })
  it('round-trips ledger markers, manual price history, PAC and deposits exactly', () => {
    const opening = recordTrade({ id: 'legacy', name: 'ETF', currency: 'USD', units: 10, avgPrice: 100 },
      { id: 'buy-1', date: '2026-03-01', units: 1, price: 120 })
    const holding = withPrice(opening, 130, '2026-03-02')
    const investments = { ...emptyInvestments(), ledgerSchema: 1 as const, holdings: [holding],
      deposits: [{ id: 'deposit', name: 'Term deposit', amount: 500, yearlyRate: 0.02, start: '2026-01-01', termMonths: 12 }],
      pac: { monthly: 120, yearlyReturn: 0.06, years: 10 }, portfolioValues: { '2026-03': 1200 } }
    const source: AppData = { version: 1, settings: defaultSettings({ firstMonth: { year: 2026, month: 3 } }), transactions: [], investments }

    const backup = parseBackup(JSON.stringify(source))
    expect(backup.investments).toEqual(investments)
    expect(backup.investments!.holdings[0].opening).not.toHaveProperty('date')
    expect(position(backup.investments!.holdings[0])).toMatchObject({ units: 11, costBasis: 1120 })
    expect(priceHistory(backup.investments!.holdings[0])).toEqual([
      { date: '2026-03-01', price: 120 }, { date: '2026-03-02', price: 130 },
    ])
  })
})

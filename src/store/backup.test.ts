import { describe, expect, it } from 'vitest'
import { defaultSettings, emptyInvestments, position, priceHistory, recordTrade, withPrice } from '../engine'
import type { AppData } from './types'
import { parseBackup } from './backup'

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

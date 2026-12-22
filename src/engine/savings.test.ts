import { describe, expect, it } from 'vitest'
import { SAVINGS, answer, categoryChanges, computeMonth, defaultSettings, emptyInvestments, forecastMonth, monthReceipt, partInterest, portfolioSummary, savingsOf, type Transaction } from './index'

const base = defaultSettings({ firstMonth: { year: 2026, month: 12 } })
const s = { ...base, capital: { date: '2026-12-01', parts: [{ id: 'a', name: 'Conto', kind: 'liquid' as const, amount: 1000, policy: 'always' as const }],
  history: [{ date: '2026-12-01', total: 1000 }] } }
const exp = base.categories.find(c => c.type === 'expense' && c.defaultBucket === 'essentials')!.id
const inc = base.categories.find(c => c.type === 'income')!.id
const txs: Transaction[] = [
  { id: '1', date: '2026-12-01', description: 'Stipendio', category: inc, amount: 1000 },
  { id: '2', date: '2026-12-02', description: 'Spesa', category: exp, amount: 50 },
  { id: '3', date: '2026-12-02', description: 'Lavatrice', category: exp, amount: 300, paidFrom: SAVINGS },
  { id: '4', date: '2026-11-20', description: 'Prima del saldo', category: exp, amount: 99, paidFrom: SAVINGS },
]

describe('Risparmi', () => {
  it('una spesa pagata con i risparmi abbassa i risparmi, non le parti né il mese', () => {
    const sv = savingsOf(txs, s, '2026-12-02')
    expect(sv).toMatchObject({ start: 1000, spent: 300, balance: 700 })
    expect(sv.txs.map(t => t.id)).toEqual(['3'])   // quella prima dell'ultimo saldo è già compresa nel saldo
    const r = computeMonth({ year: 2026, month: 12 }, txs, s, '2026-12-02')
    expect(r.spent).toBeCloseTo(50)
    const ess = r.buckets.find(b => b.bucket.id === 'essentials')!
    expect(ess.spent).toBeCloseTo(50)
  })
  it('senza risparmi segnati il saldo parte da zero', () => {
    expect(savingsOf(txs, base, '2026-12-02').balance).toBe(-399)
  })
  it('la ricevuta, il grafico per categoria e Quadrino distinguono le uscite dal capitale e i versamenti al fondo', () => {
    const today = '2026-12-03'
    const settings = { ...s, firstMonth: { year: 2026, month: 11 } }
    const ym = { year: 2026, month: 12 }
    const entries = [...txs, { ...txs[0], id: 'to-fund', category: 'safetyFundSaving', amount: 110 }]
    const receipt = monthReceipt(ym, entries, settings, today)
    expect(receipt.spent).toBe(50)
    expect(receipt.lines.map(l => l.amount)).toEqual([50])
    const r = computeMonth(ym, entries, settings, today)
    expect(r.byCategory.find(x => x.category.id === exp)?.amount).toBe(50)
    expect(answer('topSpend', { r, s: settings, today })).toMatchObject({ money: { amount: 50 }, num: { pct: 100 } })
    expect(categoryChanges(ym, entries, settings, today).map(x => x.now)).toEqual([50])
  })
  it('tiene separati risparmi, trasferimenti nelle quattro parti e valore del ledger investimenti', () => {
    const mixed: Transaction[] = [
      { id: 'income', date: '2026-12-01', description: 'Entrata', category: inc, amount: 1000 },
      { id: 'to-investments', date: '2026-12-02', description: 'Quota investimenti', category: 'investmentsSaving', amount: 100 },
      { id: 'from-savings', date: '2026-12-02', description: 'Spesa dai risparmi', category: exp, amount: 20, paidFrom: SAVINGS },
    ]
    const month = computeMonth({ year: 2026, month: 12 }, mixed, s, '2026-12-02')
    const savings = savingsOf(mixed, s, '2026-12-02')
    const portfolio = portfolioSummary({ ...emptyInvestments(), holdings: [{ id: 'etf', name: 'ETF', units: null, avgPrice: null,
      trades: [{ id: 'buy', date: '2026-12-02', units: 1, price: 100 }], manualPrice: 120 }] }, base, '2026-12-02')

    expect(month).toMatchObject({ income: 1000, spent: 0, saved: 100, leftOver: 900 })
    expect(month.buckets.find(b => b.bucket.id === 'investments')?.spent).toBe(100)
    expect(savings).toMatchObject({ start: 1000, spent: 20, balance: 980 })
    expect(savings.txs.map(t => t.id)).toEqual(['from-savings'])
    expect(portfolio).toMatchObject({ invested: 100, value: 120, gain: 20 })
  })
})

describe('Risparmi e previsione del mese', () => {
  it('una spesa pagata con i risparmi non fa finire il mese in rosso', () => {
    const r = computeMonth({ year: 2026, month: 12 }, txs, s, '2026-12-02')
    const f = forecastMonth(r, '2026-12-02')!
    expect(f.spentSoFar).toBeCloseTo(50)
  })
})

describe('Risparmi con un tasso', () => {
  it('interesse composto per giorno, settimana e mese, solo periodi interi', () => {
    const p = { amount: 10000, rate: 3 }
    expect(partInterest({ ...p, compound: 'month' }, '2026-01-01', '2027-01-01')).toBeCloseTo(10000 * ((1 + 0.03 / 12) ** 12 - 1), 1)
    expect(partInterest({ ...p, compound: 'day' }, '2026-01-01', '2026-01-31')).toBeCloseTo(10000 * ((1 + 0.03 / 365) ** 30 - 1), 1)
    expect(partInterest({ ...p, compound: 'week' }, '2026-01-01', '2026-01-07')).toBe(0)   // la prima settimana non è ancora compiuta
    expect(partInterest({ amount: 10000, rate: null, compound: 'day' }, '2026-01-01', '2027-01-01')).toBe(0)
  })
  it('due parti con tassi diversi si sommano nei risparmi', () => {
    const s2 = { ...base, capital: { date: '2026-01-01', history: [], parts: [
      { id: 'x', name: 'Deposito', kind: 'grow' as const, amount: 5000, policy: 'never' as const, rate: 3, compound: 'month' as const },
      { id: 'y', name: 'Conto', kind: 'liquid' as const, amount: 2000, policy: 'always' as const, rate: 2, compound: 'month' as const },
    ] } }
    const sv = savingsOf([], s2, '2027-01-01')
    const want = 5000 * ((1 + 0.03 / 12) ** 12 - 1) + 2000 * ((1 + 0.02 / 12) ** 12 - 1)
    expect(sv.interest).toBeCloseTo(want, 1)
    expect(sv.balance).toBeCloseTo(7000 + want, 1)
  })
  // dati vecchi o importati: una data non valida o un importo non numerico non rompono il saldo (mai NaN)
  it('date non valide e importi non numerici: ignorati, il saldo resta un numero', () => {
    const odd: Transaction[] = [...txs,
      { id: '5', date: '2026-13-40', description: 'Data rotta', category: exp, amount: 10, paidFrom: SAVINGS },
      { id: '6', date: '2026-12-02', description: 'Importo rotto', category: exp, amount: Number.NaN, paidFrom: SAVINGS },
      { id: '7', date: '2026-12-30', description: 'Nel futuro', category: exp, amount: 40, paidFrom: SAVINGS },
    ]
    const sv = savingsOf(odd, s, '2026-12-02')
    expect(sv).toMatchObject({ start: 1000, spent: 300, balance: 700 })
    expect(Number.isFinite(sv.balance)).toBe(true)
  })
  it('una data del saldo non valida non nasconde le spese: si contano tutte fino a oggi', () => {
    const bad = { ...s, capital: { ...s.capital, date: 'ieri' } }
    expect(savingsOf(txs, bad, '2026-12-02')).toMatchObject({ since: null, spent: 399, interest: 0 })
  })
  it('«oggi» deve essere una data vera', () => {
    expect(() => savingsOf(txs, s, '2026-12')).toThrow('invalid savings date')
  })
})

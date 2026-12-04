import { describe, expect, it } from 'vitest'
import { answer, checkup, computeMonth, defaultSettings, QUESTIONS, type CalEvent, type Settings, type Transaction } from '.'

const base = defaultSettings({ currency: 'EUR', firstMonth: { year: 2026, month: 12 } })
const tx = (id: string, date: string, amount: number, category: string): Transaction =>
  ({ id, date, amount, category, description: id, currency: null, paidFrom: null }) as unknown as Transaction
const ev = (over: Partial<CalEvent>): CalEvent => ({
  id: 'e', kind: 'subscription', title: 'Musica', amount: 10, category: 'subscriptions', date: '2026-12-20',
  repeat: { every: 1, unit: 'month' }, until: null, done: [], active: true, ...over,
})
const today = '2026-12-10'
const ym = { year: 2026, month: 12 }
const run = (txs: Transaction[], s: Settings = base) => {
  const r = computeMonth(ym, txs, s, today)
  return { r, s, today }
}

describe('Quadrino: il controllo del mese', () => {
  it('senza entrate chiede lo stipendio', () => {
    expect(checkup(run([])).map(f => f.id)).toEqual(['noIncome'])
  })
  it('mese tranquillo: tutto in ordine, con le informazioni dopo', () => {
    const s = { ...base, capital: { date: today, history: [], parts: [{ id: 'f', name: 'Fondo', kind: 'emergency' as const, amount: 5000, policy: 'emergency' as const }] } }
    const ids = checkup(run([tx('s', '2026-12-01', 2000, 'salary'), tx('g', '2026-12-02', 50, 'groceries')], s)).map(f => f.id)
    expect(ids).toEqual(['allGood'])
  })
  it('una parte sotto zero viene per prima, con quanto manca', () => {
    const f = checkup(run([tx('s', '2026-12-01', 1000, 'salary'), tx('g', '2026-12-02', 700, 'groceries')]))
    expect(f[0]).toEqual({ id: 'overPart', bucketId: 'essentials', amount: 150 })
    expect(f.map(x => x.id)).toContain('pace')
    expect(f.map(x => x.id)).not.toContain('allGood')
  })
  it('niente fondo per le emergenze: lo dice, ma come informazione', () => {
    const f = checkup(run([tx('s', '2026-12-01', 2000, 'salary')]))
    expect(f.map(x => x.id)).toEqual(['allGood', 'noFund'])
  })
  it('pagamento da seguire scaduto e abbonamenti: quanti sono e quanto costano in un anno', () => {
    const s = { ...base, events: [
      ev({ id: 'luce', kind: 'bill', title: 'Luce', category: 'fixedCosts', date: '2026-12-08', nag: true }),
      ev({ id: 'a' }), ev({ id: 'b' }), ev({ id: 'c', amount: 5 }),
    ] }
    const f = checkup(run([tx('s', '2026-12-01', 2000, 'salary')], s))
    expect(f.find(x => x.id === 'late')).toEqual({ id: 'late', n: 1 })
    expect(f.find(x => x.id === 'subs')).toEqual({ id: 'subs', n: 3, yearly: 300 })
  })
})

describe('Quadrino: le risposte', () => {
  const i = run([tx('s', '2026-12-01', 2000, 'salary'), tx('g', '2026-12-02', 120, 'groceries')])
  it('ogni domanda ha una risposta', () => {
    for (const q of [...QUESTIONS.money, ...QUESTIONS.app]) expect(answer(q, i).key).toBeTruthy()
  })
  it('quanto posso spendere: quello che resta negli Essenziali e nella Qualità della vita', () => {
    expect(answer('canSpend', i)).toMatchObject({ key: 'canSpend', money: { ess: 980, qol: 400 }, num: { days: 22 } })
  })
  it('dove vanno i soldi: la categoria più grande', () => {
    expect(answer('topSpend', i)).toMatchObject({ key: 'topSpend', money: { amount: 120 } })
    expect(answer('topSpend', i).category?.id).toBe('groceries')
  })
  it('la regola con i propri numeri', () => {
    expect(answer('rule', i).money).toEqual({ ess: 1100, qol: 400, safe: 300, inv: 200 })
  })
  it('fondo per le emergenze: tre mesi di cose necessarie', () => {
    expect(answer('fund', i)).toMatchObject({ key: 'fundNone', money: { have: 0, target: 3300 } })
  })
  it('senza stipendio porta ad aggiungerlo', () => {
    expect(answer('canSpend', run([]))).toEqual({ key: 'needIncome', go: 'addIncome' })
  })
})

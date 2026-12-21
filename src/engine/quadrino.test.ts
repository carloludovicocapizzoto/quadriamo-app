import { describe, expect, it } from 'vitest'
import { answer, checkup, computeMonth, defaultSettings, occurrenceKey, QUESTIONS, type CalEvent, type Settings, type Transaction } from '.'
import { safeToSpend } from './spend'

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

// unione con l'Alpha (4/12): Quadrino guarda le stesse cose della Home, e i dati strani non diventano frasi con «NaN»
describe('Quadrino: stesse fonti della Home, dati robusti', () => {
  const salary = tx('s', '2026-12-01', 2000, 'salary')
  it('una bolletta pagata da un movimento collegato non è «in ritardo»', () => {
    const s = { ...base, events: [ev({ id: 'luce', kind: 'bill', title: 'Luce', category: 'fixedCosts', date: '2026-12-08', nag: true })] }
    expect(checkup(run([salary], s)).map(f => f.id)).toContain('late')
    const paid = new Set([occurrenceKey('luce', '2026-12-08')])
    expect(checkup({ ...run([salary], s), paid }).map(f => f.id)).not.toContain('late')
  })
  it('Piano del mese: se le entrate previste non bastano lo dice per primo, e il mese non è «tutto in ordine»', () => {
    const f = checkup({ ...run([salary]), plan: { shortfall: 123.456 } })
    expect(f[0]).toEqual({ id: 'shortfall', amount: 123.46 })
    expect(f.map(x => x.id)).not.toContain('allGood')
    expect(checkup({ ...run([salary]), plan: { shortfall: 0 } }).map(x => x.id)).not.toContain('shortfall')
    expect(checkup({ ...run([salary]), plan: null }).map(x => x.id)).not.toContain('shortfall')
  })
  it('con il piano (planVersion 1) il primo mese senza stipendio non chiede un\'entrata', () => {
    const s = { ...base, planVersion: 1 as const }
    expect(checkup(run([], s)).map(f => f.id)).not.toContain('noIncome')
  })
  it('un saldo iniziale capiente nel piano non crea un falso allarme sul ritmo del mese', () => {
    const s = { ...base, planVersion: 1 as const, balanceDate: '2026-12-01', buckets: base.buckets.map(b => ({ ...b, startingBalance: 1000 })) }
    const input = run([tx('food', today, 10, 'groceries')], s)
    expect(checkup({ ...input, plan: { shortfall: 0 } }).map(x => x.id)).not.toContain('pace')
  })
  it('importi non numerici nel fondo, negli abbonamenti e nel piano non producono NaN', () => {
    const s = { ...base,
      capital: { date: today, history: [], parts: [{ id: 'f', name: 'Fondo', kind: 'emergency' as const, amount: Number.NaN, policy: 'emergency' as const }] },
      events: [ev({ id: 'a', amount: Number.NaN }), ev({ id: 'b' }), ev({ id: 'c' }), ev({ id: 'd' })] }
    const f = checkup({ ...run([salary], s), plan: { shortfall: Number.NaN } })
    expect(JSON.stringify(f)).not.toContain('null')
    expect(f.find(x => x.id === 'noFund')).toBeTruthy()          // un fondo «NaN» vale zero
    expect(f.find(x => x.id === 'subs')).toEqual({ id: 'subs', n: 3, yearly: 360 })
    expect(f.map(x => x.id)).not.toContain('shortfall')
  })
})

describe('Quadrino: le risposte', () => {
  const i = run([tx('s', '2026-12-01', 2000, 'salary'), tx('g', '2026-12-02', 120, 'groceries')])
  it('ogni domanda ha una risposta', () => {
    for (const q of [...QUESTIONS.money, ...QUESTIONS.app]) expect(answer(q, i).key).toBeTruthy()
  })
  it('quanto posso spendere: il netto degli impegni negli Essenziali e nella Qualità della vita', () => {
    expect(answer('canSpend', i)).toMatchObject({ key: 'canSpend', money: { ess: 980, qol: 400 }, num: { days: 22 } })
  })
  it('se 100 restano negli Essenziali ma 130 sono impegnati, non li propone come spendibili; il numero Home resta il residuo lordo', () => {
    const r = i.r
    const essentials = r.buckets.find(b => b.bucket.id === 'essentials')!
    const reserved = {
      ...r,
      buckets: r.buckets.map(b => b.bucket.id === 'essentials' ? { ...b, remaining: 100 } : b),
      transactions: [...r.transactions, { ...r.transactions[0], id: 'future', upcoming: true, recurring: true, bucket: 'essentials', planned: 130 }],
    }
    const input = { ...i, r: reserved }
    expect(essentials.remaining).toBe(980)
    expect(answer('canSpend', input)).toMatchObject({ key: 'canSpendNone', money: { ess: -30 } })
    expect(answer('bigNumber', input)).toMatchObject({ key: 'bigNumber', money: { left: 100 } })
  })
  it('fuori dal periodo non presenta il residuo mensile come cifra spendibile oggi', () => {
    expect(answer('canSpend', { ...i, today: '2027-01-01' })).toEqual({ key: 'canSpendOutside', go: 'month' })
  })
  it('dove vanno i soldi: la categoria più grande', () => {
    expect(answer('topSpend', i)).toMatchObject({ key: 'topSpend', money: { amount: 120 } })
    expect(answer('topSpend', i).category?.id).toBe('groceries')
  })
  it('la regola con i propri numeri', () => {
    expect(answer('rule', i).money).toEqual({ ess: 1100, qol: 400, safe: 300, inv: 200 })
  })
  it('le quote coincidono con quelle del mese, inclusi arrotondamenti e destinazioni dirette', () => {
    const input = run([tx('s', today, 10.25, 'salary'), { ...tx('x', today, 20, 'extraIncome'), paidFrom: 'investments' }])
    expect(answer('rule', input).money).toEqual({ ess: 5.64, qol: 2.05, safe: 1.54, inv: 21.02 })
  })
  it('le spese una tantum e gli abbonamenti terminati non entrano nel costo annuo attivo', () => {
    const s = { ...base, events: [ev({ id: 'a' }), ev({ id: 'b', repeat: null }), ev({ id: 'c', date: '2026-01-01', until: '2026-12-09' })] }
    const input = run([tx('s', today, 1200, 'salary')], s)
    expect(answer('subs', input)).toMatchObject({ num: { n: 1 }, money: { yearly: 120 } })
    expect(checkup(input).map(x => x.id)).not.toContain('subs')
  })
  it('fondo per le emergenze: tre mesi di cose necessarie', () => {
    expect(answer('fund', i)).toMatchObject({ key: 'fundNone', money: { have: 0, target: 3300 } })
  })
  it('senza stipendio porta ad aggiungerlo', () => {
    expect(answer('canSpend', run([]))).toEqual({ key: 'needIncome', go: 'addIncome' })
  })
  it('un incasso previsto non sostituisce un reddito ricevuto per canSpend o bigNumber', () => {
    const s = { ...base, expectedIncome: 2000, expectedFrom: '2026-12' as const }
    const planned = { ...run([], s), s }
    expect(answer('canSpend', planned).key).toBe('needIncome')
    expect(answer('bigNumber', planned).key).toBe('needIncome')
  })
  it('redditi irregolari usano solo gli incassi registrati nel mese', () => {
    const s = { ...base, expectedIncome: 2000, expectedFrom: '2026-12' }
    const actual = run([tx('part1', '2026-12-01', 420, 'salary'), tx('part2', '2026-12-18', 180, 'salary')], s)
    const essentials = safeToSpend(actual.r, s, today).find(x => x.bucketId === 'essentials')!
    expect(actual.r.income).toBe(600)
    expect(answer('canSpend', actual).money?.ess).toBe(essentials.free)
    expect(answer('canSpend', actual).money?.ess).toBeLessThan(2000)
  })
})

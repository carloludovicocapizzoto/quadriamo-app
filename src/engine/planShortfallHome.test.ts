// Regressione dalla prova sul telefono del 21/12/2026: Home con 5.500 € negli Essenziali, 500 € al giorno, 7.500 € disponibili
// e «Mancano 25.500 €». Sono esattamente i numeri di un saldo di 10.000 €, un reddito previsto di 44.000 € segnato come
// «già incluso nel saldo» e il giorno di paga al 5: il calcolo è giusto, i dati inseriti si contraddicono.
import { describe, expect, it } from 'vitest'
import { computeMonth, daysBetween, defaultSettings, monthOf, nowItems, isActionable } from '.'
import { initializePlan, openingLooksInconsistent } from './planOnboarding'
import { monthPlanning } from './monthPlanning'
import { safeToSpend } from './spend'

const today = '2026-12-21'
const setup = (expected: number, balance: number, received = true) => {
  const s = initializePlan(defaultSettings({ firstMonth: { year: 2026, month: 12 } }), { today, expected, balance, payday: 5, received })
  const r = computeMonth(monthOf(today, 5), [], s, today)
  return { s, r, plan: monthPlanning(r, s, today)! }
}

describe('Piano del mese: i numeri della Home del 21/12', () => {
  it('ricostruisce ogni cifra dello screenshot', () => {
    const { s, r, plan } = setup(44000, 10000)
    expect(r.buckets.map(b => b.remaining)).toEqual([5500, 2000, 1500, 1000])
    expect(r.period).toEqual({ start: '2026-12-05', end: '2027-01-04' })
    expect(daysBetween(today, r.period.end) + 1).toBe(15)
    expect(plan.actualAvailable).toBe(7500)                      // Essenziali + Qualità della vita
    expect(safeToSpend(r, s, today).reduce((a, b) => a + b.perDay, 0)).toBe(500)
    expect(plan.remainingPlan).toBe(33000)                       // 75% di 44.000
    expect(plan.shortfall).toBe(25500)                           // 33.000 − 7.500
  })
  it('con il saldo che contiene davvero lo stipendio non manca niente', () => {
    expect(setup(44000, 44000).plan.shortfall).toBe(0)
    expect(setup(10000, 10000).plan.shortfall).toBe(0)
  })
  it('la configurazione avvisa quando «già incluso» e saldo non tornano', () => {
    expect(openingLooksInconsistent({ expected: 44000, balance: 10000, received: true })).toBe(true)
    expect(openingLooksInconsistent({ expected: 44000, balance: 10000, received: false })).toBe(false)
    expect(openingLooksInconsistent({ expected: 4400, balance: 10000, received: true })).toBe(false)
    expect(openingLooksInconsistent({ expected: 0, balance: 0, received: true })).toBe(false)
  })
  it('«Adesso» non dice «tutto sotto controllo» con l’avviso rosso: la mancanza è la prima cosa da fare', () => {
    const items = nowItems({ events: [], today, hour: 10, loggedToday: false, leftOver: null, shortfall: 25500 })
    expect(items[0]).toEqual({ type: 'shortfall', amount: 25500 })
    expect(items.filter(isActionable)).toHaveLength(1)
    expect(nowItems({ events: [], today, hour: 10, loggedToday: false, leftOver: null, shortfall: 0 })).toEqual([])
  })
})

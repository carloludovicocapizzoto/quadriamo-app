import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../engine'
import { activateScope } from '../store/scope'
import { composerSnapshot, composerStale, openExpenseShortcut } from './composer'

const account = { environment: 'test', backend: 'test', kind: 'account' as const, owner: 'A' }

describe('modulo aperto mentre cambia il budget', () => {
  const tx = { id: 'm', amount: 12, date: '2026-10-10', description: 'Cena', category: 'groceries', currency: 'USD', fxRate: 0.9 }
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 10 }, currency: 'EUR' })
  const data = { version: 1 as const, settings, transactions: [tx] }

  it('blocca anche una nuova spesa se cambia la valuta di riferimento', () => {
    const changed = { ...data, settings: { ...settings, currency: 'GBP' } }
    expect(composerStale(changed, 'EUR')).toBe(true)
    expect(composerStale(changed, 'EUR', tx)).toBe(true)
    expect(composerStale(changed, 'GBP')).toBe(false)
  })

  it('blocca modifiche ed eliminazioni concorrenti anche in assenza di updatedAt', () => {
    expect(composerStale({ ...data, transactions: [] }, 'EUR', tx)).toBe(true)
    expect(composerStale({ ...data, transactions: [{ ...tx, amount: 20 }] }, 'EUR', tx)).toBe(true)
    expect(composerStale({ ...data, transactions: [{ ...tx, fxRate: 0.8 }] }, 'EUR', tx)).toBe(true)
    expect(composerStale(null, 'EUR', tx)).toBe(true)
  })

  it('consente copie identiche, cambi automatici e modifiche ad altri movimenti', () => {
    const updated = { ...data, settings: { ...settings, fxRates: { USD: 0.95 } }, transactions: [{ ...tx }, { ...tx, id: 'altro' }] }
    expect(composerStale(updated, 'EUR', tx)).toBe(false)
    expect(composerStale(updated, 'EUR')).toBe(false)
  })
})

describe('scorciatoia Aggiungi spesa', () => {
  it('precompila il modulo una volta sola e non ripropone i dati al cambio di account', () => {
    activateScope(account)
    const entry = new URLSearchParams('add=1&amount=12,50&desc=Caff%C3%A8&cat=coffee&other=1')
    openExpenseShortcut(entry)
    expect(composerSnapshot()).toMatchObject({
      open: true, value: { prefill: { amount: '12,50', description: 'Caffè', category: 'coffee' } },
    })
    expect(entry.toString()).toBe('other=1')
    activateScope({ ...account, owner: 'B' })
    openExpenseShortcut(entry)
    expect(composerSnapshot()).toMatchObject({ open: false, value: {} })
  })

  it.each(['demo', 'recovery'] as const)('scarta la scorciatoia in modalità %s', kind => {
    activateScope({ ...account, kind })
    const entry = new URLSearchParams('add=1&amount=12.50')
    openExpenseShortcut(entry)
    expect(composerSnapshot().open).toBe(false)
    expect(entry.toString()).toBe('')
  })
})

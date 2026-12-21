import { describe, expect, it } from 'vitest'
import { activateScope } from '../store/scope'
import { composerSnapshot, openExpenseShortcut } from './composer'

const account = { environment: 'test', backend: 'test', kind: 'account' as const, owner: 'A' }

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

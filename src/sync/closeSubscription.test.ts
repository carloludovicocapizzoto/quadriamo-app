import { expect, test, vi } from 'vitest'
import { closeSubscription } from './closeSubscription'

const fake = (row: { data: unknown; error?: unknown }, res: { data?: unknown; error?: unknown } = { data: { ok: true } }) => {
  const invoke = vi.fn(async () => res)
  const sb = { from: () => ({ select: () => ({ maybeSingle: async () => ({ error: null, ...row }) }) }), functions: { invoke } }
  return { sb: sb as unknown as Parameters<typeof closeSubscription>[0], invoke }
}

test('senza abbonamento, o già chiuso, non chiama Stripe', async () => {
  for (const data of [null, { status: 'canceled' }, { status: 'incomplete_expired' }]) {
    const { sb, invoke } = fake({ data })
    await closeSubscription(sb)
    expect(invoke).not.toHaveBeenCalled()
  }
})

test('un abbonamento aperto si chiude, anche se il pagamento è in ritardo', async () => {
  for (const status of ['active', 'trialing', 'past_due', 'unpaid']) {
    const { sb, invoke } = fake({ data: { status } })
    await closeSubscription(sb)
    expect(invoke).toHaveBeenCalledWith('billing', { body: { action: 'cancel' } })
  }
})

test('se non si legge o non si chiude, l’eliminazione si ferma', async () => {
  await expect(closeSubscription(fake({ data: null, error: new Error('rete') }).sb)).rejects.toThrow('rete')
  await expect(closeSubscription(fake({ data: { status: 'active' } }, { error: new Error('stripe') }).sb)).rejects.toThrow('stripe')
  await expect(closeSubscription(fake({ data: { status: 'active' } }, { data: { ok: false } }).sb)).rejects.toThrow('cancel')
})

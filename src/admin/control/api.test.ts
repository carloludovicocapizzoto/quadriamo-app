import { describe, expect, it } from 'vitest'
import { CC_RPC, loadControl, parseRelease, sendAction, type Rpc, type RpcResult } from './api'

const T = '2026-12-05T10:00:00Z'
const good: Record<string, unknown> = {
  [CC_RPC.release]: [{ id: 'backup', done_at: T, done_by: 'carlo@esempio.it', note: 'impronta salvata' }],
  [CC_RPC.testers]: [{ email: 'Tester.A@esempio.it', last_seen: T, app_version: '0.21.0', sync: 'ok' }, { email: 'b@esempio.it', last_seen: null, app_version: null, sync: 'blocked' }],
  [CC_RPC.portfolio]: ['tester.a@esempio.it', 'TESTER.A@esempio.it'],
  [CC_RPC.health]: { day: '2026-12-05', rejected: 3, upgrade_required: -1, near_limit: 'x', reasons: { vecchia: 2 } },
  [CC_RPC.audit]: [{ at: T, who: 'carlo@esempio.it', action: 'step', target: 'Backup', reason: 'impronta salvata' }],
}
const server = (data: Record<string, unknown>, errors: Record<string, RpcResult['error']> = {}): Rpc & { calls: [string, unknown][] } => {
  const calls: [string, unknown][] = []
  const rpc: Rpc = async (name, args) => { calls.push([name, args]); return { data: data[name] ?? null, error: errors[name] ?? null } }
  return Object.assign(rpc, { calls })
}

describe('Control Center: lettura dal server', () => {
  it('risposta corretta: schede piene, email normalizzate, conteggi puliti', async () => {
    const r = await loadControl(server(good))
    if (r.status !== 'ready') throw new Error(r.status)
    expect(r.state.steps.map(s => !!s.done_at)).toEqual([true, false, false, false, false, false])
    expect(r.state.testers[0].email).toBe('tester.a@esempio.it')
    expect(r.state.portfolio).toEqual(['tester.a@esempio.it'])
    expect(r.health).toMatchObject({ rejected: 3, upgrade_required: 0, near_limit: 0 })
  })
  it('una funzione mancante: «non ancora attivo», mai metà pagina', async () => {
    const r = await loadControl(server(good, { [CC_RPC.audit]: { code: 'PGRST202', message: 'Could not find the function' } }))
    expect(r.status).toBe('not-ready')
  })
  it('senza permessi: negato', async () => {
    expect((await loadControl(server(good, { [CC_RPC.testers]: { code: '42501', message: 'permission denied' } }))).status).toBe('denied')
  })
  it('risposte strane si fermano con un errore leggibile', async () => {
    for (const [name, v] of [[CC_RPC.testers, [{ email: 'x', sync: 'ok' }]], [CC_RPC.testers, [{ email: 'a@b.it', sync: 'forse' }]],
      [CC_RPC.release, [{ id: 'inventato', done_at: T, done_by: 'a', note: 'b' }]], [CC_RPC.audit, [{ at: 'ieri', who: 'a', action: 'step', target: 'b', reason: 'c' }]],
      [CC_RPC.portfolio, 'tutti'], [CC_RPC.health, null]] as const) {
      const r = await loadControl(server({ ...good, [name]: v }))
      expect(r.status, `${name}`).toBe('error')
      if (r.status === 'error') expect(r.message).toMatch(/Risposta del server non valida/)
    }
  })
  it('server irraggiungibile', async () => {
    expect(await loadControl(() => Promise.reject(new Error('offline')))).toEqual({ status: 'error', message: 'Server non raggiungibile.' })
  })
  it('passi fatti fuori ordine vengono rifiutati', () => {
    expect(() => parseRelease([{ id: 'restore', done_at: T, done_by: 'a', note: 'b' }])).toThrow('fuori ordine')
  })
})

describe('Control Center: azioni verso il server', () => {
  it('manda solo i dati dell’azione (chi la fa lo decide il server)', async () => {
    const rpc = server({})
    expect(await sendAction(rpc, CC_RPC.grant, { p_email: 'a@esempio.it', p_reason: 'prova canary' })).toBe('')
    expect(rpc.calls).toEqual([[CC_RPC.grant, { p_email: 'a@esempio.it', p_reason: 'prova canary' }]])
  })
  it('traduce gli errori in frasi semplici', async () => {
    expect(await sendAction(server({}, { [CC_RPC.revoke]: { code: '42501', message: 'x' } }), CC_RPC.revoke, {})).toBe('Non hai i permessi per questa azione.')
    expect(await sendAction(server({}, { [CC_RPC.markStep]: { code: 'PGRST202', message: 'x' } }), CC_RPC.markStep, {})).toMatch(/non è ancora attivo/)
    expect(await sendAction(() => Promise.reject(new Error('x')), CC_RPC.markStep, {})).toBe('Server non raggiungibile.')
  })
})

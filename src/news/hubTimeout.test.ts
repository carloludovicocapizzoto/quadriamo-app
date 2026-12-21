// Prova sul telefono del 21/12/2026: Notizie con lo scheletro di caricamento per sempre. Una richiesta che non risponde
// deve finire entro il limite e dire «errore»; una risposta vuota deve dire «nessuna notizia».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const answer = vi.hoisted(() => ({ mode: 'hang' as 'hang' | 'empty' | 'fail' }))
vi.mock('../sync/client', () => {
  const chain: Record<string, unknown> = {}
  for (const k of ['select', 'gte', 'order', 'limit']) chain[k] = () => chain
  chain.abortSignal = () => answer.mode === 'hang' ? new Promise(() => {})
    : Promise.resolve(answer.mode === 'empty' ? { data: [], error: null } : { data: null, error: { message: 'gateway' } })
  return { supabase: { from: () => chain } }
})

describe('Notizie: la richiesta finisce sempre', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) }, key: () => null, length: 0, clear: () => m.clear() } }
  beforeEach(() => { vi.stubGlobal('localStorage', memory()) })
  afterEach(() => { vi.unstubAllGlobals() })
  it.each([['hang', 'error'], ['empty', 'empty'], ['fail', 'error']] as const)('server %s → stato %s', async (mode, status) => {
    vi.stubGlobal('navigator', { onLine: true })
    answer.mode = mode
    const { loadHubResult } = await import('./hub')
    const t0 = Date.now()
    expect(await loadHubResult('it', true, 50)).toEqual({ items: null, status })
    expect(Date.now() - t0).toBeLessThan(2000)
  })
  it('senza rete dice offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const { loadHubResult } = await import('./hub')
    expect((await loadHubResult('it', true, 50)).status).toBe('offline')
  })
})

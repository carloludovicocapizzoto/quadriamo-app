import { beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ inserts: [] as Record<string, unknown>[], route: '#/' }))
vi.mock('../features', () => ({ cloudFeature: () => true }))
vi.mock('./diagnostics', async original => ({
  ...await original<typeof import('./diagnostics')>(),
  deviceInfo: () => ({ os: 'iOS 18.7', installed: false }), route: () => state.route,
}))
vi.mock('../sync/scopedClient', () => ({
  scopedClient: () => ({ from: () => ({ insert: (p: Record<string, unknown>) => { state.inserts.push(p); return Promise.resolve({ error: null }) } }) }),
}))

import { reportError } from './errors'
import { currentScope } from '../store/scope'

currentScope() // come nell'app: l'area dell'account esiste già, il diario non si svuota

beforeEach(() => { state.inserts = []; vi.stubGlobal('navigator', { onLine: true }) })

// Safari manda questi avvisi come testo, senza un oggetto Error
it('ignora il rumore del browser anche quando arriva come testo', () => {
  reportError('ResizeObserver loop completed with undelivered notifications.')
  reportError('Script error.')
  expect(state.inserts).toHaveLength(0)
})

it('un errore del browser arriva con il suo nome, mai con il suo testo', () => {
  reportError(new DOMException('fixture-private 123.45', 'AbortError'))
  expect(state.inserts[0]).toMatchObject({ message: 'AbortError', stack: '' })
  expect((state.inserts[0].trail as { what: string }[]).at(-1)?.what).toBe('AbortError')
  reportError(Object.assign(Error('fixture-private'), { name: 'fixture-private-name' }))
  expect(state.inserts[1].message).toBe('Error')
  expect(JSON.stringify(state.inserts)).not.toContain('fixture-private')
})

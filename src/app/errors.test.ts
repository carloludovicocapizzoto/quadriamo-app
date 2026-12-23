import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  inserts: [] as Record<string, unknown>[],
  route: '#/profile',
}))

vi.mock('../features', () => ({ cloudFeature: () => true }))
vi.mock('./diagnostics', () => ({
  ERROR_CLASSES: new Set(['Error', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError']),
  deviceInfo: () => ({ os: 'Android 15', installed: false }),
  note: vi.fn(),
  route: () => state.route,
  trailNow: () => [{ s: 1, kind: 'error', what: 'TypeError' }],
}))
vi.mock('../sync/scopedClient', () => ({
  scopedClient: () => ({ from: () => ({ insert: (payload: Record<string, unknown>) => {
    state.inserts.push(payload)
    return Promise.resolve({ error: payload.message === 'TypeError' && Array.isArray(payload.trail) ? { message: 'synthetic local failure' } : null })
  } }) }),
}))

import { reportError } from './errors'
import { activateScope } from '../store/scope'

const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const scope = (owner: string) => ({ environment: 'synthetic', backend: 'local', kind: 'account' as const, owner })

afterEach(() => {
  state.inserts = []
  state.route = '#/profile'
  vi.unstubAllGlobals()
})

it('sends and falls back only to fixed diagnostic fields, respects scope, and stops at five reports', async () => {
  vi.stubGlobal('navigator', { onLine: true })
  const first = activateScope(scope('A'))
  reportError({ message: 'fixture-private scope transition text' })
  activateScope(scope('B'))
  await flush()
  expect(state.inserts).toHaveLength(1) // l'ACK tardivo non avvia il fallback nel nuovo account
  expect(state.inserts[0].message).toBe('Error')
  expect(JSON.stringify(state.inserts)).not.toContain('fixture-private')
  expect(first.current()).toBe(false)

  activateScope(scope('A'))
  state.route = '#/profile'
  reportError(new TypeError('fixture-private amount 123.45'))
  await flush()
  expect(state.inserts).toHaveLength(3) // payload principale e fallback senza trail
  const [main, fallback] = state.inserts.slice(1)
  expect(main).toMatchObject({ message: 'TypeError', stack: '', route: '#/profile' })
  expect(fallback).toMatchObject({ message: 'TypeError', stack: '', route: '#/profile' })
  expect(fallback).not.toHaveProperty('trail')
  expect(JSON.stringify(state.inserts)).not.toContain('fixture-private')
  expect(JSON.stringify(state.inserts)).not.toContain('123.45')
  expect(main).toHaveProperty('env')
  expect(main).toHaveProperty('commit')
  expect(main).toHaveProperty('trail', [{ s: 1, kind: 'error', what: 'TypeError' }])

  for (const [kind, page] of [
    [RangeError, '#/analysis'], [ReferenceError, '#/news'], [SyntaxError, '#/profile/preferences'],
  ] as const) {
    state.route = page
    reportError(new kind('fixture-private'))
  }
  await flush()
  expect(state.inserts).toHaveLength(6)
  state.route = '#/analysis/year'
  reportError(new URIError('fixture-private'))
  await flush()
  expect(state.inserts).toHaveLength(6)
})

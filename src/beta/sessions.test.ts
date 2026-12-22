import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  feature: vi.fn(() => false),
  notes: [] as ((entry: { kind: string; what: string }) => void)[],
  lease: { scope: { kind: 'account' }, signal: new AbortController().signal },
}))

vi.mock('../features', () => ({ cloudFeature: state.feature }))
vi.mock('../env', () => ({ ENV: { name: 'alpha', release: '0.21.0', supabase: { url: 'https://local.invalid', key: 'synthetic' } } }))
vi.mock('../store/scope', () => ({ currentScope: () => state.lease, onScopeChange: () => () => undefined }))
vi.mock('../app/diagnostics', () => ({ onNote: (fn: (entry: { kind: string; what: string }) => void) => state.notes.push(fn), route: () => '#/' }))
vi.mock('./device', () => ({ statsId: () => 'synthetic-stats', onStatsConsent: () => undefined, isStandalone: () => false, platform: () => 'desktop', statsConsent: () => 'yes', uuid: () => 'synthetic-session' }))

import { watchSessions } from './sessions'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('does not send session telemetry when the environment feature is disabled', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'))
  const documentStub = new EventTarget()
  Object.defineProperty(documentStub, 'visibilityState', { value: 'hidden' })
  const fetchStub = vi.fn()
  vi.stubGlobal('document', documentStub)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', fetchStub)
  watchSessions()
  vi.advanceTimersByTime(2_000)
  documentStub.dispatchEvent(new Event('visibilitychange'))
  expect(state.feature).toHaveBeenCalledWith('telemetry')
  expect(fetchStub).not.toHaveBeenCalled()
})

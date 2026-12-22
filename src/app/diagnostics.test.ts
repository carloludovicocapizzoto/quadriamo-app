import { afterEach, describe, expect, it, vi } from 'vitest'
import { note, route, trailNow } from './diagnostics'
import { activateScope, personalKey } from '../store/scope'

afterEach(() => vi.unstubAllGlobals())

describe('diario tecnico', () => {
  it('tiene solo gli ultimi 40 passi, i più vecchi escono', () => {
    for (let i = 0; i < 50; i++) note('action', 'addTx')
    const t = trailNow()
    expect(t).toHaveLength(40)
    expect(t[0].what).toBe('addTx')
    expect(t.at(-1)?.what).toBe('addTx')
  })
  it('keeps only canonical routes and finite event values', () => {
    note('nav', '#/profile/free-text?secret=fixture-private')
    note('action', 'fixture-private')
    note('error', 'fixture-private')
    expect(trailNow().slice(-3).map(e => e.what)).toEqual(['#/profile', 'other', 'Error'])
  })
  it('does not retain month or year query values in analysis routes', () => {
    note('nav', '#/analysis/month?m=2026-01&y=2024')
    expect(trailNow().at(-1)?.what).toBe('#/analysis/month')
    vi.stubGlobal('location', { hash: '#/analysis/month?m=2026-01&y=2024' })
    expect(route()).toBe('#/analysis/month')
  })
  it('derives report paths from the router and drops unknown URL fragments', () => {
    vi.stubGlobal('location', { hash: '#/profile/free-text?token=fixture-private' })
    expect(route()).toBe('#/profile')
  })
  it('does not attach the previous account trail to a new account report', () => {
    activateScope({ environment: 'test', backend: 'synthetic', kind: 'account', owner: 'A' })
    note('action', 'A-only')
    activateScope({ environment: 'test', backend: 'synthetic', kind: 'account', owner: 'B' })
    expect(trailNow()).toEqual([])
  })
  it('sanitizes entries restored from sessionStorage before reports or telemetry can read them', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    const scope = { environment: 'test', backend: 'synthetic', kind: 'account' as const, owner: 'C' }
    activateScope(scope)
    sessionStorage.setItem(personalKey('q.trail', scope), JSON.stringify([
      { s: 1, kind: 'error', what: 'fixture-private diagnostic text' },
      { s: 2, kind: 'nav', what: '#/analysis?token=fixture-private' },
      { s: 3, kind: 'action', what: 'fixture-private' },
    ]))
    activateScope(scope)
    expect(trailNow().map(e => e.what)).toEqual(['Error', '#/analysis', 'other'])
    expect(JSON.stringify(trailNow())).not.toContain('fixture-private')
  })
})

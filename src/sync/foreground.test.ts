import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { canRefresh, followRemote } from './foreground'
import { emptyCloud } from './protocol'
import type { AccountSnapshot } from '../store/accountStore'

const refresh = vi.fn()
let stop: () => void
let last: number
let editing: boolean

beforeEach(() => {
  vi.useFakeTimers()
  last = Date.now()
  editing = false
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: () => editing }))
  stop = followRemote(refresh, () => last)
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  refresh.mockClear()
})

it('rilegge dopo il rientro di due dispositivi senza duplicare eventi ravvicinati', () => {
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(6000)
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(11_999)
  expect(refresh).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(refresh).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('offline'))
  vi.advanceTimersByTime(90_000)
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('sospende le letture a riposo e le riprende alla prossima interazione', () => {
  vi.advanceTimersByTime(600_000)
  expect(refresh).toHaveBeenCalledTimes(2)
  for (let i = 0; i < 10; i++) window.dispatchEvent(new Event('pointerdown'))
  vi.advanceTimersByTime(1500)
  expect(refresh).toHaveBeenCalledTimes(3)
  stop()
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(180_000)
  expect(refresh).toHaveBeenCalledTimes(3)
})

it('evita moduli aperti, schede nascoste, rete assente e letture già eseguite', () => {
  editing = true
  vi.advanceTimersByTime(60_000)
  editing = false
  vi.advanceTimersByTime(59_000)
  last = Date.now()
  vi.advanceTimersByTime(1000)
  Object.assign(document, { visibilityState: 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60_000)
  Object.assign(document, { visibilityState: 'visible' })
  document.dispatchEvent(new Event('visibilitychange'))
  Object.assign(navigator, { onLine: false })
  vi.advanceTimersByTime(60_000)
  expect(refresh).not.toHaveBeenCalled()
})

it('rispetta la coda locale, i conflitti e le pause del server', () => {
  const ready = { state: { loaded: true, data: {} }, dirty: false, error: null, cloud: { ...emptyCloud(), status: 'ok' } } as AccountSnapshot
  expect(canRefresh(ready)).toBe(true)
  expect(canRefresh({ ...ready, dirty: true })).toBe(false)
  expect(canRefresh({ ...ready, error: 'save' })).toBe(false)
  for (const change of [{ pending: {} }, { conflict: {} }, { cooldownUntil: 'later' }, { portfolioWritesBlocked: true }, { status: 'pending' }]) {
    expect(canRefresh({ ...ready, cloud: { ...ready.cloud, ...change } } as AccountSnapshot)).toBe(false)
  }
})

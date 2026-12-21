import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerSW } from 'virtual:pwa-register'
import { closeComposer, openComposer } from './composer'
import { watchUpdates } from './updates'

const snapshot = vi.hoisted(() => ({ dirty: false, error: null as string | null }))
vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))
vi.mock('../env', () => ({ ENV: { name: 'alpha' } }))
vi.mock('../store/accountStore', () => ({ cachedAccountStore: () => ({ getSnapshot: () => snapshot }) }))

afterEach(() => {
  closeComposer()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function setup() {
  vi.useFakeTimers()
  const reload = vi.fn()
  const update = vi.fn().mockResolvedValue(undefined)
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: vi.fn().mockReturnValue(null) })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { reload } }))
  vi.stubGlobal('navigator', { serviceWorker: {}, onLine: true })
  snapshot.dirty = false
  snapshot.error = null
  watchUpdates()
  const opts = vi.mocked(registerSW).mock.calls[0][0]!
  opts.onRegisteredSW!('/sw.js', { update } as unknown as ServiceWorkerRegistration)
  return { page, update, reload, activate: opts.onNeedReload! }
}

describe('aggiornamenti PWA', () => {
  it('protegge il movimento anche prima che compaia il pannello', () => {
    const { reload, activate } = setup()
    openComposer()
    activate()
    expect(reload).not.toHaveBeenCalled()
  })

  it('non interrompe un modulo né ricarica con dati locali non salvati', () => {
    const { page, reload, activate } = setup()
    const resume = () => page.dispatchEvent(new Event('visibilitychange'))
    page.querySelector.mockReturnValue({})
    activate()
    expect(reload).not.toHaveBeenCalled()
    page.querySelector.mockReturnValue(null)
    snapshot.dirty = true
    resume()
    snapshot.dirty = false
    snapshot.error = 'save'
    resume()
    expect(reload).not.toHaveBeenCalled()
    snapshot.error = null
    resume()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('controlla al ritorno della rete e applica un aggiornamento in primo piano', () => {
    const { page, reload, update, activate } = setup()
    window.dispatchEvent(new Event('online'))
    expect(update).toHaveBeenCalledTimes(1)
    page.visibilityState = 'hidden'
    activate()
    expect(reload).not.toHaveBeenCalled()
    page.visibilityState = 'visible'
    page.dispatchEvent(new Event('visibilitychange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

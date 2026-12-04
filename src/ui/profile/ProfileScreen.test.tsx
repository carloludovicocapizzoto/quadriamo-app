import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Streak } from '../../engine'
import { defaultSettings } from '../../engine'
import { I18nProvider } from '../../i18n'
import itDict from '../../i18n/it'
import type { AppData } from '../../store/state'
import { SyncContext, type SyncApi } from '../../sync/context'

const planState = vi.hoisted(() => ({ value: { pro: false, beta: false, sub: null, loading: false } }))
vi.mock('../../billing/plan', () => ({
  usePlan: () => planState.value,
  hasProEntitlementBadge: (plan: { pro: boolean; beta: boolean }) => plan.pro && !plan.beta,
}))
vi.mock('../../app/prefs', () => ({ usePrefs: () => ({ theme: 'auto', haptics: true, motion: 'system', text: 'normal', depth: false }) }))
vi.mock('../../beta/inbox', () => ({ useInbox: () => [] }))

vi.stubGlobal('window', { location: { origin: 'https://local.test', hash: '', search: '' } })
const { ProfileScreen } = await import('./ProfileScreen')

const user = { id: 'u1', email: 'test@example.invalid', firstName: 'Ada', lastName: 'Rossi', emailConfirmed: true }
function render(plan: { pro: boolean; beta: boolean }, signedIn = false, streakCount = 1, demo = false, syncEnabled = true) {
  planState.value = { ...plan, sub: null, loading: false }
  const data = { version: 1 as const, ...(demo ? { demo: true } : {}), settings: defaultSettings({ firstMonth: { year: 2026, month: 12 } }), transactions: [] } as AppData
  const sync = { enabled: syncEnabled, ready: true, user: signedIn ? user : null } as unknown as SyncApi
  return renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
    <SyncContext.Provider value={sync}>
      <ProfileScreen page={null} onPage={() => {}} data={data} streak={{ count: streakCount } as Streak} today="2026-12-04" onLogin={() => {}} onAdmin={() => {}} />
    </SyncContext.Provider>
  </I18nProvider>)
}

describe('Profilo: entitlement e plurale', () => {
  it('distingue guest normale da dati demo e segue il flusso account disponibile', () => {
    const localGuest = render({ pro: false, beta: false }, false, 1, false, false)
    expect(localGuest).toContain('restano su questo dispositivo')
    expect(localGuest).not.toContain('dati di esempio')
    expect(localGuest).not.toContain('Accedi o crea un account')

    const accountGuest = render({ pro: false, beta: false })
    expect(accountGuest).toContain('non accedi o crei un account per sincronizzarli')
    expect(accountGuest).toContain('Accedi o crea un account')
    expect(accountGuest).not.toContain('dati di esempio')

    const demoGuest = render({ pro: false, beta: false }, false, 1, true)
    expect(demoGuest).toContain('dati di esempio')
  })
  it('non mostra Pro al guest in beta, a Free o nel preview Free; lo mostra con entitlement', () => {
    expect(render({ pro: true, beta: true })).not.toContain('class="pro-badge">Pro') // guest, accesso beta
    expect(render({ pro: false, beta: false }, true)).not.toContain('class="pro-badge">Pro') // Free
    expect(render({ pro: false, beta: false }, true)).not.toContain('class="pro-badge">Pro') // preview Free
    expect(render({ pro: true, beta: false }, true)).toContain('class="pro-badge">Pro') // Pro effettivo
  })
  it('usa la forma singolare per un giorno e la plurale per gli altri conteggi', () => {
    expect(render({ pro: false, beta: false }, false, 1)).toContain('1 giorno di fila')
    expect(render({ pro: false, beta: false }, false, 2)).toContain('2 giorni di fila')
  })
})

// Dati personali: chi ha l'account ritrova il profilo facoltativo (entrate, obiettivi, ricerca anonima) per cambiarlo
// o cancellarlo, come promette la privacy. Senza account o con i dati di esempio la riga non c'è.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../engine'
import { I18nProvider } from '../../i18n'
import itDict from '../../i18n/it'
import { StoreContext } from '../../store/context'
import { SyncContext, type SyncApi } from '../../sync/context'
import { Personal } from './pages'

const user = { id: 'u1', email: 'test@example.com', firstName: 'Ada', lastName: 'Rossi', emailConfirmed: true }
function render(signedIn: boolean, demo = false) {
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 12 } })
  const data = { version: 1 as const, settings, transactions: [], ...(demo ? { demo: true } : {}) }
  const sync = { enabled: true, user: signedIn ? user : null } as unknown as SyncApi
  return renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
    <StoreContext.Provider value={{ state: { loaded: true, data }, dispatch: () => {} } as never}>
      <SyncContext.Provider value={sync}><Personal onLogin={() => {}} /></SyncContext.Provider>
    </StoreContext.Provider>
  </I18nProvider>)
}

describe('Dati personali', () => {
  it('con l’account mostra «Il tuo profilo (facoltativo)»', () => {
    expect(render(true)).toContain(itDict['setup.profile'])
  })
  it('senza account o con i dati di esempio no', () => {
    expect(render(false)).not.toContain(itDict['setup.profile'])
    expect(render(true, true)).not.toContain(itDict['setup.profile'])
  })
})

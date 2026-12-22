import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultSettings, todayIso } from '../engine'
import { I18nProvider } from '../i18n'
import en from '../i18n/en'
import es from '../i18n/es'
import fr from '../i18n/fr'
import itDict from '../i18n/it'
import { StoreContext } from '../store/context'
import { TxForm } from './TxForm'

const dicts = { it: itDict, en, fr, es }
// il 29 ottobre di quest'anno: la data senza anno vale per l'anno in corso
const THIS_YEAR = `${todayIso().slice(0, 4)}-10-29`

it('mantiene la bozza nella valuta di apertura e blocca salvataggio ed eliminazione se il movimento è stato rimosso', () => {
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 10 }, currency: 'EUR' })
  const initial = { id: 'm', amount: 10, description: 'Spesa da copiare', category: 'groceries', date: THIS_YEAR, currency: 'USD', fxRate: 0.91 }
  const data = { version: 1 as const, settings, transactions: [] }
  const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
    <StoreContext.Provider value={{ state: { loaded: true, data }, dispatch: () => {} }}>
      <TxForm settings={settings} initial={initial} defaultDate={THIS_YEAR} onSave={() => {}} onDelete={() => {}} onClose={() => {}} />
    </StoreContext.Provider>
  </I18nProvider>)
  expect(html).toContain(initial.description)
  expect(html).toContain(itDict['tx.staleDraft'])
  expect(html).toMatch(/<button type="submit"[^>]*disabled/)
  expect(html).toMatch(/<button type="button" class="link-btn danger-link"[^>]*disabled/)
})
function render(lang: keyof typeof dicts, currency = 'EUR', date = THIS_YEAR) {
  const settings = { ...defaultSettings({ firstMonth: { year: 2026, month: 10 } }), currency }
  return renderToStaticMarkup(<I18nProvider start={{ lang, dict: dicts[lang] }}>
    <TxForm settings={settings} defaultDate={date} onSave={() => {}} onClose={() => {}} />
  </I18nProvider>)
}

describe('nuovo movimento: lo zero di esempio, la data e il «+»', () => {
  it.each([['it', '0,00'], ['en', '0.00'], ['fr', '0,00'], ['es', '0,00']] as const)('%s: lo zero usa il separatore della lingua (%s)', (lang, zero) => {
    expect(render(lang)).toContain(`placeholder="${zero}"`)
  })
  it('lo zero ha i decimali della valuta: JPY nessuno, KWD tre', () => {
    expect(render('en', 'JPY')).toContain('placeholder="0"')
    expect(render('en', 'KWD')).toContain('placeholder="0.000"')
  })
  it.each(['it', 'en', 'fr', 'es'] as const)('%s: la data si legge corta e il «+» ha il testo della lingua', lang => {
    const html = render(lang)
    expect(html).toContain(dicts[lang]['settings.newCategory'])
    expect(html).toContain('class="cat-add"')
    expect(html).toMatch(/class="txs-day">(29 ott|Oct 29|29 oct\.|29 oct)</)
  })
  it('una data di un altro anno mostra anche l\'anno', () => {
    expect(render('en', 'EUR', '2025-12-31')).toContain('Dec 31, 2025')
  })
})

describe('collegamento a una scadenza: il testo dice la verità sui conti (P2, review 6c6db0f)', () => {
  const event = { id: 'aff', kind: 'rent' as const, title: 'Affitto', amount: 400, category: 'fixedCosts', date: '2026-01-30',
    repeat: { every: 1, unit: 'month' as const }, until: null, done: [], active: true }
  const linkedTx = (x: Record<string, unknown> = {}) => ({ id: 'p', date: '2026-10-30', description: '', category: 'fixedCosts', amount: 400,
    occurrence: { eventId: 'aff', date: '2026-10-30' }, ...x })
  const show = (tx: ReturnType<typeof linkedTx>, fxRates: Record<string, number> = {}) => {
    const settings = { ...defaultSettings({ firstMonth: { year: 2026, month: 10 } }), events: [event], fxRates }
    return renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
      <TxForm settings={settings} initial={tx} defaultDate="2026-10-30" onSave={() => {}} onClose={() => {}} />
    </I18nProvider>)
  }
  it('importo valido nella valuta del budget: «il pagamento automatico non conta più»', () => {
    expect(show(linkedTx())).toContain('il pagamento automatico non conta più')
  })
  it('valuta senza cambio: dice che il pagamento automatico resta, non che è sparito', () => {
    const html = show(linkedTx({ currency: 'XYZ' }))
    expect(html).toContain('il pagamento automatico resta')
    expect(html).not.toContain('non conta più')
  })
  it('valuta con cambio valido: torna «non conta più»', () => {
    expect(show(linkedTx({ currency: 'USD', amount: 440 }), { USD: 0.9 })).toContain('il pagamento automatico non conta più')
  })
})

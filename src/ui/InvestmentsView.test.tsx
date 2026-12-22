import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultSettings, emptyInvestments, type Holding } from '../engine'
import { I18nProvider } from '../i18n'
import en from '../i18n/en'
import es from '../i18n/es'
import fr from '../i18n/fr'
import itDict from '../i18n/it'
import { StoreContext } from '../store/context'
import { canWritePortfolioLedger } from '../sync/protocol'
import { InvestmentsView } from './InvestmentsView'
import { HoldingDetail } from './HoldingSheet'

const dicts = { it: itDict, en, fr, es }
const h: Holding = { id: 'test', name: 'Test', units: 0.12345678, avgPrice: 100, manualPrice: null }
function render(lang: keyof typeof dicts, holding = h) {
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 10 } })
  const data = { version: 1 as const, settings, transactions: [], investments: { ...emptyInvestments(), holdings: [holding] } }
  return renderToStaticMarkup(<I18nProvider start={{ lang, dict: dicts[lang] }}>
    <StoreContext.Provider value={{ state: { loaded: true, data }, dispatch: () => {} }}>
      <InvestmentsView settings={settings} transactions={[]} today="2026-10-17" year={2026} onYear={() => {}} />
    </StoreContext.Provider>
  </I18nProvider>)
}

// la scheda del titolo (si apre toccando la riga): qui stanno quote, prezzo e cambio
function detail(lang: keyof typeof dicts, holding = h, ledgerWritesAllowed = true) {
  const settings = defaultSettings({ firstMonth: { year: 2026, month: 10 } })
  return renderToStaticMarkup(<I18nProvider start={{ lang, dict: dicts[lang] }}>
      <HoldingDetail holding={holding} settings={settings} today="2026-10-17" onChange={() => {}} onDelete={() => {}} ledgerWritesAllowed={ledgerWritesAllowed} />
  </I18nProvider>)
}

describe('investimenti: valori incompleti e precisione nella UI', () => {
  it('richiede capability protetta e non revocata per trade portfolio account', () => {
    const base = { protocol: 2, revision: '4', mode: 'protected' as const, document: null, portfolioSchema: 1 }
    expect(canWritePortfolioLedger('account', { base })).toBe(true)
    expect(canWritePortfolioLedger('account', { base, portfolioWritesBlocked: true })).toBe(false)
    expect(canWritePortfolioLedger('account', { base: { ...base, portfolioSchema: undefined } })).toBe(false)
    expect(canWritePortfolioLedger('demo', null)).toBe(true)
  })
  it.each(['it', 'en', 'fr', 'es'] as const)('%s: mostra il valore mancante e conserva le quantità', lang => {
    const html = render(lang)
    expect(html).toContain('<span class="outcome-amount">—</span>')
    expect(html).toContain(dicts[lang]['inv.incomplete'])
    expect(html).not.toContain('-100%')
    expect(detail(lang)).toContain(`value="${lang === 'en' ? '0.12345678' : '0,12345678'}"`)
  })
  it('un prezzo mancante in valuta estera non genera un falso errore di cambio', () => {
    const html = render('en', { ...h, currency: 'EUR' })
    expect(html).not.toContain('Missing exchange rate for EUR')
    expect(html).toContain('price missing')
  })
  it('un cambio mancante non viene chiamato prezzo mancante', () => {
    const html = render('en', { ...h, currency: 'XYZ', manualPrice: 10 })
    expect(detail('en', { ...h, currency: 'XYZ', manualPrice: 10 })).toContain('Missing exchange rate for XYZ')
    expect(html).not.toContain('price missing')
  })
  it('disabilita soltanto le scritture trade senza capability e dà una spiegazione accessibile', () => {
    const withTrade = { ...h, trades: [{ id: 'existing', date: '2026-10-10', units: 1, price: 100 }] }
    const html = detail('en', withTrade, false)
    expect(html).toContain(dicts.en['inv.tradeCapabilityHint'])
    expect(html).toMatch(/data-testid="trade-submit"[^>]*disabled=""/)
    expect(html).toMatch(/data-testid="trade-delete"[^>]*disabled=""/)
    const enabled = detail('en', withTrade, true)
    expect(enabled).toMatch(/data-testid="trade-delete"[^>]*>×<\/button>/)
    expect(enabled.match(/<button[^>]*data-testid="trade-delete"[^>]*>/)?.[0]).not.toContain('disabled')
    expect(enabled).not.toContain(dicts.en['inv.tradeCapabilityHint'])
  })
})

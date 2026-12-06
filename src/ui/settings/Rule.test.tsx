import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../engine'
import { I18nProvider } from '../../i18n'
import en from '../../i18n/en'
import itDict from '../../i18n/it'
import { validateSettings } from '../../store/state'
import type { SettingsDraft } from './draft'
import { RuleSection } from './Rule'

// la regola con quote date (in centesimi di 1): il messaggio sotto le righe dice cosa fare
function render(shares: number[], lang: 'it' | 'en' = 'it') {
  const draft = defaultSettings({ firstMonth: { year: 2026, month: 12 } })
  draft.buckets.forEach((b, i) => { b.share = shares[i] })
  const d = { draft, edit: () => {}, errors: validateSettings(draft) } as unknown as SettingsDraft
  return renderToStaticMarkup(<I18nProvider start={{ lang, dict: lang === 'it' ? itDict : en }}><RuleSection d={d} /></I18nProvider>)
}

describe('regola dei soldi: totale delle quote', () => {
  it('100%: conferma', () => {
    expect(render([0.55, 0.2, 0.15, 0.1])).toContain('Fa 100%')
  })
  it('oltre 100%: dice quanto togliere', () => {
    const h = render([0.45, 0.35, 0.2, 0.1])
    expect(h).toContain('Totale 110%: togli 10% da una parte')
    expect(render([0.45, 0.35, 0.2, 0.1], 'en')).toContain('Total 110%: take 10% off a share')
  })
  it('una quota fuori da 0–100%: ricorda il limite invece di fare i conti', () => {
    expect(render([0.55, 0.2, 0.15, 100.15])).toContain('Ogni quota deve essere tra 0 e 100%')
  })
  it('sotto 100%: dice quanto manca', () => {
    expect(render([0.45, 0.35, 0.2, 0])).toContain('Fa 100%')
    expect(render([0.45, 0.25, 0.2, 0])).toContain('Totale 90%: mancano 10% da assegnare')
  })
})

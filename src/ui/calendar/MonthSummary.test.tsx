import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PeriodSummary } from '../../engine'
import { I18nProvider } from '../../i18n'
import itDict from '../../i18n/it'
import { MonthSummary } from './MonthSummary'

const summary: PeriodSummary = { income: 1500, out: 590, paid: 400, toPay: 190, toConfirm: 90, overdue: 60, load: {}, heavy: [] }

describe('MonthSummary', () => {
  it('renderizza conteggi del motore e distingue pagato, da pagare e scaduto', () => {
    const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
      <MonthSummary s={summary} leftOver={null} currency="EUR" />
    </I18nProvider>)
    for (const label of [itDict['cal.summary'], itDict['cal.monthOut'], itDict['cal.income'], itDict['cal.outgoing'], itDict['cal.paid'], itDict['cal.toPay']]) {
      expect(html).toContain(label)
    }
    expect(html).toContain(itDict['cal.overdueOf'].split('{amount}')[0])
    expect(html).toContain(itDict['cal.toConfirmOf'].split('{amount}')[0])
  })
  it('usa la previsione Alpha solo quando il chiamante ne fornisce una', () => {
    const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
      <MonthSummary s={summary} leftOver={-25} currency="EUR" />
    </I18nProvider>)
    expect(html).toContain(itDict['cal.endLeft'])
    expect(html).toContain('bad-text')
  })
})

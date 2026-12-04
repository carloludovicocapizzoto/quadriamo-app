import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { computeMonth, defaultSettings, todayBudget } from '../../engine'
import { monthPlanning } from '../../engine/monthPlanning'
import { I18nProvider } from '../../i18n'
import itDict from '../../i18n/it'
import { HomeDailyMetric } from './HomeDailyMetric'

describe('HomeDailyMetric', () => {
  it('renderizza il giornaliero effettivo anche quando il pianificato è diverso', () => {
    const settings = { ...defaultSettings({ currency: 'EUR', firstMonth: { year: 2026, month: 12 } }), expectedIncome: 1000 }
    const r = computeMonth(settings.firstMonth, [{ id: 'salary', date: '2026-12-02', description: 'Entrata sintetica', category: 'salary', amount: 100 }], settings, '2026-12-03')
    const actual = todayBudget(r, settings, '2026-12-03').left
    const plan = monthPlanning(r, settings, '2026-12-03')!
    expect(plan.actualDaily).toBeCloseTo(actual, 2)
    expect(plan.plannedDaily).not.toBe(actual)

    const html = renderToStaticMarkup(<I18nProvider start={{ lang: 'it', dict: itDict }}>
      <HomeDailyMetric value={actual} currency="EUR" />
    </I18nProvider>)
    const formattedActual = new Intl.NumberFormat('it', { style: 'currency', currency: 'EUR', currencyDisplay: 'narrowSymbol' }).format(actual)
    const formattedPlanned = new Intl.NumberFormat('it', { style: 'currency', currency: 'EUR', currencyDisplay: 'narrowSymbol' }).format(plan.plannedDaily)
    const text = html.replace(/<[^>]*>/g, '')
    expect(html).toContain(itDict['home.dailyAvailable'])
    expect(html).toContain('home-daily')
    expect(text).toContain(formattedActual)
    expect(text).not.toContain(formattedPlanned)
  })
})

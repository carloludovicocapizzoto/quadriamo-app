// Impostazioni generali: valuta e giorno d'inizio del mese, una riga ciascuno (la lingua solo nella configurazione iniziale:
// nel Profilo ha la sua pagina in Preferenze).
import { useState } from 'react'
import { setExpectedIncome, setMonthStartDay } from '../../engine/planContract'
import { monthOf, todayIso, ymKey } from '../../engine'
import { ENV } from '../../env'
import { AmountInput } from '../kit/AmountInput'
import { parseAmount } from '../kit/amount'
import { LANGS, useI18n, type Lang } from '../../i18n/core'
import { CURRENCIES } from '../names'
import type { SettingsDraft } from './draft'

export function GeneralSection({ d: { data, draft, edit, errors }, wizard = false }: { d: SettingsDraft; wizard?: boolean }) {
  const { t, lang, setLang } = useI18n()
  const [incomeInvalid, setIncomeInvalid] = useState(false)
  const plans = Array.isArray(draft.incomePlans) ? draft.incomePlans : []
  function changeCurrency(currency: string) {
    const hasBudget = !wizard || data.transactions.length || draft.planVersion || Object.keys(draft.fxManual ?? {}).length
    if (hasBudget && !confirm(t('settings.currencyConfirm', { currency }))) return
    edit(s => {
      s.currency = currency
      // I tassi salvati sono espressi nella vecchia valuta di riferimento.
      s.fxRates = {}
      delete s.fxDate
      delete s.fxManual
    })
  }
  return (
    <section className="group">
      <h2 className="group-title">{t('settings.general')}</h2>
      <ul className="group-list">
        {wizard && <li><label className="row">
          <span className="row-main"><span>{t('lang.label')}</span></span>
          <select className="row-input row-select" value={lang} onChange={e => setLang(e.target.value as Lang)}>
            {Object.entries(LANGS).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label></li>}
        <li><label className="row">
          <span className="row-main"><span>{t('settings.currency')}</span>{wizard && <small>{t('setup.currencyHint')}</small>}</span>
          <select className="row-input row-select" value={draft.currency} onChange={e => changeCurrency(e.target.value)}>
            {CURRENCIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </label></li>
        <li><label className="row">
          <span className="row-main"><span>{t('settings.startDay')}</span><small>{t('settings.startDayHint')}</small></span>
          <input className="row-input row-num" type="number" inputMode="numeric" min={1} max={28} value={draft.monthStartDay || ''}
                 aria-invalid={errors.includes('startDay') || errors.includes('monthlyPlan')}
                 onChange={e => edit(s => Object.assign(s, setMonthStartDay(s, Number(e.target.value))))} />
        </label></li>
        {ENV.flags.monthlyPlan && !wizard && <li><label className="row">
          <span className="row-main"><span>{t('plan.expected')}</span><small>{t('plan.warning')}</small></span>
          <AmountInput className="row-input row-num" disabled={errors.includes('startDay') || errors.includes('monthlyPlan')} aria-invalid={incomeInvalid}
            defaultValue={plans.filter(x => x && x.from <= ymKey(monthOf(todayIso(), draft.monthStartDay))).at(-1)?.amount ?? draft.expectedIncome}
            onChange={text => {
              const n = text.trim() ? parseAmount(text, lang) : 0
              setIncomeInvalid(n == null || n < 0)
              if (n != null && n >= 0) edit(s => Object.assign(s, setExpectedIncome(s, ymKey(monthOf(todayIso(), s.monthStartDay)), n)))
            }} />
        </label></li>}
      </ul>
      {incomeInvalid && <p className="bad-text small" role="alert">{t('settings.errors')}</p>}
    </section>
  )
}
